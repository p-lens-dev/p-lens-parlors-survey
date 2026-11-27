import { toHiragana } from "../script"

/** Some characters of a text, from `start` up to `end`, read as `reading`. */
export interface Segment {
  readonly start: number
  readonly end: number
  readonly reading: string
}

/**
 * A text a model learns to read: its reading, how much it counts, whether
 * it is a word or the name of a place, and how its reading falls on its
 * characters — every character covered — where that is known; a text
 * whose alignment is not known is aligned against the candidates
 * (`align.ts`).
 */
export interface Example {
  readonly surface: string
  readonly codes: readonly number[]
  readonly reading: string
  readonly weight: number
  readonly kind: "word" | "place"
  readonly segments: readonly Segment[] | undefined
}

/**
 * The segments of an alignment as JmdictFurigana writes one, `0:うめ;1:ぼ`,
 * each character it leaves out read as itself; none where it does not fit
 * the text or does not spell the reading.
 */
export const segmentsOf = (characters: readonly string[], furigana: string, reading: string): readonly Segment[] | undefined => {
  const given = furigana.split(";").map((part) => /^(\d+)(?:-(\d+))?:(.*)$/.exec(part))
  if (given.some((match) => match === null)) return undefined
  const segments = given.flatMap((match) => (match === null ? [] : [{ start: Number(match[1]), end: Number(match[2] ?? match[1]) + 1, reading: toHiragana(match[3] ?? "") }]))
  if (segments.some((segment) => segment.end > characters.length)) return undefined
  const covered = new Set(segments.flatMap((segment) => Array.from({ length: segment.end - segment.start }, (_, offset) => segment.start + offset)))
  const all = [...segments, ...characters.flatMap((character, at) => (covered.has(at) ? [] : [{ start: at, end: at + 1, reading: toHiragana(character) }]))].sort((left, right) => left.start - right.start)
  return all.map((segment) => segment.reading).join("") === reading ? all : undefined
}

/**
 * An example of a text and its reading, the text taken as NFKC and the
 * reading as hiragana; none where NFKC changes how many characters the
 * text has, or its alignment does not fit.
 */
export const exampleOf = (surface: string, reading: string, weight: number, kind: Example["kind"], furigana: string | undefined): Example | undefined => {
  const text = surface.normalize("NFKC")
  const characters = Array.from(text)
  if (characters.length !== Array.from(surface).length) return undefined
  const said = toHiragana(reading)
  const segments = furigana === undefined ? undefined : segmentsOf(characters, furigana, said)
  if (furigana !== undefined && segments === undefined) return undefined
  return { surface: text, codes: characters.map((character) => character.codePointAt(0) ?? 0), reading: said, weight, kind, segments }
}
