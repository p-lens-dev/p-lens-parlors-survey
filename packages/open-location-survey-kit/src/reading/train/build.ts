import { Err, Ok, type Result } from "../../core/result"
import { decodeModel } from "../format"
import { wordKey } from "../lattice"
import type { Model } from "../model"
import { readerOf } from "../read"
import { CHANGES } from "../sounds"
import { align } from "./align"
import { trainCrf, type CrfConfig } from "./crf"
import { encodeModel, modelOf, type ModelSpec } from "./encode"
import type { Example } from "./examples"
import { lexiconOf, type LexiconConfig } from "./lexicon"
import type { KanjiInfo } from "./sources"
import { changeScores, readingWeights, tableOf, type TableConfig } from "./table"

/**
 * How a model is built: its table, its scorer and its lexicon; how many
 * bits each weight is kept in; what each character of a word of the
 * lexicon scores, well above what a kanji's candidate does, so a word
 * read whole wins, and what one of the words kept scores, above that, so a
 * name kept wins over a word learnt; how much an alignment found for a text may cost
 * (`align.ts`); the words the lexicon always keeps, such as names the
 * dictionaries do not have; and how many bytes the whole model may take,
 * the lexicon getting what the table and the scorer leave.
 */
export interface BuildConfig {
  readonly table: TableConfig
  readonly crf: CrfConfig
  readonly lexicon: LexiconConfig
  readonly levelBits: number
  readonly word: number
  readonly kept: number
  readonly alignCost: number
  readonly words: readonly (readonly [string, string])[]
  readonly bytes: number
}

/** A model built: its bytes, the model they decode to, and how many of the bytes each part takes. */
export interface Built {
  readonly bytes: Uint8Array
  readonly model: Model
  readonly sizes: { readonly table: number; readonly scorer: number; readonly lexicon: number }
}

const NO_WEIGHTS = { emitBits: 0, emit: new Float32Array(0), transBits: 0, trans: new Float32Array(0) }

/**
 * A model built from examples and KANJIDIC2. The table is drawn from the
 * examples whose alignment is known, those whose alignment is not are
 * aligned against it and the table drawn again from all; the scorer is
 * trained over every aligned example, and the lexicon takes the words it
 * is given and then what the model still reads wrong, of every example,
 * those that could not be aligned among them.
 */
export const buildModel = (examples: readonly Example[], dictionary: ReadonlyMap<string, KanjiInfo>, config: BuildConfig, log: (line: string) => void): Result<Built, string> => {
  const known = examples.filter((example) => example.segments !== undefined)
  const pending = examples.filter((example) => example.segments === undefined)
  const blank = (kanji: ModelSpec["kanji"]): ModelSpec => ({ kanji, lexicon: [], kept: [], weights: { ...NO_WEIGHTS, changes: new Float32Array(CHANGES), word: config.word, kept: config.kept, levelBits: config.levelBits } })
  const first = modelOf(blank(tableOf(readingWeights(known, dictionary, config.table), dictionary, config.table)))
  const aligned = pending.flatMap((example) => ((segments) => (segments === undefined ? [] : [{ ...example, segments }]))(align(first, example, config.alignCost)))
  log(`aligned ${String(aligned.length)} of ${String(pending.length)} examples without an alignment`)
  const training = [...known, ...aligned]
  const table = blank(tableOf(readingWeights(training, dictionary, config.table), dictionary, config.table))
  log(`table: ${String(table.kanji.length)} kanji, ${String(table.kanji.reduce((sum, kanji) => sum + kanji.readings.length, 0))} readings`)
  const changes = changeScores(modelOf(table), training)
  const untrained: ModelSpec = { ...table, weights: { ...table.weights, changes } }
  const trained = trainCrf(modelOf(untrained), training, config.crf, log)
  const scored: ModelSpec = { ...untrained, weights: { ...untrained.weights, emitBits: config.crf.emitBits, emit: trained.emit, transBits: config.crf.transBits, trans: trained.trans, changes: trained.changes } }
  const quantized = decodeModel(encodeModel(scored))
  if (!quantized.ok) return Err(`the model trained does not decode: ${quantized.error}`)
  const tableBytes = encodeModel(table).length
  const scoredBytes = encodeModel(scored).length
  const given = config.words.map(([word, reading]) => [wordKey(word.normalize("NFKC")), reading] as const)
  const withGiven: ModelSpec = { ...scored, kept: given }
  const keptWords = new Set(given.map(([word]) => word))
  const learnt = lexiconOf(readerOf(quantized.value), examples.filter((example) => !keptWords.has(example.surface)), config.lexicon, config.bytes - encodeModel(withGiven).length, (words) => encodeModel({ ...withGiven, lexicon: words }).length)
  const bytes = encodeModel({ ...withGiven, lexicon: learnt })
  log(`lexicon: ${String(given.length)} words given, ${String(learnt.length)} learnt`)
  const model = decodeModel(bytes)
  if (!model.ok) return Err(`the model built does not decode: ${model.error}`)
  return Ok({ bytes, model: model.value, sizes: { table: tableBytes, scorer: scoredBytes - tableBytes, lexicon: bytes.length - scoredBytes } })
}
