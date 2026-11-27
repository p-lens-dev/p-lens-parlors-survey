import { textOf } from "../lattice"
import { ORIGIN, type Model, type Origin } from "../model"
import { changed, changesOf, CHANGES, explanations } from "../sounds"
import { isKanji, isReading, ITERATION_MARK, SCRIPT } from "../script"
import type { KanjiSpec } from "./encode"
import type { Example } from "./examples"
import type { KanjiInfo } from "./sources"

/**
 * How the table of candidates is drawn: how many kanji it keeps, the jōyō
 * kanji first and then the most read; how many readings each kanji keeps
 * at most, and the least share of its weight a reading must have; and how
 * much more a place's name counts than a word.
 */
export interface TableConfig {
  readonly kanji: number
  readonly readings: number
  readonly share: number
  readonly placeWeight: number
}

/** The weight each kanji is read with each reading, before any change of sound, by the kanji. */
export type ReadingWeights = ReadonlyMap<string, ReadonlyMap<string, number>>

const add = (tally: Map<string, number>, key: string, weight: number): void => {
  tally.set(key, (tally.get(key) ?? 0) + weight)
}

/**
 * How often each kanji is read each way in the aligned examples. A reading
 * that is another of the kanji's changed by sound, the commonest such
 * first, counts for that one; one that is not becomes a reading of its own.
 */
export const readingWeights = (examples: readonly Example[], dictionary: ReadonlyMap<string, KanjiInfo>, config: TableConfig): ReadingWeights => {
  const observed = new Map<string, Map<string, number>>()
  examples.forEach((example) => {
    const weight = example.weight * (example.kind === "place" ? config.placeWeight : 1)
    example.segments?.forEach((segment) => {
      const code = example.codes[segment.start] ?? 0
      if (segment.end - segment.start !== 1 || !isReading(segment.reading) || !isKanji(code) || code === ITERATION_MARK) return
      const kanji = String.fromCodePoint(code)
      const tally = observed.get(kanji) ?? new Map<string, number>()
      add(tally, segment.reading, weight)
      observed.set(kanji, tally)
    })
  })
  return new Map(
    [...observed].map(([kanji, tally]) => {
      const info = dictionary.get(kanji)
      const bases = new Map<string, number>([...(info?.on ?? []), ...(info?.kun ?? [])].map((reading) => [reading, 0]))
      const commonestFirst = [...tally].sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : 1))
      commonestFirst.forEach(([reading, weight]) => {
        const through = bases.has(reading)
          ? undefined
          : explanations(reading, [...bases.keys()])
              .filter((each) => each.reading !== reading)
              .sort((left, right) => (bases.get(right.reading) ?? 0) - (bases.get(left.reading) ?? 0) || left.mask - right.mask)[0]
        add(bases, through?.reading ?? reading, weight)
      })
      return [kanji, bases] as const
    }),
  )
}

const originOf = (info: KanjiInfo | undefined, reading: string): Origin => (info?.on.includes(reading) ? ORIGIN.on : info?.kun.includes(reading) ? ORIGIN.kun : ORIGIN.other)

const totalOf = (tally: ReadonlyMap<string, number> | undefined): number => [...(tally?.values() ?? [])].reduce((sum, weight) => sum + weight, 0)

/** The table of candidates: the kanji kept, each with its readings kept, the commonest first; a kanji never read keeps its first on or kun reading. */
export const tableOf = (weights: ReadingWeights, dictionary: ReadonlyMap<string, KanjiInfo>, config: TableConfig): readonly KanjiSpec[] => {
  const byWeight = (left: string, right: string): number => totalOf(weights.get(right)) - totalOf(weights.get(left)) || (left < right ? -1 : 1)
  const jouyou = [...dictionary].filter(([, info]) => info.grade >= 1 && info.grade <= 8).map(([kanji]) => kanji)
  const isJouyou = new Set(jouyou)
  const others = [...weights.keys()].filter((kanji) => !isJouyou.has(kanji) && totalOf(weights.get(kanji)) > 0)
  return [...jouyou.sort(byWeight), ...others.sort(byWeight)].slice(0, config.kanji).flatMap((kanji) => {
    const info = dictionary.get(kanji)
    const tally = weights.get(kanji) ?? new Map<string, number>()
    const total = totalOf(tally)
    const read = [...tally]
      .filter(([, weight]) => weight > 0 && weight >= config.share * total)
      .sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : 1))
      .slice(0, config.readings)
      .map(([reading]) => reading)
    const readings = read.length > 0 ? read : [info?.on[0], info?.kun[0]].filter((reading): reading is string => reading !== undefined).slice(0, 1)
    return readings.length === 0 ? [] : [{ code: kanji.codePointAt(0) ?? 0, readings: readings.map((reading) => ({ reading, origin: originOf(info, reading) })) }]
  })
}

/**
 * Where each mask of sound changes starts its score: the log-odds, against
 * no change, of a kanji taking it where it could, counted over the aligned
 * examples. A mask never possible starts far below.
 */
export const changeScores = (model: Model, examples: readonly Example[]): Float32Array => {
  const used = new Float64Array(CHANGES)
  const possible = new Float64Array(CHANGES)
  examples.forEach((example) => {
    const text = textOf(example.codes)
    example.segments?.forEach((segment) => {
      if (segment.end - segment.start !== 1 || text.scripts[segment.start] !== SCRIPT.kanji) return
      const candidates = model.candidates.get(example.codes[segment.start] ?? 0) ?? []
      const before = text.scripts[segment.start - 1]
      const first = before === SCRIPT.kanji || before === SCRIPT.hiragana || before === SCRIPT.katakana
      const last = text.scripts[segment.start + 1] === SCRIPT.kanji
      const hit = candidates
        .map((candidate) => ({ masks: changesOf(candidate.reading, first, last), reading: candidate.reading }))
        .map(({ masks, reading }) => ({ masks, mask: masks.find((mask) => changed(reading, mask) === segment.reading) }))
        .find(({ mask }) => mask !== undefined)
      if (hit?.mask === undefined) return
      hit.masks.forEach((mask) => {
        possible[mask] = (possible[mask] ?? 0) + example.weight
      })
      used[hit.mask] = (used[hit.mask] ?? 0) + example.weight
    })
  })
  const logOdds = (mask: number): number => Math.log(((used[mask] ?? 0) + 1) / ((possible[mask] ?? 0) + 2))
  return Float32Array.from({ length: CHANGES }, (_, mask) => ((possible[mask] ?? 0) > 0 ? logOdds(mask) - logOdds(0) : -10))
}
