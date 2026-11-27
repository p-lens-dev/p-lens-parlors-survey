import { describe, expect, test } from "bun:test"

import { readerFrom } from "../src/reading"
import { decodeModel } from "../src/reading/format"
import { ORIGIN } from "../src/reading/model"
import { readerOf } from "../src/reading/read"
import { changed, changesOf, GEMINATE, HALF_VOICED, mayFollow, VOICED } from "../src/reading/sounds"
import { align } from "../src/reading/train/align"
import { buildModel, type BuildConfig } from "../src/reading/train/build"
import { encodeModel, modelOf, type ModelSpec } from "../src/reading/train/encode"
import { exampleOf, segmentsOf, type Example } from "../src/reading/train/examples"
import type { KanjiInfo } from "../src/reading/train/sources"

const code = (kanji: string): number => kanji.codePointAt(0) ?? 0

const SPEC: ModelSpec = {
  kanji: [
    { code: code("梅"), readings: [{ reading: "うめ", origin: ORIGIN.kun }, { reading: "ばい", origin: ORIGIN.on }] },
    { code: code("田"), readings: [{ reading: "た", origin: ORIGIN.kun }, { reading: "でん", origin: ORIGIN.on }] },
    { code: code("林"), readings: [{ reading: "りん", origin: ORIGIN.on }, { reading: "はやし", origin: ORIGIN.kun }] },
  ],
  lexicon: [
    ["梅田", "うめだ"],
    ["林田", "りんでん"],
  ],
  kept: [
    ["d'station", "でぃーすてーしょん"],
    ["123", "いちにっさん"],
    ["田林", "たばやし"],
  ],
  weights: { emitBits: 0, emit: new Float32Array(0), transBits: 0, trans: new Float32Array(0), changes: new Float32Array(8), word: 4, kept: 5, levelBits: 4 },
}

const reader = (spec: ModelSpec) => {
  const model = decodeModel(encodeModel(spec))
  if (!model.ok) throw new Error(model.error)
  return readerOf(model.value)
}

describe("the reader", () => {
  test("a model comes back from its bytes as it was encoded, and bytes that are not a model say so", () => {
    const model = decodeModel(encodeModel(SPEC))
    expect(model.ok ? [...model.value.lexicon].map(([word, { kept }]) => [word, kept]).sort() : undefined).toEqual([...SPEC.lexicon.map(([word]) => [word, false]), ...SPEC.kept.map(([word]) => [word, true])].sort())
    expect(model.ok ? model.value.candidates.get(code("林"))?.map(({ id, reading, rank }) => [id, reading, rank]) : undefined).toEqual([
      [0, "りん", 0],
      [1, "はやし", 1],
    ])
    expect(decodeModel(new Uint8Array([1, 2, 3]))).toEqual({ ok: false, error: 'not a reading model: it starts "\\u0001\\u0002\\u0003\\u0000", not OLSR' })
    expect(decodeModel(encodeModel(SPEC).slice(0, 12)).ok).toBe(false)
    expect(readerFrom(new Uint8Array(0)).ok).toBe(false)
  })

  test("reads a word of the lexicon whole, a word kept over a word learnt, and a kanji by its first candidate where nothing scores the others higher", () => {
    const read = reader(SPEC)
    expect([read("梅田"), read("林林"), read("田梅"), read("林田"), read("林田林")]).toEqual(["うめだ", "りんりん", "たうめ", "りんでん", "りんたばやし"])
  })

  test("reads kana as hiragana, a digit by its name, the letters of an initialism by theirs, and a mark as nothing", () => {
    const read = reader(SPEC)
    expect([read("ウメ"), read("ｳﾒ"), read("R-1"), read("ＡＢＣ梅"), read("梅・田")]).toEqual(["うめ", "うめ", "あーるいち", "えーびーしーうめ", "うめた"])
  })

  test("leaves a word in Latin letters as it is, unless the lexicon has it in any case, and reads a word of letters or digits only where it stands whole", () => {
    const read = reader(SPEC)
    expect([read("ROYAL梅"), read("D'Station梅田"), read("D'STATION"), read("123"), read("1234")]).toEqual(["ROYALうめ", "でぃーすてーしょんうめだ", "でぃーすてーしょん", "いちにっさん", "いちにさんよん"])
  })
})

describe("sound changes", () => {
  test("voices a first mora after another character, makes a last mora っ before a kanji, and lets っ come only before what takes it", () => {
    expect(changesOf("た", true, false)).toEqual([0, VOICED])
    expect(changesOf("はつ", true, true)).toEqual([0, GEMINATE, VOICED, VOICED | GEMINATE, HALF_VOICED, HALF_VOICED | GEMINATE])
    expect([changed("た", VOICED), changed("はつ", HALF_VOICED | GEMINATE)]).toEqual(["だ", "ぱっ"])
    expect([mayFollow("がっ", GEMINATE, "こう", 0), mayFollow("がっ", GEMINATE, "えん", 0), mayFollow("さん", 0, "ぽ", HALF_VOICED), mayFollow("に", 0, "ぽ", HALF_VOICED)]).toEqual([true, false, true, false])
  })
})

const DICTIONARY: ReadonlyMap<string, KanjiInfo> = new Map([
  ["梅", { grade: 4, on: ["ばい"], kun: ["うめ"] }],
  ["田", { grade: 1, on: ["でん"], kun: ["た"] }],
  ["林", { grade: 1, on: ["りん"], kun: ["はやし"] }],
])

const example = (surface: string, reading: string, weight: number, furigana: string | undefined): Example => {
  const made = exampleOf(surface, reading, weight, "word", furigana)
  if (made === undefined) throw new Error(`${surface} makes no example`)
  return made
}

const CONFIG: BuildConfig = {
  table: { kanji: 10, readings: 4, share: 0, placeWeight: 1 },
  crf: { emitBits: 10, transBits: 8, epochs: 8, rate: 0.5, seed: 1 },
  lexicon: { longest: 8, least: 0 },
  levelBits: 8,
  word: 4,
  kept: 5,
  alignCost: 1,
  words: [["123", "いちにっさん"]],
  bytes: 100_000,
}

describe("training", () => {
  test("takes an alignment's segments, each character it leaves out read as itself, and refuses one that does not spell the reading", () => {
    expect(segmentsOf(["梅", "干", "し"], "0:うめ;1:ぼ", "うめぼし")).toEqual([
      { start: 0, end: 1, reading: "うめ" },
      { start: 1, end: 2, reading: "ぼ" },
      { start: 2, end: 3, reading: "し" },
    ])
    expect(segmentsOf(["梅", "干", "し"], "0:うめ;1:ほ", "うめぼし")).toBeUndefined()
    expect(segmentsOf(["梅"], "0-1:うめ", "うめ")).toBeUndefined()
  })

  test("aligns a whole reading against the candidates, a kanji taking one of them or, at a cost, any kana", () => {
    const model = modelOf(SPEC)
    expect(align(model, example("梅林", "ばいりん", 1, undefined), 0)).toEqual([
      { start: 0, end: 1, reading: "ばい" },
      { start: 1, end: 2, reading: "りん" },
    ])
    expect(align(model, example("梅林", "うめばやし", 1, undefined), 0)).toEqual([
      { start: 0, end: 1, reading: "うめ" },
      { start: 1, end: 2, reading: "ばやし" },
    ])
    expect(align(model, example("梅林", "うめもり", 1, undefined), 0)).toBeUndefined()
    expect(align(model, example("梅林", "うめもり", 1, undefined), 1)?.map(({ reading }) => reading)).toEqual(["うめ", "もり"])
  })

  test("builds a model that reads as its examples do, keeping the words it is given and learning those it still reads wrong", () => {
    const examples = [
      ...Array.from({ length: 6 }, () => example("梅林", "ばいりん", 1, "0:ばい;1:りん")),
      example("梅", "うめ", 2, "0:うめ"),
      example("田", "た", 1, "0:た"),
      example("林田", "はやしだ", 1, undefined),
      example("田林", "でんでん", 3, "0-1:でんでん"),
    ]
    const built = buildModel(examples, DICTIONARY, CONFIG, () => undefined)
    if (!built.ok) throw new Error(built.error)
    const read = readerOf(built.value.model)
    expect([read("梅林"), read("梅"), read("林田"), read("田林"), read("123")]).toEqual(["ばいりん", "うめ", "はやしだ", "でんでん", "いちにっさん"])
    expect([...built.value.model.lexicon.keys()].sort()).toEqual(["123", "田林"])
  })
})
