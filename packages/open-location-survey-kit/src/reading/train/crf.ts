import { emitFeatures, transFeatures } from "../features"
import { latticeOf, textOf, type Node } from "../lattice"
import type { Model } from "../model"
import { follows } from "../read"
import type { Example } from "./examples"

/** How the scorer is trained: the bits of its two hashed tables, how many passes over the examples, the step of AdaGrad, and the seed the examples are shuffled by. */
export interface CrfConfig {
  readonly emitBits: number
  readonly transBits: number
  readonly epochs: number
  readonly rate: number
  readonly seed: number
}

/** What training gives: the two tables and the score of each mask of sound changes. */
export interface Trained {
  readonly emit: Float32Array
  readonly trans: Float32Array
  readonly changes: Float32Array
}

/** A deterministic stream of numbers in [0, 1): mulberry32. */
export const randomFrom = (seed: number): (() => number) => {
  const state = { value: seed }
  return () => {
    state.value = (state.value + 0x6d2b79f5) | 0
    const mixed = Math.imul(state.value ^ (state.value >>> 15), 1 | state.value)
    const more = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((more ^ (more >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * An example's lattice as training needs it: its nodes, which of them read
 * a character as the alignment does, the rows of their features, and each
 * pair of nodes that may follow one another, with the rows of its features.
 */
interface Prepared {
  readonly weight: number
  readonly nodes: readonly Node[]
  readonly gold: Uint8Array
  readonly rows: readonly Int32Array[]
  readonly edges: Int32Array
  readonly edgeRows: readonly Int32Array[]
  readonly last: readonly number[]
}

/** An example ready to train on; none where its alignment has a segment of more than one character or a reading no candidate gives. */
const prepare = (model: Model, example: Example, config: CrfConfig): Prepared | undefined => {
  const segments = example.segments
  if (segments === undefined || segments.some((segment) => segment.end - segment.start !== 1)) return undefined
  const text = textOf(example.codes)
  const lattice = latticeOf(model, text, "without-words")
  const nodes = lattice.flat()
  const gold = Uint8Array.from(nodes, (node) => (node.reading === segments[node.start]?.reading ? 1 : 0))
  if (lattice.some((at) => !at.some((node) => node.reading === segments[node.start]?.reading))) return undefined
  const emitMask = (1 << config.emitBits) - 1
  const transMask = (1 << config.transBits) - 1
  const rows = nodes.map((node) => Int32Array.from(emitFeatures(node, text), (hash) => hash & emitMask))
  const ids = nodes.map((_, id) => id)
  const ending = (at: number): readonly number[] => ids.filter((id) => nodes[id]?.end === at)
  const starting = (at: number): readonly number[] => ids.filter((id) => nodes[id]?.start === at)
  const pairs = example.codes.slice(1).flatMap((_, index) => {
    const at = index + 1
    const after = starting(at)
    return ending(at).flatMap((one) =>
      after.flatMap((other) => {
        const left = nodes[one]
        const right = nodes[other]
        return left !== undefined && right !== undefined && follows(left, right) ? [{ one, other, left, right }] : []
      }),
    )
  })
  return {
    weight: example.weight,
    nodes,
    gold,
    rows,
    edges: Int32Array.from(pairs.flatMap(({ one, other }) => [one, other])),
    edgeRows: pairs.map(({ left, right }) => Int32Array.from(transFeatures(left, right, text), (hash) => hash & transMask)),
    last: ending(example.codes.length),
  }
}

const logSum = (one: number, other: number): number =>
  one === -Infinity ? other : other === -Infinity ? one : one > other ? one + Math.log1p(Math.exp(other - one)) : other + Math.log1p(Math.exp(one - other))

/** The marginals of the nodes and edges, over every path or only over paths of nodes that read as the alignment does; and the log of the paths' total. */
const marginals = (prepared: Prepared, emit: Float64Array, trans: Float64Array, goldOnly: boolean): { readonly total: number; readonly nodes: Float64Array; readonly edges: Float64Array } => {
  const count = prepared.nodes.length
  const edgeCount = prepared.edges.length / 2
  const allowed = (node: number): boolean => !goldOnly || prepared.gold[node] === 1
  const alpha = new Float64Array(count).fill(-Infinity)
  const beta = new Float64Array(count).fill(-Infinity)
  prepared.nodes.forEach((node, id) => {
    if (node.start === 0 && allowed(id)) alpha[id] = emit[id] ?? 0
  })
  for (let edge = 0; edge < edgeCount; edge++) {
    const one = prepared.edges[2 * edge] ?? 0
    const other = prepared.edges[2 * edge + 1] ?? 0
    if (allowed(one) && allowed(other) && alpha[one] !== -Infinity) alpha[other] = logSum(alpha[other] ?? -Infinity, (alpha[one] ?? 0) + (trans[edge] ?? 0) + (emit[other] ?? 0))
  }
  const total = prepared.last.reduce((sum, id) => {
    if (!allowed(id)) return sum
    beta[id] = 0
    return logSum(sum, alpha[id] ?? -Infinity)
  }, -Infinity)
  for (let edge = edgeCount - 1; edge >= 0; edge--) {
    const one = prepared.edges[2 * edge] ?? 0
    const other = prepared.edges[2 * edge + 1] ?? 0
    if (allowed(one) && allowed(other) && beta[other] !== -Infinity) beta[one] = logSum(beta[one] ?? -Infinity, (trans[edge] ?? 0) + (emit[other] ?? 0) + (beta[other] ?? 0))
  }
  const nodes = Float64Array.from({ length: count }, (_, id) => (total === -Infinity || alpha[id] === -Infinity || beta[id] === -Infinity ? 0 : Math.exp((alpha[id] ?? 0) + (beta[id] ?? 0) - total)))
  const edges = Float64Array.from({ length: edgeCount }, (_, edge) => {
    const one = prepared.edges[2 * edge] ?? 0
    const other = prepared.edges[2 * edge + 1] ?? 0
    return total === -Infinity || !allowed(one) || !allowed(other) || alpha[one] === -Infinity || beta[other] === -Infinity
      ? 0
      : Math.exp((alpha[one] ?? 0) + (trans[edge] ?? 0) + (emit[other] ?? 0) + (beta[other] ?? 0) - total)
  })
  return { total, nodes, edges }
}

/** A weight stepped by AdaGrad along its gradient, the squares summed beside it. */
const step = (weights: Float32Array, squares: Float32Array, at: number, gradient: number, rate: number): void => {
  squares[at] = (squares[at] ?? 0) + gradient * gradient
  weights[at] = (weights[at] ?? 0) + (rate * gradient) / Math.sqrt((squares[at] ?? 0) + 1e-6)
}

/**
 * The scorer trained as a linear CRF over each example's lattice. The path
 * to learn is latent: every path that spells the alignment counts, and the
 * log-likelihood of their total against that of all paths is climbed.
 */
export const trainCrf = (model: Model, examples: readonly Example[], config: CrfConfig, log: (line: string) => void): Trained => {
  const emit = new Float32Array(1 << config.emitBits)
  const trans = new Float32Array(1 << config.transBits)
  const changes = Float32Array.from(model.weights.changes)
  const squares = { emit: new Float32Array(emit.length), trans: new Float32Array(trans.length), changes: new Float32Array(changes.length) }
  const random = randomFrom(config.seed)
  const order = examples.map((_, index) => index)
  for (let epoch = 0; epoch < config.epochs; epoch++) {
    for (let index = order.length - 1; index > 0; index--) {
      const other = Math.floor(random() * (index + 1))
      const held = order[index] ?? 0
      order[index] = order[other] ?? 0
      order[other] = held
    }
    const tally = { loss: 0, used: 0, skipped: 0 }
    order.forEach((index) => {
      const example = examples[index]
      const prepared = example === undefined ? undefined : prepare(model, example, config)
      if (prepared === undefined) {
        tally.skipped += 1
        return
      }
      const emitScores = Float64Array.from(prepared.nodes, (node, id) => (node.kind === "kanji" ? (changes[node.mask] ?? 0) + (prepared.rows[id] ?? new Int32Array(0)).reduce((sum, row) => sum + (emit[row] ?? 0), 0) : 0))
      const transScores = Float64Array.from(prepared.edgeRows, (rows) => rows.reduce((sum, row) => sum + (trans[row] ?? 0), 0))
      const all = marginals(prepared, emitScores, transScores, false)
      const gold = marginals(prepared, emitScores, transScores, true)
      if (gold.total === -Infinity) {
        tally.skipped += 1
        return
      }
      tally.used += 1
      tally.loss += prepared.weight * (all.total - gold.total)
      prepared.nodes.forEach((node, id) => {
        if (node.kind !== "kanji") return
        const gradient = prepared.weight * ((gold.nodes[id] ?? 0) - (all.nodes[id] ?? 0))
        if (Math.abs(gradient) < 1e-7) return
        step(changes, squares.changes, node.mask, gradient, config.rate)
        prepared.rows[id]?.forEach((row) => step(emit, squares.emit, row, gradient, config.rate))
      })
      prepared.edgeRows.forEach((rows, edge) => {
        const gradient = prepared.weight * ((gold.edges[edge] ?? 0) - (all.edges[edge] ?? 0))
        if (Math.abs(gradient) >= 1e-7) rows.forEach((row) => step(trans, squares.trans, row, gradient, config.rate))
      })
    })
    log(`epoch ${String(epoch + 1)}: loss per example ${(tally.loss / Math.max(1, tally.used)).toFixed(4)}, ${String(tally.used)} used, ${String(tally.skipped)} skipped`)
  }
  return { emit, trans, changes }
}
