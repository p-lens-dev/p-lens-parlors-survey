import type { Read } from "../read"
import type { Example } from "./examples"

/** Which words the lexicon may take: from two characters up to `longest`, and only those whose weight comes to `least`. */
export interface LexiconConfig {
  readonly longest: number
  readonly least: number
}

/**
 * A word written without the kana it ends with in another spelling, 唐揚
 * for 唐揚げ, read the same: matched inside the longer spelling, it would
 * read that kana twice, so it is never taken.
 */
const shortened = (readings: ReadonlyMap<string, string>): ReadonlySet<string> =>
  new Set(
    [...readings].flatMap(([word, reading]) => {
      const stem = /^(.*[^ぁ-ゟ])[ぁ-ゟ]{1,3}$/.exec(word)?.[1]
      return stem !== undefined && readings.get(stem) === reading ? [stem] : []
    }),
  )

/**
 * The words the reader gets wrong, read whole: each word's heaviest
 * reading, its examples' weights summed, ranked by what it counts over what
 * it costs to keep, as many as fit the bytes left (`bytesWith` measuring
 * the model with them).
 */
export const lexiconOf = (read: Read, examples: readonly Example[], config: LexiconConfig, budget: number, bytesWith: (lexicon: readonly (readonly [string, string])[]) => number): readonly (readonly [string, string])[] => {
  const tallies = new Map<string, Map<string, number>>()
  examples.forEach((example) => {
    const length = example.codes.length
    if (length < 2 || length > config.longest) return
    const tally = tallies.get(example.surface) ?? new Map<string, number>()
    tally.set(example.reading, (tally.get(example.reading) ?? 0) + example.weight)
    tallies.set(example.surface, tally)
  })
  const heaviest = new Map(
    [...tallies].map(([word, tally]) => {
      const [reading, weight] = [...tally].reduce((best, each) => (each[1] > best[1] ? each : best))
      return [word, { reading, weight, total: [...tally.values()].reduce((sum, each) => sum + each, 0) }] as const
    }),
  )
  const first = new Map<string, string>()
  examples.forEach((example) => {
    if (!first.has(example.surface)) first.set(example.surface, example.reading)
  })
  const left = shortened(first)
  const ranked = [...heaviest]
    .filter(([word, { total }]) => total >= config.least && !left.has(word))
    .filter(([word, { reading }]) => read(word) !== reading)
    .map(([word, { reading, weight }]) => ({ word, reading, gain: weight / (Array.from(word).length * 1.6 + reading.length + 1) }))
    .sort((one, other) => other.gain - one.gain || (one.word < other.word ? -1 : 1))
  const take = (count: number): readonly (readonly [string, string])[] => ranked.slice(0, count).map(({ word, reading }) => [word, reading] as const)
  const base = bytesWith([])
  const fits = (count: number): boolean => bytesWith(take(count)) - base <= budget
  const search = (low: number, high: number): number => {
    if (low >= high) return low
    const middle = Math.ceil((low + high) / 2)
    return fits(middle) ? search(middle, high) : search(low, middle - 1)
  }
  return take(search(0, ranked.length))
}
