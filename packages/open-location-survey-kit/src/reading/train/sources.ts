import { gunzipSync, inflateRawSync } from "node:zlib"

import { Err, Ok, type Result } from "../../core/result"
import { toHiragana } from "../script"

/** The file each source is kept under, KEN_ALL's being the one Japan Post names. */
export const FILES = {
  jmdict: "JMdict.gz",
  jmnedict: "JMnedict.xml.gz",
  kanjidic: "kanjidic2.xml.gz",
  jmdictFurigana: "JmdictFurigana.txt",
  jmnedictFurigana: "JmnedictFurigana.txt",
  kenAll: "utf_ken_all.zip",
} as const

/**
 * Where the dictionaries a model is trained from are fetched: JMdict,
 * JMnedict and KANJIDIC2 from the Electronic Dictionary Research and
 * Development Group, and the alignments of their readings to their
 * characters from JmdictFurigana. Japan Post's KEN_ALL is not among them:
 * its site turns automated downloads away, so it is fetched by hand.
 */
export const SOURCES: readonly { readonly url: string; readonly file: string }[] = [
  { url: "http://ftp.edrdg.org/pub/Nihongo/JMdict.gz", file: FILES.jmdict },
  { url: "http://ftp.edrdg.org/pub/Nihongo/JMnedict.xml.gz", file: FILES.jmnedict },
  { url: "http://www.edrdg.org/kanjidic/kanjidic2.xml.gz", file: FILES.kanjidic },
  { url: "https://github.com/Doublevil/JmdictFurigana/releases/latest/download/JmdictFurigana.txt", file: FILES.jmdictFurigana },
  { url: "https://github.com/Doublevil/JmdictFurigana/releases/latest/download/JmnedictFurigana.txt", file: FILES.jmnedictFurigana },
]

/** A kanji as KANJIDIC2 gives it: its school grade (1 to 6, 8 for the rest of the jōyō kanji, 0 for none) and its readings in hiragana, okurigana left off. */
export interface KanjiInfo {
  readonly grade: number
  readonly on: readonly string[]
  readonly kun: readonly string[]
}

/**
 * A word of JMdict with a reading of it: how common it is, from 0 (not
 * marked) to 5 (among the commonest), whether this is its commonest
 * reading, whether it is usually written in kana or only in rare or old
 * senses, and how its reading falls on its characters. A word whose
 * readings are all katakana has no alignment and is read whole.
 */
export interface DictionaryWord {
  readonly surface: string
  readonly reading: string
  readonly frequency: number
  readonly primary: boolean
  readonly usuallyKana: boolean
  readonly rare: boolean
  readonly furigana: string
}

/** A place or station of JMnedict with a reading of it, and whether it is the first reading given. */
export interface DictionaryName {
  readonly surface: string
  readonly reading: string
  readonly primary: boolean
  readonly furigana: string
}

/**
 * A place of KEN_ALL with its official reading: a prefecture, a
 * municipality or a town, or a place named as an address names it, a
 * prefecture before its municipality or a municipality before its town,
 * each without its 県 or 市 (`joined`): 宮城亘理, 倉敷中島. `count` is how
 * many lines of KEN_ALL give it so: a town's name is many towns' with one
 * reading, and few with another.
 */
export interface PostalPlace {
  readonly surface: string
  readonly reading: string
  readonly level: "prefecture" | "city" | "town" | "joined"
  readonly count: number
}

const STANDARD_ENTITIES: Readonly<Record<string, string>> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }

/** A gzipped XML file as text, each entity the DTD declares left as its name. */
const xmlOf = (gzipped: Uint8Array): string =>
  new TextDecoder().decode(gunzipSync(gzipped)).replace(/&([\w.-]+);/g, (_, name: string) => STANDARD_ENTITIES[name] ?? name)

/** The insides of every element of a tag, in order. */
const insides = (xml: string, tag: string): readonly string[] => Array.from(xml.matchAll(new RegExp(`<${tag}(?: [^>]*)?>([\\s\\S]*?)</${tag}>`, "g")), (match) => match[1] ?? "")

const has = (xml: string, tag: string): boolean => xml.includes(`<${tag}/>`) || xml.includes(`<${tag}>`)

/** KANJIDIC2's kanji, by the character. */
export const readKanjidic = (gzipped: Uint8Array): ReadonlyMap<string, KanjiInfo> => {
  const reading = (raw: string): string => toHiragana(raw.replace(/-/g, "").split(".")[0] ?? "")
  const readingsOf = (entry: string, type: string): readonly string[] =>
    Array.from(entry.matchAll(new RegExp(`<reading r_type="${type}">([^<]*)</reading>`, "g")), (match) => reading(match[1] ?? "")).filter((each) => each !== "")
  return new Map(
    insides(xmlOf(gzipped), "character").map((entry) => [
      insides(entry, "literal")[0] ?? "",
      { grade: Number(insides(entry, "grade")[0] ?? 0), on: [...new Set(readingsOf(entry, "ja_on"))], kun: [...new Set(readingsOf(entry, "ja_kun"))] },
    ]),
  )
}

/** JmdictFurigana's alignments, by surface and reading: `0:うめ;1:だ`, a range of characters `0-1:` read together. */
export const readFurigana = (text: string): ReadonlyMap<string, string> =>
  new Map(
    text
      .replace(/^﻿/, "")
      .split("\n")
      .map((line) => line.split("|"))
      .flatMap((parts) => (parts.length === 3 ? [[`${parts[0] ?? ""}|${parts[1] ?? ""}`, parts[2] ?? ""] as const] : [])),
  )

/** JMdict's priority marks as how common a word is, 0 to 5. */
const frequencyOf = (marks: readonly string[]): number =>
  marks.reduce((best, mark) => {
    const band = /^nf(\d\d)$/.exec(mark)?.[1]
    const of = band !== undefined ? (Number(band) <= 6 ? 5 : Number(band) <= 16 ? 4 : Number(band) <= 30 ? 3 : 2) : ["news1", "ichi1", "spec1", "gai1"].includes(mark) ? 3 : ["news2", "ichi2", "spec2", "gai2"].includes(mark) ? 2 : 0
    return Math.max(best, of)
  }, 0)

const IRREGULAR_KANJI = new Set(["rK", "oK", "sK", "iK"])
const IRREGULAR_KANA = new Set(["ok", "ik", "sk", "rk"])
const OUT_OF_USE = new Set(["arch", "obsc", "rare", "obs"])

/** JMdict's words, each with every reading it is written with, those with no alignment read whole. */
export const readJmdict = (gzipped: Uint8Array, furigana: ReadonlyMap<string, string>): readonly DictionaryWord[] =>
  insides(xmlOf(gzipped), "entry").flatMap((entry) => {
    const spellings = insides(entry, "k_ele")
      .filter((element) => !insides(element, "ke_inf").some((info) => IRREGULAR_KANJI.has(info)))
      .map((element) => ({ surface: insides(element, "keb")[0] ?? "", frequency: frequencyOf(insides(element, "ke_pri")) }))
    if (spellings.length === 0) return []
    const senses = insides(entry, "sense")
    const usuallyKana = senses.some((sense) => insides(sense, "misc").includes("uk"))
    const rare = senses.length > 0 && senses.every((sense) => insides(sense, "misc").some((misc) => OUT_OF_USE.has(misc)))
    const readings = insides(entry, "r_ele")
      .filter((element) => !has(element, "re_nokanji") && !insides(element, "re_inf").some((info) => IRREGULAR_KANA.has(info)))
      .map((element) => ({ reading: insides(element, "reb")[0] ?? "", only: insides(element, "re_restr"), frequency: frequencyOf(insides(element, "re_pri")) }))
    const pairs = spellings.flatMap((spelling) =>
      readings
        .filter(({ only }) => only.length === 0 || only.includes(spelling.surface))
        .map((each, index) => ({ spelling, each, index, aligned: furigana.get(`${spelling.surface}|${each.reading}`) })),
    )
    const aligned = pairs.flatMap(({ spelling, each, index, aligned: alignment }) =>
      alignment === undefined
        ? []
        : [{ surface: spelling.surface, reading: toHiragana(each.reading), frequency: Math.max(spelling.frequency, each.frequency), primary: index === 0, usuallyKana, rare, furigana: alignment }],
    )
    const whole = spellings
      .filter((spelling) => !aligned.some((word) => word.surface === spelling.surface))
      .flatMap((spelling) => {
        const reading = pairs.find((pair) => pair.spelling === spelling)?.each.reading
        return reading === undefined ? [] : [{ surface: spelling.surface, reading: toHiragana(reading), frequency: spelling.frequency, primary: true, usuallyKana, rare, furigana: `0-${String(Array.from(spelling.surface).length - 1)}:${toHiragana(reading)}` }]
      })
    return [...aligned, ...whole]
  })

/** JMnedict's places and stations, each with every reading it is given. */
export const readJmnedict = (gzipped: Uint8Array, furigana: ReadonlyMap<string, string>): readonly DictionaryName[] =>
  insides(xmlOf(gzipped), "entry").flatMap((entry) => {
    if (!insides(entry, "name_type").some((type) => type === "place" || type === "station")) return []
    const surfaces = insides(entry, "keb")
    return insides(entry, "r_ele").flatMap((element, index) => {
      const reading = insides(element, "reb")[0] ?? ""
      const only = insides(element, "re_restr")
      return surfaces
        .filter((surface) => only.length === 0 || only.includes(surface))
        .flatMap((surface) => {
          const alignment = furigana.get(`${surface}|${reading}`)
          return alignment === undefined ? [] : [{ surface, reading: toHiragana(reading), primary: index === 0, furigana: alignment }]
        })
    })
  })

/** The one file of a zip archive, inflated; or what is wrong with the archive. */
const onlyFileOf = (zip: Uint8Array): Result<Uint8Array, string> => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
  const end = Array.from({ length: Math.min(zip.length - 21, 65557) }, (_, back) => zip.length - 22 - back).find((at) => at >= 0 && view.getUint32(at, true) === 0x06054b50)
  if (end === undefined) return Err("not a zip archive: no end of central directory")
  const central = view.getUint32(end + 16, true)
  if (view.getUint32(central, true) !== 0x02014b50) return Err("a zip archive whose central directory is not where it says")
  const method = view.getUint16(central + 10, true)
  const size = view.getUint32(central + 20, true)
  const local = view.getUint32(central + 42, true)
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
  const data = zip.subarray(start, start + size)
  return method === 8 ? Ok(new Uint8Array(inflateRawSync(data))) : method === 0 ? Ok(data) : Err(`a zip archive compressed by method ${String(method)}, not deflate`)
}

/** A KEN_ALL line's fields, KEN_ALL quoting every field and putting no quote inside one. */
const fieldsOf = (line: string): readonly string[] => Array.from(line.matchAll(/"([^"]*)"|([^,]+)/g), (match) => match[1] ?? match[2] ?? "")

/** Town names that are notes, not names. */
const NOTES = ["以下に掲載がない場合", "の次に番地がくる場合", "一円", "次のビルを除く"]

/** Town names that hold numbers of blocks, lots or floors, or list several towns. */
const NUMBERED = /[0-9０-９〇一二三四五六七八九十]+(地割|番地|丁目|線|号)|地割|番地|丁目|～|、|・/

/** A town's name and reading with what is in brackets taken off; none for a line continuing a bracket or a town that is not a name. */
const townOf = (surface: string, reading: string): { readonly surface: string; readonly reading: string } | undefined => {
  const opens = /[（(]/.test(surface)
  if (!opens && /[）)]/.test(surface)) return undefined
  const name = opens ? (surface.split(/[（(]/)[0] ?? "") : surface
  const said = opens ? (reading.split(/[（(]/)[0] ?? "") : reading
  return name === "" || NOTES.some((note) => name.includes(note)) || NUMBERED.test(name) ? undefined : { surface: name, reading: said }
}

/** What a prefecture is called without 都, 府 or 県, where its reading ends in theirs: 宮城 for 宮城県. 北海道 is called so whole. */
const PREFECTURE_SUFFIXES: readonly (readonly [string, string])[] = [
  ["都", "と"],
  ["府", "ふ"],
  ["県", "けん"],
]

/** What a municipality is called without 市, 町, 村 or a Tokyo ward's 区, where its reading ends in theirs: 宇治 for 宇治市, 新宿 for 新宿区. */
const SUFFIXES: readonly (readonly [string, string])[] = [
  ["市", "し"],
  ["町", "まち"],
  ["町", "ちょう"],
  ["村", "むら"],
  ["村", "そん"],
  ["区", "く"],
]

/** A ward of a city, 札幌市清田区, which is not named on its own as a Tokyo ward, 新宿区, is. */
const WARD_OF_CITY = /市.+区$/

/** A municipality in a county without its county, 赤穂郡上郡町 as 上郡町, where the reading splits at the first ぐん; none for a municipality in no county. */
const municipalityIn = (city: string, reading: string): { readonly surface: string; readonly reading: string } | undefined => {
  const county = city.indexOf("郡")
  const said = reading.indexOf("ぐん")
  if (county < 1 || said < 1) return undefined
  const rest = { surface: city.slice(county + 1), reading: reading.slice(said + 2) }
  return rest.surface === "" || rest.reading === "" ? undefined : rest
}

/** Which level a place given at several is kept at: a town of the same name and reading as a municipality is the municipality. */
const RANK: Readonly<Record<PostalPlace["level"], number>> = { prefecture: 0, city: 1, joined: 2, town: 3 }

/** A name and its reading without the first of some suffixes it ends in, read as the suffix is; the name as it is where it ends in none. */
const stemOf = (name: { readonly surface: string; readonly reading: string }, suffixes: readonly (readonly [string, string])[]): { readonly surface: string; readonly reading: string } => {
  const suffix = Array.from(name.surface).length >= 3 ? suffixes.find(([ending, said]) => name.surface.endsWith(ending) && name.reading.endsWith(said)) : undefined
  return suffix === undefined ? name : { surface: name.surface.slice(0, -suffix[0].length), reading: name.reading.slice(0, -suffix[1].length) }
}

/**
 * KEN_ALL's prefectures, municipalities and towns. A municipality in a
 * county is also given without the county, where the reading splits at
 * ぐん, and without its 市, 町, 村 or Tokyo ward's 区, and a prefecture
 * without its 都, 府 or 県, which is how names are often written; and
 * places are given joined as addresses name them (`PostalPlace`), a ward
 * of a city not being joined.
 */
export const readKenAll = (zip: Uint8Array): Result<readonly PostalPlace[], string> => {
  const file = onlyFileOf(zip)
  if (!file.ok) return file
  const places = new Map<string, PostalPlace>()
  const add = (surface: string, reading: string, level: PostalPlace["level"]): void => {
    const said = toHiragana(reading.normalize("NFKC"))
    const held = places.get(`${surface}|${said}`)
    if (surface === "" || !/^[ぁ-ゖー]+$/.test(said)) return
    places.set(`${surface}|${said}`, { surface, reading: said, level: held === undefined || RANK[level] < RANK[held.level] ? level : held.level, count: (held?.count ?? 0) + 1 })
  }
  const said = (reading: string | undefined): string => toHiragana((reading ?? "").normalize("NFKC"))
  new TextDecoder().decode(file.value).split(/\r?\n/).forEach((line) => {
    const fields = fieldsOf(line)
    const [prefectureReading, cityReading, townReading, prefecture, city, town] = fields.slice(3, 9)
    if (prefecture === undefined || city === undefined || town === undefined) return
    add(prefecture, prefectureReading ?? "", "prefecture")
    add(city, cityReading ?? "", "city")
    const outOfCounty = municipalityIn(city, said(cityReading))
    if (outOfCounty !== undefined) add(outOfCounty.surface, outOfCounty.reading, "city")
    const named = townOf(town, townReading ?? "")
    if (named !== undefined) add(named.surface, named.reading, "town")
    const region = stemOf({ surface: prefecture, reading: said(prefectureReading) }, PREFECTURE_SUFFIXES)
    add(region.surface, region.reading, "prefecture")
    if (WARD_OF_CITY.test(city)) return
    const municipality = stemOf(outOfCounty ?? { surface: city, reading: said(cityReading) }, SUFFIXES)
    add(`${region.surface}${municipality.surface}`, `${region.reading}${municipality.reading}`, "joined")
    if (named !== undefined) add(`${municipality.surface}${named.surface}`, `${municipality.reading}${said(named.reading)}`, "joined")
  })
  const municipalities = [...places.values()].filter((place) => place.level === "city" && Array.from(place.surface).length >= 3 && municipalityIn(place.surface, place.reading) === undefined && !WARD_OF_CITY.test(place.surface))
  municipalities.forEach((place) => {
    const suffix = SUFFIXES.find(([ending, said]) => place.surface.endsWith(ending) && place.reading.endsWith(said))
    if (suffix !== undefined) add(place.surface.slice(0, -suffix[0].length), place.reading.slice(0, -suffix[1].length), "city")
  })
  return Ok([...places.values()])
}
