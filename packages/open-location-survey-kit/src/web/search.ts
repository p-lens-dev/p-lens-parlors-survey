import type { ListedSubject } from "../core/listed"
import type { SurveySchema } from "../core/schema"

/** Text as it is searched: widths and case aside, katakana as hiragana, no spaces or marks. */
export const comparable = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (character) => String.fromCodePoint((character.codePointAt(0) ?? 0) - 0x60))
    .replace(/[\s・'’&.!\-－―ー]/g, "")

const LONGEST_ANSWER = 60

/** The words a thing is found by: its name and every text, reading, word or choice field the schema declares. */
const searchedTexts = (subject: ListedSubject, schema: SurveySchema): readonly string[] => [
  subject.name,
  ...schema.fields
    .filter((field) => field.kind.type === "text" || field.kind.type === "kana" || field.kind.type === "words" || field.kind.type === "choice")
    .flatMap((field) => {
      const value = subject.attributes[field.key]
      return typeof value === "string" ? [value] : Array.isArray(value) ? value : []
    }),
]

/** The words of a query, split on spaces of either width, each made comparable. */
const queryWordsOf = (query: string): readonly string[] =>
  query
    .normalize("NFKC")
    .split(/\s+/)
    .map(comparable)
    .filter((word) => word !== "")

/**
 * How well a thing's texts answer a query: the whole query at the start of a
 * text, then anywhere in one, then every word of it each in some text, so that
 * a name typed with its own space reads as before and "name place" narrows.
 */
const rankOf = (texts: readonly string[], wanted: string, words: readonly string[]): number | undefined => {
  if (texts.some((text) => text.startsWith(wanted))) return 0
  if (texts.some((text) => text.includes(wanted))) return 1
  return words.every((word) => texts.some((text) => text.includes(word))) ? 2 : undefined
}

/**
 * The things whose words hold the query, those with a word beginning with it
 * first. An empty query finds nothing: a list is browsed on the map instead.
 */
export const searchSubjects = (subjects: readonly ListedSubject[], schema: SurveySchema, query: string): readonly ListedSubject[] => {
  const wanted = comparable(query)
  if (wanted === "") return []
  const words = queryWordsOf(query)
  return subjects
    .flatMap((subject) => {
      const rank = rankOf(searchedTexts(subject, schema).map(comparable), wanted, words)
      return rank === undefined ? [] : [{ subject, rank }]
    })
    .toSorted((left, right) => left.rank - right.rank || left.subject.name.localeCompare(right.subject.name, "ja"))
    .slice(0, LONGEST_ANSWER)
    .map((entry) => entry.subject)
}
