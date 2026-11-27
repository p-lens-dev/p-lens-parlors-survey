import { readerFrom } from "open-location-survey-kit/reading"
import { buildModel, FILES, readFurigana, readJmdict, readJmnedict, readKanjidic, readKenAll } from "open-location-survey-kit/reading/train"

import { BUILD } from "./config"
import { accuracyOf, officialReadings } from "./evaluate"
import { examplesOf, placeWordsOf } from "./examples"

/**
 * Builds a parlor's reading model from the dictionaries in `raw/` into
 * `model.bin`, and measures it against the readings operators give their
 * branches in the list files named on the command line.
 *
 *   bun src/build.ts ../../apps/web/public/list/parlors.jsonl ../../apps/web/public/list/unplaced.jsonl
 */
const RAW = new URL("../raw/", import.meta.url)
const MODEL = new URL("../model.bin", import.meta.url)

const bytesOf = async (file: string): Promise<Uint8Array> => new Uint8Array(await Bun.file(new URL(file, RAW)).arrayBuffer())
const textOf = async (file: string): Promise<string> => Bun.file(new URL(file, RAW)).text()

const missing = Object.values(FILES).filter((file) => !Bun.file(new URL(file, RAW)).size)
if (missing.length > 0) {
  console.error(`raw/ lacks ${missing.join(", ")}: run bun src/fetch.ts, and download ${FILES.kenAll} by hand from Japan Post`)
  process.exit(1)
}

const kanji = readKanjidic(await bytesOf(FILES.kanjidic))
const places = readKenAll(await bytesOf(FILES.kenAll))
if (!places.ok) {
  console.error(`${FILES.kenAll}: ${places.error}`)
  process.exit(1)
}
const examples = examplesOf({
  words: readJmdict(await bytesOf(FILES.jmdict), readFurigana(await textOf(FILES.jmdictFurigana))),
  names: readJmnedict(await bytesOf(FILES.jmnedict), readFurigana(await textOf(FILES.jmnedictFurigana))),
  places: places.value,
})
console.log(`${String(examples.length)} examples, ${String(kanji.size)} kanji`)

const built = buildModel(examples, kanji, { ...BUILD, words: [...BUILD.words, ...placeWordsOf(places.value)] }, (line) => console.log(line))
if (!built.ok) {
  console.error(built.error)
  process.exit(1)
}
await Bun.write(MODEL, built.value.bytes)
const { table, scorer, lexicon } = built.value.sizes
console.log(`model.bin: ${String(built.value.bytes.length)} bytes (table ${String(table)}, scorer ${String(scorer)}, lexicon ${String(lexicon)})`)

const named = (await Promise.all(process.argv.slice(2).map(async (path) => officialReadings(await Bun.file(path).text())))).flat()
const reader = readerFrom(built.value.bytes)
if (named.length > 0 && reader.ok) {
  const { correct, misses } = accuracyOf(reader.value, named)
  console.log(`${String(correct)} of ${String(named.length)} official readings read as given (${((100 * correct) / named.length).toFixed(1)}%)`)
  misses.forEach((miss) => console.log(`  ${miss.name}: ${miss.read}, given ${miss.reading}`))
}
