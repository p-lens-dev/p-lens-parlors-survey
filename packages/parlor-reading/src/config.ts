import type { BuildConfig } from "open-location-survey-kit/reading/train"

import { CHAIN_WORDS } from "./chains"

/**
 * How a parlor's reading model is built: 3,000 kanji with up to eight
 * readings each, places counting three times a word; a linear scorer of
 * 2^17 and 2^14 hashed weights trained in three passes, kept in four bits
 * each; and a lexicon filling the model to 250,000 bytes. The lexicon
 * keeps the chains' words (`CHAIN_WORDS`), to which the build adds the
 * prefectures and municipalities (`placeWordsOf`), a character of one
 * scoring twice what one of a learnt word does, so a name wins over learnt
 * words that would cut it up; then it learns the words still read wrong,
 * up to eight characters.
 */
export const BUILD: BuildConfig = {
  table: { kanji: 3000, readings: 8, share: 0.005, placeWeight: 3 },
  crf: { emitBits: 17, transBits: 14, epochs: 3, rate: 0.1, seed: 1 },
  lexicon: { longest: 8, least: 0.25 },
  levelBits: 4,
  word: 4,
  kept: 8,
  alignCost: 1,
  words: CHAIN_WORDS,
  bytes: 250_000,
}
