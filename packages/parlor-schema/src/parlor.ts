import { Err, isForbidden, looksLikePlaceholder, Ok, type Attributes, type AttributeValue, type Field, type Problem, type Result, type Row, type SurveySchema } from "open-location-survey-kit"

import { CORNER_BREAKS, CORNERS, cornerCalled, wordsByCorner, type Corner } from "./corners"
import { PREFECTURES } from "./prefectures"

/** Words a parlor's name is made of that happen to hold a forbidden one: パチンコ holds what it holds. */
const INNOCENT_WORDS = ["ぱちんこ", "ぱちすろ"]

/**
 * What a parlor's name cannot hold, since app.p-lens.jp writes it as it is
 * into an hledger account and commodity: `:` would make a sub-account, two
 * spaces or a tab end an account name, a quote ends the commodity, and `,`,
 * `;` or a line break end a tag, start a comment or end the line.
 */
const UNWRITABLE = /[:",;\n\r\t]| {2}/

/** The shortest name a parlor has: a chain and its branch, like ガイア難波店, are never under four characters. */
const MIN_NAME = 4

const LETTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{L}]/u

/** The characters a parlor's name is written in, read after NFKC: Japanese, latin, digits, and a few marks. */
const NAME_CHARACTERS = /^[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー々a-zA-Z0-9・&'.!\- ]+$/u

/** The characters an address is written in, read after NFKC: Japanese, latin, digits, dashes and spaces. */
const ADDRESS_CHARACTERS = /^[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー々a-zA-Z0-9\- ]+$/u

const KANJI = /\p{Script=Han}/u

/**
 * A street number as Japanese addresses write one: 1-2-3, 1丁目2番3号,
 * 12番地, 3番1号 — not merely a digit somewhere.
 */
const STREET_NUMBER = /[0-9一二三四五六七八九十]+(?:丁目|番地?|号|-[0-9]+)/

const MIN_ADDRESS = 8

const text = (attributes: Attributes, key: string): string | undefined => {
  const value = attributes[key]
  return typeof value === "string" ? value : undefined
}

/**
 * Whether a name reads like a parlor's: a place in kanji, as short as the 柏
 * of マルハンメガシティ柏, or a branch ending in 店, like KYOICHI ナンバ店 — a
 * chain is always named with its branch — no long run of hiragana, and latin
 * only in short, pronounceable words, an initial like the D of D'station
 * aside. Digits are left out of the placeholder check, as the 2000 of
 * マルハンメガシティ2000 蒲田 1 is part of a real name. Strict on purpose: a
 * real parlor refused can be typed again; a sloppy one kept is everyone's
 * problem.
 */
const nameProblem = (name: string): Problem | undefined => {
  const plain = name.normalize("NFKC")
  if (UNWRITABLE.test(name)) return { field: "name", reason: "unwritable" }
  if ([...name].length < MIN_NAME) return { field: "name", reason: "too-short" }
  if (!LETTER.test(name)) return { field: "name", reason: "no-letters" }
  if (isForbidden(name, INNOCENT_WORDS)) return { field: "name", reason: "forbidden" }
  if (looksLikePlaceholder(name, false)) return { field: "name", reason: "placeholder" }
  if (!NAME_CHARACTERS.test(plain)) return { field: "name", reason: "strange-characters" }
  if (!plain.endsWith("店") && !KANJI.test(plain)) return { field: "name", reason: "no-place" }
  if (/\p{Script=Hiragana}{4}/u.test(plain)) return { field: "name", reason: "placeholder" }
  const latin = plain.match(/[a-zA-Z]+/g) ?? []
  return latin.some((word) => word.length > 12 || (word.length > 2 && !/[aeiouy]/i.test(word))) ? { field: "name", reason: "placeholder" } : undefined
}

const readingProblem = (reading: string): Problem | undefined => {
  if (isForbidden(reading, INNOCENT_WORDS)) return { field: "reading", reason: "forbidden" }
  return looksLikePlaceholder(reading, true) ? { field: "reading", reason: "placeholder" } : undefined
}

const keywordsProblem = (keywords: readonly string[]): Problem | undefined => {
  if (keywords.some((word) => UNWRITABLE.test(word))) return { field: "keywords", reason: "unwritable" }
  if (keywords.some((word) => isForbidden(word, INNOCENT_WORDS))) return { field: "keywords", reason: "forbidden" }
  return keywords.some((word) => looksLikePlaceholder(word, true)) ? { field: "keywords", reason: "placeholder" } : undefined
}

/** The address with the prefecture it begins with taken off, if it begins with one. */
const withoutPrefecture = (address: string): { readonly prefecture: string | undefined; readonly rest: string } => {
  const found = PREFECTURES.find((prefecture) => address.startsWith(prefecture))
  return found === undefined ? { prefecture: undefined, rest: address } : { prefecture: found, rest: address.slice(found.length).trim() }
}

/**
 * Where the municipality ends in an address: a city or a district, or one
 * of Tokyo's wards where the prefecture is Tokyo or not known, as in a
 * correction of the address alone.
 */
const municipalityEnd = (address: string, prefecture: string | undefined): number => {
  const city = address.search(/[市郡]/)
  return city !== -1 ? city : prefecture === "東京都" || prefecture === undefined ? address.search(/区/) : -1
}

const plainAddress = (address: string): string => address.normalize("NFKC").replace(/[‐-―−ーｰ]/g, (dash) => (dash === "ー" ? dash : "-"))

/**
 * An address down to the street number, in the prefecture chosen, or why
 * not. Kept without the prefecture it may begin with where one was chosen;
 * a correction of the address alone chooses none, so it is kept as typed for
 * a maintainer to set beside the parlor's own.
 */
const addressOf = (address: string, prefecture: string | undefined): Result<string, Problem> => {
  const leading = withoutPrefecture(address)
  if (leading.prefecture !== undefined && prefecture !== undefined && leading.prefecture !== prefecture) return Err({ field: "address", reason: "other-prefecture" })
  const plain = plainAddress(leading.rest)
  if ([...plain].length < MIN_ADDRESS) return Err({ field: "address", reason: "too-short" })
  if (!ADDRESS_CHARACTERS.test(plain)) return Err({ field: "address", reason: "strange-characters" })
  if (isForbidden(plain)) return Err({ field: "address", reason: "forbidden" })
  if (looksLikePlaceholder(plain, false)) return Err({ field: "address", reason: "placeholder" })
  const end = municipalityEnd(plain, prefecture ?? leading.prefecture)
  if (end === -1) return Err({ field: "address", reason: "no-municipality" })
  if (!STREET_NUMBER.test(plain.slice(end + 1))) return Err({ field: "address", reason: "no-number" })
  return Ok(prefecture === undefined ? address : leading.rest)
}

/** What a corner that lets a member replay as much as they like holds for its most replayed in a day, in place of a count. */
const NO_REPLAY_CAP = "上限なし"

/**
 * Whether a corner lets a member share the balls or medals they hold with a
 * companion, dividing them onto the companion's card (持玉共有, or 持玉分割):
 * a parlor's board says it can or cannot, and a reporter seldom knows more.
 */
const SHARE_OPTIONS = ["できる", "できない"]

/** The counts a report states: balls or medals, and the yen a broker paid — whole and above zero. */
const COUNTS = ["rental", "replayPaidOut", "replayDeducted", "replayCap", "tokens", "yen"] as const

const isRows = (value: AttributeValue | undefined): value is readonly Row[] => Array.isArray(value) && value.every((item) => typeof item === "object")

/** A corner by what tells it from another: which of the corners it is. */
const tierKey = (row: Row): string => String(row["corner"])

/** A special prize at a corner by what tells it from another: the corner and the prize's name. */
const prizeKey = (row: Row): string => `${tierKey(row)}:${String(row["name"])}`

/**
 * What is wrong with a parlor's special prizes as reported, beyond each
 * cell's kind: a count that is not a whole number, a prize that does not say
 * what it takes, or one prize of one corner entered twice.
 */
const prizesProblem = (rows: readonly Row[]): Problem | undefined => {
  if (rows.some((row) => COUNTS.some((count) => typeof row[count] === "number" && !Number.isInteger(row[count])))) return { field: "prizes", reason: "not-whole" }
  if (rows.some((row) => row["tokens"] === undefined)) return { field: "prizes", reason: "prize-without-count" }
  return new Set(rows.map(prizeKey)).size < rows.length ? { field: "prizes", reason: "repeated-prize" } : undefined
}

/**
 * What is wrong with a parlor's corners as reported, beyond each cell's
 * kind: a count that is not a whole number, a replay stated by one of its
 * two counts or that deducts less than it pays out — as much is a replay
 * with no fee, and less is never offered — a corner that does not say what
 * it rents, or one corner entered twice.
 */
const tiersProblem = (rows: readonly Row[]): Problem | undefined => {
  if (rows.some((row) => COUNTS.some((count) => typeof row[count] === "number" && !Number.isInteger(row[count])))) return { field: "tiers", reason: "not-whole" }
  if (rows.some((row) => (row["replayPaidOut"] === undefined) !== (row["replayDeducted"] === undefined))) return { field: "tiers", reason: "replay-half" }
  if (rows.some((row) => Number(row["replayDeducted"]) < Number(row["replayPaidOut"]))) return { field: "tiers", reason: "replay-gain" }
  if (rows.some((row) => row["rental"] === undefined)) return { field: "tiers", reason: "tier-without-rental" }
  return new Set(rows.map(tierKey)).size < rows.length ? { field: "tiers", reason: "repeated-tier" } : undefined
}

/** A prize with what the broker paid for it: the sum typed, or the one its name was chosen with. */
const withSum = (row: Row): Row => {
  const usual = usualYen(row)
  return row["yen"] !== undefined || usual === undefined ? row : { ...row, yen: usual }
}

/**
 * Attributes without a broker's name that names nothing — spaces or marks
 * alone, such as 「、」 — which is no name to keep, and is left out rather
 * than refused or kept as 「交換所」.
 */
const withoutUnnamedBroker = (attributes: Attributes): Attributes => {
  const broker = text(attributes, "broker")
  return broker === undefined || LETTER.test(broker.normalize("NFKC")) ? attributes : Object.fromEntries(Object.entries(attributes).filter(([key]) => key !== "broker"))
}

/**
 * The rules of a parlor beyond each field's kind: a real name with its
 * branch, a reading and search words that are not junk, an address down
 * to the municipality and the street number, in the prefecture chosen, and
 * corners that read as corners. A broker's name that names nothing is
 * left out, and a prize that names no sum is of the sum its name was chosen
 * with.
 */
export const refineParlor = (sent: Attributes): Result<Attributes, readonly Problem[]> => {
  const attributes = withoutUnnamedBroker(sent)
  if (Object.keys(attributes).length === 0) return Err([{ field: "attributes", reason: "required" }])
  const name = text(attributes, "name")
  const reading = text(attributes, "reading")
  const keywords = attributes["keywords"]
  const address = text(attributes, "address")
  const settledAddress = address === undefined ? undefined : addressOf(address, text(attributes, "prefecture"))
  const tiers = attributes["tiers"]
  const prizes = attributes["prizes"]
  const problems = [
    name === undefined ? undefined : nameProblem(name),
    reading === undefined ? undefined : readingProblem(reading),
    Array.isArray(keywords) ? keywordsProblem(keywords) : undefined,
    settledAddress === undefined || settledAddress.ok ? undefined : settledAddress.error,
    isRows(tiers) ? tiersProblem(tiers) : undefined,
    isRows(prizes) ? prizesProblem(prizes) : undefined,
  ].filter((problem): problem is Problem => problem !== undefined)
  if (problems.length > 0) return Err(problems)
  return Ok({ ...attributes, ...(settledAddress?.ok ? { address: settledAddress.value } : {}), ...(isRows(prizes) ? { prizes: prizes.map(withSum) } : {}) })
}

const nameKey = (name: string): string =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s'’・.\-&!_]/g, "")
    .replace(/[ァ-ヶ]/g, (character) => String.fromCodePoint((character.codePointAt(0) ?? 0) - 0x60))

/**
 * Whether two names are one name as app.p-lens.jp compares them: widths and
 * case aside, katakana as hiragana, and no spaces or marks. A book there
 * keeps a parlor's savings under its name, so the list keeps one parlor to a
 * name, and this must stay the measure the app and the list's check use.
 */
const sameParlorName = (left: string, right: string): boolean => nameKey(left) === nameKey(right)

const KANJI_DIGITS = "一二三四五六七八九"

/** A number under a hundred in kanji, as blocks are numbered — 二, 十, 十二, 二十一 — in digits. */
const digitsOfKanji = (kanji: string): string => {
  const [tens, ones] = kanji.includes("十") ? kanji.split("十") : ["", kanji]
  const tensValue = kanji.includes("十") ? (tens === "" ? 1 : KANJI_DIGITS.indexOf(tens ?? "") + 1) : 0
  const onesValue = ones === undefined || ones === "" ? 0 : KANJI_DIGITS.indexOf(ones) + 1
  return String(tensValue * 10 + onesValue)
}

/**
 * An address as it is compared: widths settled, 2丁目60番8 as 2-60-8, the
 * 大字 and 字 some write and some leave out set aside, and nothing after the
 * street number, where a building or a floor may follow.
 */
const addressKey = (address: string): string => {
  const numbered = plainAddress(address)
    .replace(/[一二三四五六七八九十]+(?=丁目|丁\d)/g, digitsOfKanji)
    .replace(/(?<=\d)ー(?=\d)/g, "-")
    .replace(/(?<=\d)\s*(?:丁目|丁|番地|番)(?:\s*の)?(?=\d)/g, "-")
    .replace(/(?<=\d)の(?=\d)/g, "-")
    .replace(/(?<=\d)(?:丁目|番地|番|号)/g, " ")
    .replace(/ヶ/g, "ケ")
    .replace(/大?字/g, "")
  return (/^.*?\d+(?:\s*-\s*\d+)+/.exec(numbered) ?? /^.*?\d+(?=\s|$)/.exec(numbered) ?? [numbered])[0].replace(/\s/g, "")
}

/**
 * Whether a new parlor and a listed one are at one address, however each
 * writes it: many listed parlors have no position to be near to. Parlors
 * may share a building, so it says no more than that they may be one.
 */
const sameParlorAddress = (added: Attributes, listed: Attributes): boolean => {
  const [left, right] = [text(added, "address"), text(listed, "address")]
  return left !== undefined && right !== undefined && added["prefecture"] === listed["prefecture"] && addressKey(left) === addressKey(right)
}

/**
 * How far ahead a report's day may be: half a year. A parlor posts a
 * change of its rates before it comes, and a report of that is of the day
 * the change begins.
 */
const HALF_A_YEAR = 183

/** The most a count of balls or medals is taken to be: ¥1,000 rents 5,000 balls at the cheapest corner there is. */
const MOST_TOKENS = 100_000

/** The most a broker is taken to have paid for special prizes at one time. */
const MOST_YEN = 100_000

/** The corners as a row chooses one, by what the form calls each. */
const CORNER_OPTIONS = CORNERS.map((corner) => corner.label)

/** What a count is counted in at the corner a row chose: balls or medals. */
const TOKEN_UNITS = { column: "corner", units: wordsByCorner({ pachinko: "玉", pachislot: "枚" }) }

/** What ¥1,000 usually rents at the corner a row chose, shown in its empty count. */
const usualRental = (row: Readonly<Record<string, string>>): string | undefined => {
  const corner = cornerCalled(row["corner"])
  return corner === undefined ? undefined : String(corner.rental)
}

/** One of the two counts a replay usually has at the corner a row chose, shown in its empty cell. */
const usualReplay =
  (count: keyof Corner["replay"]) =>
  (row: Readonly<Record<string, string>>): string | undefined => {
    const corner = cornerCalled(row["corner"])
    return corner === undefined ? undefined : String(corner.replay[count])
  }

/** What a corner that caps its replays is shown as letting a member replay in a day, by its game: an example in the empty count, never sent. */
const REPLAY_CAPS = wordsByCorner({ pachinko: "2000", pachislot: "500" })

/**
 * A parlor's corners as a report states them, a corner a row: chosen from
 * the corners there are, with what ¥1,000 rents — always typed, the usual
 * count only shown in the empty cell, so that what is sent is what the
 * reporter saw and not what the form wrote. Few corners take a fee on a replay,
 * so its two counts are put away until asked for, and so are the most a
 * member may replay in a day and whether they may share what they hold
 * with a companion, which a reporter seldom knows.
 */
const TIERS: Field = {
  key: "tiers",
  label: "料金",
  hint: "分かるコーナーだけで構いません。貸し数は 1,000 円あたりの数を、店舗で確かめて入れてください。",
  kind: {
    type: "rows",
    maxCount: CORNERS.length,
    add: "料金を行追加",
    tucks: { replay: { add: "再プレイ手数料を追加", away: "再プレイ手数料をやめる" }, cap: { add: "再プレイ上限を追加", away: "再プレイ上限をやめる" }, share: { add: "持玉共有（分割）を追加", away: "持玉共有（分割）をやめる" } },
    columns: [
      { key: "corner", label: "遊技コーナー", kind: { type: "choice", options: CORNER_OPTIONS, breaks: CORNER_BREAKS }, required: true },
      { key: "rental", label: "貸し数", labelNote: "(千円あたり)", kind: { type: "number", min: 1, max: MOST_TOKENS }, required: false, labelBy: { column: "corner", labels: wordsByCorner({ pachinko: "貸玉数", pachislot: "貸メダル数" }) }, unitBy: TOKEN_UNITS, placeholderBy: usualRental },
      { key: "replayPaidOut", label: "再プレイ払出", kind: { type: "number", min: 1, max: MOST_TOKENS }, required: false, tucked: "replay", unitBy: TOKEN_UNITS, placeholderBy: usualReplay("paidOut") },
      { key: "replayDeducted", label: "再プレイ減数", kind: { type: "number", min: 1, max: MOST_TOKENS }, required: false, tucked: "replay", unitBy: TOKEN_UNITS, placeholderBy: usualReplay("deducted") },
      { key: "replayCap", label: "再プレイ上限", kind: { type: "number", min: 1, max: MOST_TOKENS, unbounded: NO_REPLAY_CAP }, required: false, tucked: "cap", unitBy: TOKEN_UNITS, placeholderBy: (row) => REPLAY_CAPS[row["corner"] ?? ""], labelBy: { column: "corner", labels: wordsByCorner({ pachinko: "再プレイ上限玉数", pachislot: "再プレイ上限メダル数" }) } },
      { key: "share", label: "持玉共有（分割）", kind: { type: "choice", options: SHARE_OPTIONS }, required: false, initial: "できない", tucked: "share" },
    ],
  },
  required: false,
  amendable: true,
}

/**
 * What a broker usually pays for each of the prizes a report chooses from.
 * A prize is chosen with it in sight, and the sum is typed only where the
 * broker paid another, so a row that names no sum is of this one.
 */
const PRIZE_YEN = { 大: 5000, 中: 1000, 小: 500, 極小: 100 } as const satisfies Readonly<Record<string, number>>

/** The prizes a report chooses from, by the names parlors most often give them, the largest first. */
const PRIZE_NAMES = ["大", "中", "小", "極小"] as const satisfies readonly (keyof typeof PRIZE_YEN)[]

/** What a broker usually pays for the prize a row chose. */
const usualYen = (row: Readonly<Record<string, unknown>>): number | undefined => {
  const name = PRIZE_NAMES.find((candidate) => candidate === row["name"])
  return name === undefined ? undefined : PRIZE_YEN[name]
}

/** What a sum short of the usual one is shown as, in hundredths of it: 2% less. */
const SHORT_OF_USUAL = 98

/** An example of a sum other than the usual one for the prize a row chose, shown in its empty sum and never sent. The smallest prize has none. */
const sumShortOfUsual = (row: Readonly<Record<string, string>>): string | undefined => {
  const usual = usualYen(row)
  return usual === undefined || row["name"] === "極小" ? undefined : String((usual * SHORT_OF_USUAL) / 100)
}

/**
 * What a prize's sum — the one typed, or the usual one — comes to in balls
 * or medals at par, the yen paid over what one costs at the corner: shown
 * in the empty count, for a reporter to see what the parlor takes beside it.
 */
const tokensAtPar = (row: Readonly<Record<string, string>>): string | undefined => {
  const corner = cornerCalled(row["corner"])
  const typed = (row["yen"] ?? "").trim()
  const yen = Number(typed === "" ? usualYen(row) : typed)
  return corner === undefined || !(yen > 0) ? undefined : String(Math.round(yen / corner.rate))
}

/** What the form shows after each prize: what a broker usually pays for it. */
const PRIZE_NOTES = Object.fromEntries(PRIZE_NAMES.map((name) => [name, `（${String(PRIZE_YEN[name])}円相当）`] as const))

/** What the sum is asked for as, and the button that brings it out says, by the prize chosen: only where it is not the one the prize is shown with. */
const SUM_ASKED = Object.fromEntries(PRIZE_NAMES.map((name) => [name, `景品1枚が${String(PRIZE_YEN[name])}円でない場合の手入力`] as const))

/**
 * A parlor's special prizes as a report states them, a prize of a corner a
 * row. What the parlor takes for a prize is the parlor's; what the broker
 * paid for it is not, and is kept apart (`divideReport`).
 */
export const PRIZES: Field = {
  key: "prizes",
  label: "交換率",
  hint: "景品と必要な数を、景品ごとに 1 行で入れてください。交換所で受け取った額が景品の種類の（ ）内の額と違うときだけ、その額を手入力してください。手入力を開かなければ（ ）内の額として記録します。交換率は運営が計算します。薄い数字は例で、入力はされていません。必要な数は、確かめて入れてください。入力した内容は、確かめずにそのまま公開の記録に載ります",
  kind: {
    type: "rows",
    maxCount: 24,
    add: "交換率を行追加",
    tucks: { sum: { add: "交換所で受け取った額の手入力", addBy: { column: "name", labels: SUM_ASKED }, away: "手入力をやめる" } },
    columns: [
      { key: "name", label: "景品の種類", kind: { type: "choice", options: PRIZE_NAMES, notes: PRIZE_NOTES }, required: true, initial: "大", ownLine: "half" },
      { key: "corner", label: "遊技コーナー", kind: { type: "choice", options: CORNER_OPTIONS, breaks: CORNER_BREAKS }, required: true },
      { key: "tokens", label: "必要な数", kind: { type: "number", min: 1, max: MOST_TOKENS }, required: false, unitBy: TOKEN_UNITS, placeholderBy: tokensAtPar },
      { key: "yen", label: "交換所で受け取った額", kind: { type: "number", min: 1, max: MOST_YEN, unit: "円" }, required: false, askedBy: { column: "name", labels: SUM_ASKED }, placeholderBy: sumShortOfUsual, ownLine: "whole", tucked: "sum" },
    ],
  },
  required: false,
  amendable: true,
}

/**
 * The name of the broker that bought the special prizes, said with what it
 * paid. Most brokers have none a player would know, so it is put away
 * beside the prizes until asked for.
 */
/**
 * The order brokers' names already given are offered in: a name opening
 * with its legal form in brackets — (一社)全国流通商適正化協会, (株)… — ahead
 * of the rest, then as Japanese sorts them.
 */
export const brokerOrder = (left: string, right: string): number => {
  const bracketed = (name: string): boolean => /^[(（]/.test(name.trim())
  return Number(bracketed(right)) - Number(bracketed(left)) || left.localeCompare(right, "ja")
}

export const BROKER: Field = {
  key: "broker",
  label: "交換所名",
  hint: "特殊景品を買い取る交換所に名前があれば",
  kind: { type: "text", maxLength: 30 },
  required: false,
  amendable: true,
  tuckedBeside: { field: "prizes", add: "交換所名も追加", away: "交換所名をやめる" },
}

/**
 * A pachinko or pachislot parlor, as app.p-lens.jp's parlor list keeps one,
 * and its corners by rate, which the list keeps in a file of their own
 * (`tiers.jsonl`): a parlor has as many as it has, so they are rows. A
 * parlor gives special prizes for tokens and exchanges nothing for money;
 * the broker that buys the prizes is someone else. A reporter saw both in
 * one visit, so one row says of a prize what the parlor takes for it and
 * what the broker paid them for it — and the two are published apart: what
 * the parlor takes with the parlor, and the yen in p-lens-brokers, as a
 * thing a player saw happen on a day, never as a rate and never with the
 * parlor.
 */
export const parlorSchema: SurveySchema = {
  id: "parlor",
  noun: "店舗",
  nameField: "name",
  asks: { identity: { ask: "店名や住所の変更報告", away: "店名や住所の変更をやめる" } },
  observations: ["add", "locate", "correct", "gone", "amend"],
  observedAhead: HALF_A_YEAR,
  fields: [
    { key: "name", label: "店名", hint: "チェーン名と支店名まで（例：マルハン上小田井駅前店）", kind: { type: "text", maxLength: 30 }, required: true, amendable: true, askedInCorrection: "identity" },
    { key: "reading", label: "よみ", hint: "店名から自動で入ります。違うときだけひらがなで直してください（例：まるはんかみおたいえきまえてん）", kind: { type: "kana", minLength: 3, maxLength: 40, readsFrom: "name" }, required: true, amendable: true, askedInCorrection: "identity" },
    { key: "prefecture", label: "都道府県", kind: { type: "choice", options: PREFECTURES }, required: true, amendable: false },
    {
      key: "address",
      label: "住所",
      hint: "市区町村から番地まで（例：名古屋市西区貴生町68番地）",
      kind: { type: "text", maxLength: 80 },
      required: true,
      amendable: true,
      askedInCorrection: "identity",
    },
    { key: "keywords", label: "検索語", hint: "略称などを読点で区切って（例：Dステ、ディーステ）", kind: { type: "words", maxCount: 10, maxLength: 30 }, required: false, amendable: true, askedInCorrection: "identity" },
    TIERS,
    PRIZES,
    BROKER,
  ],
  refine: refineParlor,
  sameName: sameParlorName,
  alsoNamedBy: ["officialName"],
  alike: { withinMetres: 100, samePlace: sameParlorAddress },
  alsoCalledIn: "keywords",
  reasons: {
    unwritable: "に使えない文字（: \" , ; や連続した空白）が入っています",
    "no-letters": "に文字が入っていません",
    placeholder: "がテスト入力のように見えます",
    forbidden: "に使えない言葉が入っています",
    "strange-characters": "に使えない記号が入っています",
    "no-place": "には地名や支店名まで入れてください（例：マルハン上小田井駅前店）",
    "no-municipality": "に市区町村が入っていません",
    "no-number": "に番地が入っていません",
    "other-prefecture": "の都道府県が選んだものと違います",
    "not-whole": "の数は整数で入れてください",
    "replay-half": "の再プレイは、払出と減数の両方を入れてください",
    "replay-gain": "の再プレイ減数は、再プレイ払出と同じか、それより多い数を入れてください",
    "tier-without-rental": "に、貸玉数・貸メダル数が空いている行があります",
    "repeated-tier": "に同じコーナーが 2 回入っています",
    "prize-without-count": "に、必要な玉数・メダル数が空いている行があります",
    "repeated-prize": "に同じコーナーの同じ景品が 2 回入っています",
    listed: "はすでに一覧にある店舗の名前です。同じ店舗なら一覧から選んで報告し、別の店舗なら支店名まで入れてください",
  },
}
