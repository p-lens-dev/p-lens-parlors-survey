import { exampleOf, type DictionaryName, type DictionaryWord, type Example, type PostalPlace } from "open-location-survey-kit/reading/train"

/** The dictionaries a parlor's reading is learnt from, as `open-location-survey-kit/reading/train` reads them. */
export interface Dictionaries {
  readonly words: readonly DictionaryWord[]
  readonly names: readonly DictionaryName[]
  readonly places: readonly PostalPlace[]
}

/** How much a word of JMdict counts, by how common it is (0 to 5). */
const BY_FREQUENCY: Readonly<Record<number, number>> = { 0: 1, 1: 1, 2: 3, 3: 5, 4: 8, 5: 12 }

/**
 * How much a place of KEN_ALL counts, by its level. A branch is named for
 * its prefecture and municipality before anything, so they count above the
 * commonest word and the lexicon takes each the scorer misreads first; a
 * town counts as a common word, and so do places joined as an address
 * names them, 宮城亘理店.
 */
const BY_LEVEL: Readonly<Record<PostalPlace["level"], number>> = { prefecture: 20, city: 20, town: 1, joined: 1 }

/** How many towns of one name and reading count: a name many towns share is likelier to be the one a branch is named for, up to this. */
const MOST_TOWNS = 5

/** How much a place counts again as a branch named for it. */
const AS_BRANCH = 0.5

const KANJI = /[㐀-鿿豈-﫿々〆]/

/** A place as the branch of a parlor named for it: 梅田 as 梅田店, うめだてん, the place's alignment with 店 read てん. */
const branchOf = (place: Example): Example => ({
  ...place,
  surface: `${place.surface}店`,
  codes: [...place.codes, 0x5e97],
  reading: `${place.reading}てん`,
  weight: place.weight * AS_BRANCH,
  segments: place.segments === undefined ? undefined : [...place.segments, { start: place.codes.length, end: place.codes.length + 1, reading: "てん" }],
})

/**
 * The prefectures and municipalities of KEN_ALL as words the lexicon
 * keeps whatever it costs, each name by its first reading: a branch is
 * named for them before anything, and the scorer that reads one right
 * alone may read it wrong in a name, 郡山 in 福島郡山店.
 */
export const placeWordsOf = (places: readonly PostalPlace[]): readonly (readonly [string, string])[] => [
  ...new Map(
    places
      .filter((place) => (place.level === "prefecture" || place.level === "city") && KANJI.test(place.surface) && Array.from(place.surface).length >= 2)
      .toReversed()
      .map((place) => [place.surface, place.reading] as const),
  ),
]

/**
 * Every example a parlor's reading is learnt from: JMdict's words with a
 * kanji, those used only in rare or old senses left out, a reading other
 * than a word's first and a word usually written in kana counting less;
 * JMnedict's places and stations; and KEN_ALL's prefectures,
 * municipalities and towns, aligned when the model is built. Each place is
 * also a branch named for it (`branchOf`), so 店 after a place is read
 * てん, not みせ.
 */
export const examplesOf = (dictionaries: Dictionaries): readonly Example[] => {
  const words = dictionaries.words
    .filter((word) => KANJI.test(word.surface) && !word.rare)
    .flatMap((word) => exampleOf(word.surface, word.reading, (BY_FREQUENCY[word.frequency] ?? 1) * (word.primary ? 1 : 0.3) * (word.usuallyKana ? 0.5 : 1), "word", word.furigana) ?? [])
  const places = [
    ...dictionaries.names.filter((name) => KANJI.test(name.surface)).flatMap((name) => exampleOf(name.surface, name.reading, name.primary ? 0.3 : 0.1, "place", name.furigana) ?? []),
    ...dictionaries.places
      .filter((place) => KANJI.test(place.surface))
      .flatMap((place) => exampleOf(place.surface, place.reading, BY_LEVEL[place.level] * (place.level === "town" ? Math.min(place.count, MOST_TOWNS) : 1), "place", undefined) ?? []),
  ]
  return [...words, ...places, ...places.map(branchOf)]
}
