import { latticeOf, textOf } from "../lattice"
import type { Model } from "../model"
import { SCRIPT } from "../script"
import type { Example, Segment } from "./examples"

/** A way to have read the first characters of a text: what it cost, and the reading of its last character with where the one before ended. */
interface Step {
  readonly cost: number
  readonly reading: string
  readonly from: number
}

/**
 * How a whole reading falls on a text's characters, one character at a
 * time. A kanji takes one of its candidates for nothing, or any one to
 * four kana for one; any other character must be read as it is. An
 * alignment costing more than `most` is none.
 */
export const align = (model: Model, example: Example, most: number): readonly Segment[] | undefined => {
  const text = textOf(example.codes)
  const lattice = latticeOf(model, text, "without-words")
  const reading = example.reading
  const steps: Map<number, Step>[] = Array.from({ length: example.codes.length + 1 }, () => new Map())
  steps[0]?.set(0, { cost: 0, reading: "", from: -1 })
  example.codes.forEach((_, at) => {
    steps[at]?.forEach((step, read) => {
      const known = new Map((lattice[at] ?? []).filter((node) => node.end === at + 1 && reading.startsWith(node.reading, read)).map((node) => [node.reading, 0] as const))
      const guessed =
        text.scripts[at] === SCRIPT.kanji
          ? Array.from({ length: Math.min(4, reading.length - read) }, (_, index) => reading.slice(read, read + index + 1)).filter((each) => !known.has(each))
          : []
      const options = [...known, ...guessed.map((each) => [each, 1] as const)]
      options.forEach(([said, cost]) => {
        const next = steps[at + 1]
        const total = step.cost + cost
        const there = next?.get(read + said.length)
        if (next !== undefined && (there === undefined || total < there.cost)) next.set(read + said.length, { cost: total, reading: said, from: read })
      })
    })
  })
  const end = steps[example.codes.length]?.get(reading.length)
  if (end === undefined || end.cost > most) return undefined
  const walk = (at: number, read: number): readonly Segment[] => {
    const step = steps[at]?.get(read)
    return at === 0 || step === undefined ? [] : [...walk(at - 1, step.from), { start: at - 1, end: at, reading: step.reading }]
  }
  return walk(example.codes.length, reading.length)
}
