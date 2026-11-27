import { kanaCode, MAGIC, VERSION } from "../format"
import type { Candidate, Model, Origin, Word } from "../model"
import { CHANGES } from "../sounds"

/** A kanji as a model is built from: its code point and its candidate readings, the commonest first. */
export interface KanjiSpec {
  readonly code: number
  readonly readings: readonly { readonly reading: string; readonly origin: Origin }[]
}

/** The weights as they are trained, and how many bits each of `emit` and `trans` is stored in. */
export interface WeightsSpec {
  readonly emitBits: number
  readonly emit: Float32Array
  readonly transBits: number
  readonly trans: Float32Array
  readonly changes: Float32Array
  readonly word: number
  readonly kept: number
  readonly levelBits: number
}

/** Everything a model is encoded from: the lexicon's words learnt, and those kept as they were given, which win over a word learnt of the same spelling. */
export interface ModelSpec {
  readonly kanji: readonly KanjiSpec[]
  readonly lexicon: readonly (readonly [string, string])[]
  readonly kept: readonly (readonly [string, string])[]
  readonly weights: WeightsSpec
}

/** Whether every character of a reading has a code: a reading the format can hold. */
export const isCodable = (reading: string): boolean => reading !== "" && Array.from(reading).every((character) => kanaCode(character) !== undefined)

/** The kanji as the model keeps them: by code point, each with the readings the format can hold, and none left with no reading. */
const keptKanji = (kanji: readonly KanjiSpec[]): readonly KanjiSpec[] =>
  kanji
    .map((each) => ({ ...each, readings: each.readings.filter(({ reading }) => isCodable(reading)) }))
    .filter((each) => each.readings.length > 0)
    .toSorted((left, right) => left.code - right.code)

/** A model as it reads, straight from its spec, the weights unquantised: what training scores with. */
/** The lexicon's words with their readings the format can hold, by spelling, a word kept winning over one learnt. */
const wordsOf = (spec: ModelSpec): ReadonlyMap<string, Word> =>
  new Map<string, Word>([
    ...spec.lexicon.filter(([, reading]) => isCodable(reading)).map(([word, reading]): [string, Word] => [word, { reading, kept: false }]),
    ...spec.kept.filter(([, reading]) => isCodable(reading)).map(([word, reading]): [string, Word] => [word, { reading, kept: true }]),
  ])

export const modelOf = (spec: ModelSpec): Model => {
  const sorted = keptKanji(spec.kanji)
  const starts = sorted.reduce<number[]>((all, kanji) => {
    all.push((all[all.length - 1] ?? 0) + kanji.readings.length)
    return all
  }, [0])
  return {
    candidates: new Map(sorted.map((kanji, index) => [kanji.code, kanji.readings.map((each, rank): Candidate => ({ id: (starts[index] ?? 0) + rank, reading: each.reading, origin: each.origin, rank }))])),
    lexicon: wordsOf(spec),
    longestWord: [...wordsOf(spec).keys()].reduce((longest, word) => Math.max(longest, Array.from(word).length), 0),
    weights: spec.weights,
  }
}

const pushVarint = (out: number[], value: number): void => {
  const low = value % 128
  const high = Math.floor(value / 128)
  out.push(high > 0 ? low | 0x80 : low)
  if (high > 0) pushVarint(out, high)
}

const pushFloat = (out: number[], value: number): void => {
  out.push(...new Uint8Array(Float32Array.of(value).buffer))
}

/**
 * Huffman code lengths for symbols by how often each comes, none longer
 * than 15 bits: built by the two-queue method, and built again with the
 * counts halved while a code comes out longer.
 */
const codeLengths = (counts: readonly number[]): Uint8Array => {
  const lengths = new Uint8Array(counts.length)
  const leaves = counts
    .map((count, symbol) => ({ count, symbol }))
    .filter(({ count }) => count > 0)
    .sort((left, right) => left.count - right.count || left.symbol - right.symbol)
  if (leaves.length === 0) return lengths
  if (leaves.length === 1) {
    lengths[leaves[0]?.symbol ?? 0] = 1
    return lengths
  }
  const weight = leaves.map(({ count }) => count)
  const parent = new Int32Array(2 * leaves.length - 1).fill(-1)
  const cursors = { leaf: 0, inner: leaves.length }
  const pick = (): number => {
    const leaf = cursors.leaf < leaves.length && (cursors.inner >= weight.length || (weight[cursors.leaf] ?? 0) <= (weight[cursors.inner] ?? 0))
    if (leaf) cursors.leaf += 1
    else cursors.inner += 1
    return leaf ? cursors.leaf - 1 : cursors.inner - 1
  }
  while (weight.length < 2 * leaves.length - 1) {
    const one = pick()
    const other = pick()
    parent[one] = weight.length
    parent[other] = weight.length
    weight.push((weight[one] ?? 0) + (weight[other] ?? 0))
  }
  const depth = new Int32Array(2 * leaves.length - 1)
  for (let node = 2 * leaves.length - 3; node >= 0; node--) depth[node] = (depth[parent[node] ?? 0] ?? 0) + 1
  leaves.forEach(({ symbol }, index) => {
    lengths[symbol] = depth[index] ?? 0
  })
  return lengths.some((length) => length > 15) ? codeLengths(counts.map((count) => (count > 0 ? Math.max(1, count >> 1) : 0))) : lengths
}

/** A canonical Huffman stream of symbols, as `format.ts` reads one. */
const pushHuffman = (out: number[], symbols: ArrayLike<number>): void => {
  const all = Array.from(symbols)
  const size = all.reduce((largest, symbol) => Math.max(largest, symbol + 1), 0)
  const counts = all.reduce((tally, symbol) => {
    tally[symbol] = (tally[symbol] ?? 0) + 1
    return tally
  }, new Array<number>(size).fill(0))
  const lengths = codeLengths(counts)
  pushVarint(out, size)
  for (let symbol = 0; symbol < size; symbol += 2) out.push((lengths[symbol] ?? 0) | ((lengths[symbol + 1] ?? 0) << 4))
  const codes = new Int32Array(size)
  const next = { code: 0 }
  for (let length = 1; length < 16; length++) {
    lengths.forEach((each, symbol) => {
      if (each !== length) return
      codes[symbol] = next.code
      next.code += 1
    })
    next.code <<= 1
  }
  pushVarint(out, all.length)
  const bits = { value: 0, count: 0 }
  all.forEach((symbol) => {
    const length = lengths[symbol] ?? 0
    const code = codes[symbol] ?? 0
    for (let bit = length - 1; bit >= 0; bit--) {
      bits.value |= ((code >> bit) & 1) << bits.count
      bits.count += 1
      if (bits.count === 8) {
        out.push(bits.value)
        bits.value = 0
        bits.count = 0
      }
    }
  })
  if (bits.count > 0) out.push(bits.value)
}

/**
 * Weights as levels of a uniform quantiser of `bits` bits, the level
 * `zero` standing for 0: the scale is the one of twenty tried, up to the
 * largest weight, that loses the least.
 */
export const quantized = (weights: Float32Array, bits: number): { readonly levels: Int32Array; readonly scale: number; readonly zero: number } => {
  const zero = 1 << (bits - 1)
  const limit = zero - 1
  const largest = weights.reduce((most, weight) => Math.max(most, Math.abs(weight)), 0)
  const nonZero = weights.filter((weight) => weight !== 0)
  const sample = nonZero.length > 20000 ? nonZero.filter((_, index) => index % Math.ceil(nonZero.length / 20000) === 0) : nonZero
  const levelOf = (weight: number, scale: number): number => Math.max(-limit, Math.min(limit, Math.round(weight / scale)))
  const lossOf = (scale: number): number => sample.reduce((loss, weight) => loss + (weight - levelOf(weight, scale) * scale) ** 2, 0)
  const scales = Array.from({ length: 20 }, (_, step) => (largest * (step + 1)) / 20 / limit).filter((scale) => scale > 0)
  const scale = scales.reduce<number | undefined>((best, each) => (best === undefined || lossOf(each) < lossOf(best) ? each : best), undefined) ?? 1
  return { levels: Int32Array.from(weights, (weight) => zero + levelOf(weight, scale)), scale, zero }
}

/** A table of weights as levels: dense, or the gaps between the levels that are not zero and those levels, whichever is shorter. */
const pushLevels = (out: number[], weights: Float32Array, bits: number): void => {
  const { levels, scale, zero } = quantized(weights, bits)
  pushFloat(out, scale)
  pushFloat(out, zero)
  const dense: number[] = [0]
  pushHuffman(dense, levels)
  const set = Array.from(levels).flatMap((level, at) => (level === zero ? [] : [{ level, at }]))
  const gaps = set.flatMap(({ at }, index) => {
    const gap = at - (set[index - 1]?.at ?? -1) - 1
    return [...new Array<number>(Math.floor(gap / 255)).fill(255), gap % 255]
  })
  const sparse: number[] = [1]
  pushVarint(sparse, levels.length)
  pushHuffman(sparse, gaps)
  pushHuffman(sparse, set.map(({ level }) => level))
  const shorter = sparse.length < dense.length ? sparse : dense
  shorter.forEach((each) => out.push(each))
}

const kanaCodes = (reading: string): readonly number[] => [...Array.from(reading, (character) => kanaCode(character) ?? 0), 0]

const sharedLength = <T>(one: readonly T[], other: readonly T[]): number => {
  const limit = Math.min(one.length, other.length)
  const first = Array.from({ length: limit }, (_, at) => at).find((at) => one[at] !== other[at])
  return first ?? limit
}

/** A model as bytes, as `format.ts` decodes it. Readings that are not wholly kana are left out, and words read so. */
export const encodeModel = (spec: ModelSpec): Uint8Array => {
  const out: number[] = [...Array.from(MAGIC, (character) => character.charCodeAt(0)), VERSION]
  const kanji = keptKanji(spec.kanji)

  const pool = [...new Set(kanji.flatMap((each) => each.readings.map(({ reading }) => reading)))].sort()
  const idOf = new Map(pool.map((reading, id) => [reading, id]))
  pushHuffman(out, pool.map((reading, id) => sharedLength([...reading], [...(pool[id - 1] ?? "")])))
  pushHuffman(out, pool.flatMap((reading, id) => kanaCodes(reading.slice(sharedLength([...reading], [...(pool[id - 1] ?? "")])))))

  const deltas = kanji.map((each, index) => each.code - (kanji[index - 1]?.code ?? 0))
  pushHuffman(out, deltas.map((delta) => Math.min(delta, 255)))
  deltas.filter((delta) => delta >= 255).forEach((delta) => pushVarint(out, delta))

  pushHuffman(out, kanji.map((each) => each.readings.length - 1))
  pushHuffman(out, kanji.flatMap((each) => each.readings.map(({ reading }) => idOf.get(reading) ?? 0)))
  pushHuffman(out, kanji.flatMap((each) => each.readings.map(({ origin }) => origin)))

  const placeOf = new Map(kanji.map((each, index) => [each.code, index + 1]))
  const words = [...wordsOf(spec)]
    .map(([word, { reading, kept }]) => ({ characters: Array.from(word), reading, kept }))
    .sort((left, right) => (left.characters.join("") < right.characters.join("") ? -1 : 1))
  const shares = words.map((word, index) => sharedLength(word.characters, words[index - 1]?.characters ?? []))
  const tails = words.map((word, index) => word.characters.slice(shares[index] ?? 0).map((character) => character.codePointAt(0) ?? 0))
  pushHuffman(out, shares)
  pushHuffman(out, tails.map((tail) => tail.length))
  pushHuffman(out, tails.flat().map((code) => placeOf.get(code) ?? 0))
  tails.flat().filter((code) => !placeOf.has(code)).forEach((code) => pushVarint(out, code))
  pushHuffman(out, words.flatMap(({ reading }) => kanaCodes(reading)))
  pushHuffman(out, words.map(({ kept }) => (kept ? 1 : 0)))

  const weights = spec.weights
  out.push(weights.emitBits, weights.transBits)
  pushFloat(out, weights.word)
  pushFloat(out, weights.kept)
  Array.from({ length: CHANGES }, (_, mask) => weights.changes[mask] ?? 0).forEach((score) => pushFloat(out, score))
  pushLevels(out, weights.emitBits > 0 ? weights.emit : new Float32Array(0), weights.levelBits)
  pushLevels(out, weights.transBits > 0 ? weights.trans : new Float32Array(0), weights.levelBits)
  return Uint8Array.from(out)
}
