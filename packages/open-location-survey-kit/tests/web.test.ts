import { describe, expect, test } from "bun:test"

import type { ListedSubject } from "../src/core/listed"
import { readEnvelope } from "../src/core/observation"
import { addedFields, columnAsked, columnLabel, columnPlaceholder, columnUnit, readAttributes, tuckAdd, type Column, type Field } from "../src/core/schema"
import { contributorFor } from "../src/web/contributor"
import { dayAfter, draftFor, envelopeOf, listedValue, localDay, namedDraft, needsPosition, newRow, readingFor, readingWritten, restOf, rowAfter, rowSettled, saysSomething, tuckOut, turnedTo, typedColumns, withoutTuck, withTuck, type Draft } from "../src/web/draft"
import { copyrightIn, repositoryPage } from "../src/vite/credits"
import { clampSize } from "../src/web/frame/resize"
import { blocksOfMarkdown } from "../src/web/markdown"
import { answeredAddress, callerAddress, returnAddressOf } from "../src/web/caller"
import { keptStands } from "../src/web/list"
import { narrowOffered, valuesOfJsonl } from "../src/web/offered"
import { addressOf, findOf, nameOf, paneOf, parentOf, placeOf, reportsOn, showingOf, stepUnder, type Place } from "../src/web/place"
import { comparable, searchSubjects } from "../src/web/search"
import { ADD, aedSchema, CONTRIBUTOR, correctedSchema, envelope, JUDGING } from "./fixtures"

const subject = (id: string, name: string, attributes: Record<string, string | readonly string[]> = {}, position?: { latitude: number; longitude: number }): ListedSubject => ({
  id,
  name,
  position,
  attributes: { name, ...attributes },
})

describe("searchSubjects", () => {
  const subjects = [subject("1", "梅田駅 中央改札", { reading: "うめだえき" }), subject("2", "西梅田駅", { reading: "にしうめだえき" }), subject("3", "市役所", { tags: ["ロビー"] })]

  test("finds by any text field, readings in katakana or half-width, beginnings first", () => {
    expect(searchSubjects(subjects, aedSchema, "ｳﾒﾀﾞ").map((found) => found.id)).toEqual(["1", "2"])
    expect(searchSubjects(subjects, aedSchema, "ろびー").map((found) => found.id)).toEqual(["3"])
    expect(searchSubjects(subjects, aedSchema, " ")).toEqual([])
  })

  test("narrows by every word, split on half- or full-width spaces, each in any field", () => {
    const more = [...subjects, subject("4", "梅田市役所", { reading: "うめだしやくしょ", access: "24時間" }), subject("5", "梅田図書館", { access: "営業時間内" })]
    expect(searchSubjects(more, aedSchema, "梅田 24時間").map((found) => found.id)).toEqual(["4"])
    expect(searchSubjects(more, aedSchema, "ｳﾒﾀﾞ　しやくしょ").map((found) => found.id)).toEqual(["4"])
    expect(searchSubjects(more, aedSchema, "梅田 ろびー")).toEqual([])
  })

  test("takes a name typed with its own space whole, ahead of words found apart", () => {
    const more = [...subjects, subject("4", "中央 梅田", { tags: ["改札"] })]
    expect(searchSubjects(more, aedSchema, "梅田駅 中央").map((found) => found.id)).toEqual(["1"])
    expect(searchSubjects(more, aedSchema, "中央 改札").map((found) => found.id)).toEqual(["1", "4"])
  })

  test("sets widths, case, spaces and marks aside", () => {
    expect(comparable("Ｄ’ステーション 梅田")).toBe(comparable("d'すてしょん梅田"))
  })
})

describe("a field left for later in a new thing", () => {
  const laterSchema = { ...aedSchema, addPosition: "later" as const, fields: aedSchema.fields.map((field) => (field.key === "floor" ? { ...field, whenNew: "later" as const } : field)) }

  test("is not asked for, held or sent in the report of a new thing", () => {
    expect(addedFields(laterSchema).map((field) => field.key)).not.toContain("floor")
    const draft = { ...draftFor(laterSchema, "add", undefined, "2026-10-04"), cc0: true, notCopied: true }
    expect(Object.keys(draft.values)).not.toContain("floor")
    const typed = { ...draft, values: { ...draft.values, name: "梅田駅 中央改札", access: "24時間", floor: "3" } }
    const read = readEnvelope(envelopeOf(laterSchema, typed, CONTRIBUTOR, undefined), { ...JUDGING, schema: laterSchema })
    expect(read.ok ? read.value.submission.observation : read.error).toMatchObject({ kind: "add", attributes: { name: "梅田駅 中央改札", access: "24時間" } })
    expect(read.ok && read.value.submission.observation.kind === "add" ? read.value.submission.observation.attributes["floor"] : "refused").toBeUndefined()
  })

  test("is still read from a new thing a page opened before sends, and asked for once the thing is listed", () => {
    const read = readEnvelope(envelope({ ...ADD, position: undefined, attributes: { ...ADD.attributes, floor: 3 } }), { ...JUDGING, schema: laterSchema })
    expect(read.ok ? read.value.submission.observation : read.error).toMatchObject({ kind: "add", attributes: { floor: 3 } })
    expect(Object.keys(draftFor(laterSchema, "amend", subject("node/1", "梅田駅", { floor: "2" }), "2026-10-04").values)).toContain("floor")
  })
})

describe("a nickname", () => {
  test("is sent under a pseudonym made for the report alone, one the server takes", async () => {
    const draft = { ...draftFor(aedSchema, "gone", subject("node/1", "梅田駅"), "2026-10-04"), nickname: "バク勝ち必勝マン", cc0: true, notCopied: true }
    const made = await contributorFor(draft.nickname, 1_790_000_000_000)
    expect(await contributorFor(draft.nickname, 1_790_000_000_001)).not.toBe(made)
    const read = readEnvelope(envelopeOf(aedSchema, draft, made, undefined), JUDGING)
    expect(read.ok ? read.value.submission.provenance : read.error).toMatchObject({ contributor: made, nickname: "バク勝ち必勝マン" })
  })

  test("can be held against its pseudonym, which keeps its hash after the moment", async () => {
    const hashIn = async (nickname: string, now: number): Promise<string> => (await contributorFor(nickname, now)).slice(14)
    expect(await hashIn(" バク勝ち必勝マン ", 1_790_000_000_000)).toBe(await hashIn("バク勝ち必勝マン", 1_790_000_099_999))
    expect(await hashIn("バク負け必敗マン", 1_790_000_000_000)).not.toBe(await hashIn("バク勝ち必勝マン", 1_790_000_000_000))
    expect((await contributorFor("バク勝ち必勝マン", 0)).startsWith("00000000-0000-7")).toBe(true)
  })

  test("leaves the device's own pseudonym to reports without one", async () => {
    const kept = new Map<string, string>()
    const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) } })
    try {
      const own = await contributorFor(" ", 0)
      expect(await contributorFor("", 1)).toBe(own)
      expect(await contributorFor("バク勝ち必勝マン", 0)).not.toBe(own)
      expect([...kept.values()]).toEqual([own])
    } finally {
      if (before === undefined) Reflect.deleteProperty(globalThis, "localStorage")
      else Object.defineProperty(globalThis, "localStorage", before)
    }
  })

  test("stays with a new thing's report that turns out to be of a listed one", () => {
    const draft = { ...draftFor(aedSchema, "add", undefined, "2026-10-04"), nickname: "バク勝ち必勝マン" }
    const placed = subject("node/1", "梅田駅", {}, { latitude: 34.7, longitude: 135.5 })
    expect([turnedTo(aedSchema, draft, subject("node/1", "梅田駅"))?.nickname, turnedTo(aedSchema, draft, placed)?.nickname]).toEqual(["バク勝ち必勝マン", "バク勝ち必勝マン"])
  })
})

describe("drafts", () => {
  test("a new thing and a placing need a position; a disappearance does not", () => {
    expect(needsPosition(aedSchema, draftFor(aedSchema, "add", undefined, "2026-10-05"))).toBe(true)
    expect(needsPosition(aedSchema, draftFor(aedSchema, "gone", subject("1", "x"), "2026-10-05"))).toBe(false)
  })

  test("a report of what the list has wrong needs a position until it changes something else", () => {
    const draft = draftFor(correctedSchema, "correct", subject("1", "梅田駅"), "2026-10-05")
    expect(needsPosition(correctedSchema, draft)).toBe(true)
    expect(needsPosition(correctedSchema, { ...draft, values: { ...draft.values, name: "大阪梅田駅" } })).toBe(false)
  })

  test("what a thing is known by is corrected with its position, and the rest apart", () => {
    const listed = subject("node/1", "梅田駅", { access: "24時間" }, { latitude: 34.7, longitude: 135.5 })
    const sent = (kind: "correct" | "amend") => {
      const draft = { ...draftFor(correctedSchema, kind, listed, "2026-10-04"), cc0: true, notCopied: true }
      const read = readEnvelope(envelopeOf(correctedSchema, { ...draft, values: { ...draft.values, name: "大阪梅田駅", access: "営業時間内" } }, CONTRIBUTOR, undefined), { ...JUDGING, schema: correctedSchema })
      return read.ok ? read.value.submission.observation : read.error
    }
    expect(sent("correct")).toEqual({ kind: "correct", subject: { id: "node/1", name: "梅田駅" }, position: undefined, attributes: { name: "大阪梅田駅" } } as never)
    expect(sent("amend")).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { access: "営業時間内" } } as never)
  })

  test("a draft that a thing is gone says since which day where one is given, and is taken either way", () => {
    const draft = { ...draftFor(aedSchema, "gone", subject("node/1", "梅田駅"), "2026-10-04"), cc0: true, notCopied: true }
    const taken = (goneOn: string) => ((read) => (read.ok ? read.value.submission.observation : read.error))(readEnvelope(envelopeOf(aedSchema, { ...draft, goneOn }, CONTRIBUTOR, undefined), JUDGING))
    expect(taken("")).toEqual({ kind: "gone", subject: { id: "node/1", name: "梅田駅" } })
    expect(taken("2026-09-30")).toEqual({ kind: "gone", subject: { id: "node/1", name: "梅田駅" }, goneOn: "2026-09-30" })
  })

  test("a new thing's draft becomes a report the server takes", () => {
    const draft = {
      ...draftFor(aedSchema, "add", undefined, "2026-10-04"),
      values: { name: "梅田駅 中央改札", reading: "", access: "24時間", floor: "-1", indoor: true, tags: "改札横、エレベーター前", photo: "" },
      position: { latitude: 34.7, longitude: 135.5, method: "pin" as const, basemap: "gsi-pale" },
      cc0: true,
      notCopied: true,
    }
    const read = readEnvelope(envelopeOf(aedSchema, draft, CONTRIBUTOR, undefined), JUDGING)
    expect(read.ok && read.value.submission.observation.kind === "add" ? read.value.submission.observation.attributes : undefined).toEqual({
      name: "梅田駅 中央改札",
      access: "24時間",
      floor: -1,
      indoor: true,
      tags: ["改札横", "エレベーター前"],
    })
  })

  test("a correction starts from the list and sends only what changed", () => {
    const listed = subject("node/1", "梅田駅", { access: "24時間", tags: ["改札横"] })
    const draft = { ...draftFor(aedSchema, "amend", listed, "2026-10-04"), cc0: true, notCopied: true }
    expect(draft.values["access"]).toBe("24時間")
    const changed = { ...draft, values: { ...draft.values, access: "営業時間内" } }
    const read = readEnvelope(envelopeOf(aedSchema, changed, CONTRIBUTOR, undefined), JUDGING)
    expect(read.ok ? read.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { access: "営業時間内" } })
  })

  test("a field put back as the list has it says nothing in a correction", () => {
    const listed = subject("node/1", "梅田駅", { access: "24時間", tags: ["改札横", "階段下"] })
    const draft = { ...draftFor(aedSchema, "amend", listed, "2026-10-04"), cc0: true, notCopied: true }
    const tags = aedSchema.fields.find((field) => field.key === "tags") as Field
    expect(listedValue(draft, tags)).toBe("改札横、階段下")
    const putBack = { ...draft, values: { ...draft.values, access: "営業時間内", tags: listedValue(draft, tags) } }
    const read = readEnvelope(envelopeOf(aedSchema, putBack, CONTRIBUTOR, undefined), JUDGING)
    expect(read.ok ? read.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { access: "営業時間内" } })
  })

  test("a table opens with one row, and its rows are sent as typed, each cell by its column's kind, an empty row and an empty cell saying nothing", () => {
    const hours: Field = {
      key: "hours",
      label: "開いている時間",
      kind: { type: "rows", maxCount: 3, columns: [{ key: "day", label: "曜日", kind: { type: "choice", options: ["平日", "休日"] }, required: true }, { key: "until", label: "何時まで", kind: { type: "number", min: 0, max: 24 }, required: false }] },
      required: false,
      amendable: true,
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, hours] }
    const draft = { ...draftFor(schema, "amend", subject("node/1", "梅田駅", { access: "24時間" }), "2026-10-04"), cc0: true, notCopied: true }
    expect(draft.values["hours"]).toEqual([{}])
    const untouched = readEnvelope(envelopeOf(schema, { ...draft, values: { ...draft.values, access: "営業時間内" } }, CONTRIBUTOR, undefined), { ...JUDGING, schema })
    expect(untouched.ok ? untouched.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { access: "営業時間内" } })
    const filled = { ...draft, values: { ...draft.values, hours: [{ day: "平日", until: " 22 " }, {}, { day: "休日", until: "" }] } }
    const read = readEnvelope(envelopeOf(schema, filled, CONTRIBUTOR, undefined), { ...JUDGING, schema })
    expect(read.ok ? read.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { hours: [{ day: "平日", until: 22 }, { day: "休日" }] } })
  })

  test("a number's box for no bound is sent as its words, and a correction starts from them", () => {
    const hours: Field = {
      key: "hours",
      label: "開いている時間",
      kind: { type: "rows", maxCount: 3, columns: [{ key: "day", label: "曜日", kind: { type: "choice", options: ["平日", "休日"] }, required: true }, { key: "until", label: "何時まで", kind: { type: "number", min: 0, max: 24, unbounded: "閉まらない" }, required: false }] },
      required: false,
      amendable: true,
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, hours] }
    const draft = { ...draftFor(schema, "amend", subject("node/1", "梅田駅", { access: "24時間" }), "2026-10-04"), cc0: true, notCopied: true }
    const filled = { ...draft, values: { ...draft.values, hours: [{ day: "平日", until: "閉まらない" }, { day: "休日", until: "22" }] } }
    const read = readEnvelope(envelopeOf(schema, filled, CONTRIBUTOR, undefined), { ...JUDGING, schema })
    expect(read.ok ? read.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { hours: [{ day: "平日", until: "閉まらない" }, { day: "休日", until: 22 }] } })
    const listed = { ...subject("node/1", "梅田駅"), attributes: { hours: [{ day: "平日", until: "閉まらない" }] } }
    expect(draftFor(schema, "amend", listed, "2026-10-04").values["hours"]).toEqual([{ day: "平日", until: "閉まらない" }])
  })

  test("a row is added holding its columns' initial values, and one holding nothing else is not sent", () => {
    const sizes: Field = {
      key: "sizes",
      label: "大きさ",
      kind: { type: "rows", maxCount: 3, columns: [{ key: "size", label: "大きさ", kind: { type: "text", maxLength: 4 }, required: true, initial: "小" }, { key: "count", label: "数", kind: { type: "number" }, required: false }] },
      required: false,
      amendable: true,
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, sizes] }
    const columns = sizes.kind.type === "rows" ? sizes.kind.columns : []
    expect(newRow(columns)).toEqual({ size: "小" })
    const draft = { ...draftFor(schema, "amend", subject("node/1", "梅田駅", { access: "24時間" }), "2026-10-04"), cc0: true, notCopied: true }
    const filled = { ...draft, values: { ...draft.values, sizes: [newRow(columns), { size: "小", count: "2" }, { size: "大" }] } }
    const read = readEnvelope(envelopeOf(schema, filled, CONTRIBUTOR, undefined), { ...JUDGING, schema })
    expect(read.ok ? read.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { sizes: [{ size: "小", count: 2 }, { size: "大" }] } })
  })

  test("a reading read from a text is written into a reading left empty or still holding what the reader wrote last, never over what was typed, and only in kana", () => {
    expect(readingWritten("うめだえき", "", undefined, "")).toBe("うめだえき")
    expect(readingWritten("ウメダエキ", "", undefined, "")).toBe("うめだえき")
    expect(readingWritten("うめだえきまえ", "うめだえき", "うめだえき", "")).toBe("うめだえきまえ")
    expect(readingWritten("うめだえきまえ", "うめだ", "うめだえき", "")).toBeUndefined()
    expect(readingWritten("AEDうめだ", "", undefined, "")).toBeUndefined()
    expect(readingWritten("うめだえき", "うめだえき", "うめだえき", "")).toBeUndefined()
  })

  test("a reading as the list has it follows its text, one a person typed does not, and a text put back puts its reading back", () => {
    const listed = { text: "梅田駅", reading: "うめだえき" }
    const read = (text: string): string => (text === "梅田駅前" ? "うめだえきまえ" : "ばいでんえき")
    expect(readingWritten(readingFor("梅田駅前", listed, read), "うめだえき", undefined, listed.reading)).toBe("うめだえきまえ")
    expect(readingWritten(readingFor("梅田駅前", listed, read), "うめだ", undefined, listed.reading)).toBeUndefined()
    expect(readingWritten(readingFor("梅田駅", listed, read), "うめだえきまえ", "うめだえきまえ", listed.reading)).toBe("うめだえき")
    expect(readingWritten(readingFor("梅田駅", listed, read), "うめだえき", "うめだえきまえ", listed.reading)).toBeUndefined()
  })

  test("a cell shows the placeholder its row calls for, or the column's own", () => {
    const price: Column = { key: "price", label: "値段", kind: { type: "number" }, required: false, placeholder: "円", placeholderBy: (row) => (row["size"] === "大" ? "500" : undefined) }
    expect([columnPlaceholder(price, { size: "大" }), columnPlaceholder(price, { size: "小" })]).toEqual(["500", "円"])
  })

  test("a row added holds what its initial choice fills, and one holding nothing else is not sent", () => {
    const sizes: Field = {
      key: "sizes",
      label: "大きさ",
      kind: {
        type: "rows",
        maxCount: 3,
        columns: [
          { key: "size", label: "大きさ", kind: { type: "choice", options: ["大", "小"], notes: { 大: "（500円）", 小: "（300円）" } }, required: true, initial: "大", fills: { 大: { price: "500" }, 小: { price: "300" } } },
          { key: "price", label: "値段", kind: { type: "number" }, required: false },
        ],
      },
      required: false,
      amendable: true,
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, sizes] }
    const columns = sizes.kind.type === "rows" ? sizes.kind.columns : []
    expect(newRow(columns)).toEqual({ size: "大", price: "500" })
    const draft = { ...draftFor(schema, "amend", subject("node/1", "梅田駅", { access: "24時間" }), "2026-10-04"), cc0: true, notCopied: true }
    const filled = { ...draft, values: { ...draft.values, sizes: [newRow(columns), { size: "大", price: "450" }] } }
    const read = readEnvelope(envelopeOf(schema, filled, CONTRIBUTOR, undefined), { ...JUDGING, schema })
    expect(read.ok ? read.value.submission.observation : undefined).toEqual({ kind: "amend", subject: { id: "node/1", name: "梅田駅" }, attributes: { sizes: [{ size: "大", price: 450 }] } })
  })

  test("a choice writes the usual value into the cells it fills, never over what was typed, and takes it back when nothing is chosen", () => {
    const columns: readonly Column[] = [
      { key: "size", label: "大きさ", kind: { type: "choice", options: ["大", "小"] }, required: true, fills: { 大: { price: "500" }, 小: { price: "300" } } },
      { key: "price", label: "値段", kind: { type: "number" }, required: false },
    ]
    const big = rowAfter(columns, {}, "size", "大")
    expect(big).toEqual({ size: "大", price: "500" })
    expect(rowAfter(columns, big, "size", "小")).toEqual({ size: "小", price: "300" })
    const typed = rowAfter(columns, big, "price", "480")
    expect(rowAfter(columns, typed, "size", "小")).toEqual({ size: "小", price: "480" })
    expect(rowAfter(columns, big, "size", "")).toEqual({ size: "", price: "" })
  })

  test("a text writes the usual value once it has stood still, never over what was typed, and writes nothing for a text it has nothing for", () => {
    const columns: readonly Column[] = [
      { key: "size", label: "大きさ", kind: { type: "text", maxLength: 4 }, required: true, fills: { 大: { price: "500" }, 小: { price: "300" } } },
      { key: "price", label: "値段", kind: { type: "number" }, required: false },
    ]
    const big = rowAfter(columns, {}, "size", "大")
    expect(big).toEqual({ size: "大" })
    expect(rowSettled(columns, big, "size")).toEqual({ size: "大", price: "500" })
    expect(rowSettled(columns, { size: "小", price: "500" }, "size")).toEqual({ size: "小", price: "300" })
    expect(rowSettled(columns, { size: "小", price: "480" }, "size")).toEqual({ size: "小", price: "480" })
    const other = { size: "特大", price: "500" }
    expect(rowSettled(columns, other, "size")).toBe(other)
    expect(rowSettled(columns, { size: "", price: "500" }, "size")).toEqual({ size: "", price: "500" })
  })

  test("a column is called by other words where the row's other column calls for them", () => {
    const count: Column = { key: "count", label: "数", kind: { type: "number" }, required: false, labelBy: { column: "of", labels: { 本: "本数", 枚: "枚数" } } }
    expect([columnLabel(count, {}), columnLabel(count, { of: "本" }), columnLabel(count, { of: "個" })]).toEqual(["数", "本数", "数"])
  })

  test("a column is asked for by a question where the row's other column calls for one, its label kept, and counted in the unit it calls for", () => {
    const price: Column = { key: "price", label: "値段", kind: { type: "number" }, required: false, askedBy: { column: "of", labels: { 本: "100円でない場合" } }, unitBy: { column: "of", units: { 枚: "枚" } } }
    expect([columnAsked(price, { of: "本" }), columnLabel(price, { of: "本" }), columnAsked(price, {})]).toEqual(["100円でない場合", "値段", "値段"])
    expect([columnUnit(price, { of: "枚" }), columnUnit(price, { of: "本" })]).toEqual(["枚", undefined])
    expect(columnUnit({ ...price, kind: { type: "number", unit: "円" } }, { of: "本" })).toBe("円")
  })

  test("two tables joined are sent together, a card a row of each, what they share with both, and refused where one lacks the other's", () => {
    const sizes: Field = { key: "sizes", label: "大きさ", kind: { type: "rows", maxCount: 3, columns: [{ key: "size", label: "大きさ", kind: { type: "choice", options: ["大", "小"] }, required: true }, { key: "count", label: "数", kind: { type: "number" }, required: false }] }, required: false, amendable: true }
    const prices: Field = {
      key: "prices",
      label: "値段",
      kind: { type: "rows", maxCount: 3, columns: [{ key: "size", label: "大きさ", kind: { type: "choice", options: ["大", "小"] }, required: true }, { key: "of", label: "品", kind: { type: "choice", options: ["本", "枚"] }, required: true, initial: "本" }, { key: "yen", label: "円", kind: { type: "number" }, required: false }] },
      required: false,
      amendable: true,
      joins: { field: "sizes", by: "size", label: "大きさと値段" },
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, sizes, prices] }
    const draft = { ...draftFor(schema, "amend", subject("node/1", "梅田駅", { access: "24時間" }), "2026-10-04"), cc0: true, notCopied: true }
    const read = (values: Draft["values"]) => {
      const judged = readEnvelope(envelopeOf(schema, { ...draft, values: { ...draft.values, ...values } }, CONTRIBUTOR, undefined), { ...JUDGING, schema })
      return judged.ok ? (judged.value.submission.observation as { readonly attributes?: unknown }).attributes : judged.error.map((problem) => `${problem.field}:${problem.reason}`)
    }
    expect(typedColumns(prices).map((column) => column.key)).toEqual(["of", "yen"])
    expect([draft.values["sizes"], draft.values["prices"]]).toEqual([[{}], [{ of: "本" }]])
    expect(read({ access: "営業時間内" })).toEqual({ access: "営業時間内" })
    expect(read({ sizes: [{ size: "大", count: "2" }, {}, { size: "小" }], prices: [{ of: "枚", yen: "5" }, { of: "本" }, { of: "本", yen: "9" }] })).toEqual({
      sizes: [{ size: "大", count: 2 }, { size: "小" }],
      prices: [{ size: "大", of: "枚", yen: 5 }, { size: "小", of: "本", yen: 9 }],
    })
    expect(read({ sizes: [{ size: "大" }] })).toEqual({ sizes: [{ size: "大" }], prices: [{ size: "大", of: "本" }] })
    expect(read({ prices: [{ of: "本", yen: "5" }] })).toEqual(["prices:incomplete-row"])
    const judged = (sent: Record<string, unknown>) => {
      const answer = readAttributes(schema, sent, "amend")
      return answer.ok ? [] : answer.error.map((problem) => `${problem.field}:${problem.reason}`)
    }
    expect([judged({ sizes: [{ size: "大" }] }), judged({ prices: [{ size: "大", of: "本" }] }), judged({ sizes: [{ size: "大" }], prices: [{ size: "小", of: "本" }] })]).toEqual([["prices:not-joined"], ["sizes:not-joined"], ["prices:not-joined", "sizes:not-joined"]])
    const listed = { ...subject("node/1", "梅田駅"), attributes: { sizes: [{ size: "小" }, { size: "大" }], prices: [{ size: "大", of: "枚", yen: 5 }] } }
    const begun = draftFor(schema, "amend", listed, "2026-10-04")
    expect(begun.values["prices"]).toEqual([{ of: "本" }, { of: "枚", yen: "5" }])
    expect(saysSomething(schema, begun)).toBe(false)
  })

  test("a group asked for is sent blank until filled in, and refused; put away, it says nothing", () => {
    const sizes: Field = {
      key: "sizes",
      label: "大きさ",
      kind: {
        type: "rows",
        maxCount: 3,
        tucks: { fee: { add: "手数料を追加", away: "手数料をやめる" } },
        columns: [
          { key: "size", label: "大きさ", kind: { type: "choice", options: ["大", "小"] }, required: true, initial: "大" },
          { key: "paid", label: "払", kind: { type: "number" }, required: false, tucked: "fee" },
          { key: "taken", label: "引", kind: { type: "number" }, required: false, tucked: "fee" },
        ],
      },
      required: false,
      amendable: true,
    }
    const keeper: Field = { key: "keeper", label: "管理者", kind: { type: "text", maxLength: 10 }, required: false, amendable: true, tuckedBeside: { field: "sizes", add: "管理者も追加", away: "やめる" } }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, sizes, keeper] }
    const columns = sizes.kind.type === "rows" ? sizes.kind.columns : []
    const draft = { ...draftFor(schema, "amend", subject("node/1", "梅田駅", { access: "24時間" }), "2026-10-04"), cc0: true, notCopied: true }
    const read = (values: Draft["values"]) => {
      const judged = readEnvelope(envelopeOf(schema, { ...draft, values: { ...draft.values, ...values } }, CONTRIBUTOR, undefined), { ...JUDGING, schema })
      return judged.ok ? (judged.value.submission.observation as { readonly attributes?: unknown }).attributes : judged.error.map((problem) => `${problem.field}:${problem.reason}`)
    }
    const closed = newRow(columns)
    const opened = withTuck(columns, closed, "fee")
    expect([tuckOut(columns, closed, "fee"), tuckOut(columns, opened, "fee"), opened]).toEqual([false, true, { size: "大", paid: "", taken: "" }])
    const usual = columns.map((column) => (column.key === "taken" ? { ...column, initial: "6" } : column))
    expect([newRow(usual), withTuck(usual, newRow(usual), "fee")]).toEqual([{ size: "大" }, { size: "大", paid: "", taken: "6" }])
    expect(withoutTuck(columns, { ...opened, paid: "5" }, "fee")).toEqual(closed)
    expect(read({ sizes: [opened] })).toEqual(["sizes:unanswered"])
    expect(read({ sizes: [{ ...opened, paid: "5" }] })).toEqual(["sizes:unanswered"])
    expect(read({ sizes: [{ ...opened, paid: "5", taken: "6" }] })).toEqual({ sizes: [{ size: "大", paid: 5, taken: 6 }] })
    expect(read({ sizes: [{ size: "小" }] })).toEqual({ sizes: [{ size: "小" }] })
    expect(read({ sizes: [{ size: "小" }], keeper: "" })).toEqual(["keeper:unanswered"])
    expect(read({ keeper: "" })).toEqual(["keeper:unanswered"])
    expect(read({ keeper: "駅" })).toEqual({ keeper: "駅" })
    expect(read({ sizes: [{ size: "小" }], keeper: undefined })).toEqual({ sizes: [{ size: "小" }] })
    expect(draft.values["keeper"]).toBeUndefined()
  })

  test("a group put away is brought out by other words where the row's other column calls for them", () => {
    const tuck = { add: "値段を追加", addBy: { column: "of", labels: { 本: "100円でない場合" } }, away: "値段をやめる" }
    expect([tuckAdd(tuck, { of: "本" }), tuckAdd(tuck, { of: "枚" }), tuckAdd(tuck, {})]).toEqual(["100円でない場合", "値段を追加", "値段を追加"])
  })

  test("the last day a report may be of is so many days on, across a month's end", () => {
    expect(dayAfter("2026-10-05", 0)).toBe("2026-10-05")
    expect(dayAfter("2026-10-05", 30)).toBe("2026-11-04")
  })

  test("the day is the device's own", () => {
    expect(localDay(new Date(2026, 9, 5, 23, 59))).toBe("2026-10-05")
  })
})

describe("a new thing that turns out to be a listed one", () => {
  const schema = { ...correctedSchema, alsoCalledIn: "tags", sameName: (left: string, right: string) => left.replace(/\s/g, "") === right.replace(/\s/g, "") }
  const position = { latitude: 34.7, longitude: 135.5, method: "pin" as const, basemap: "gsi-pale" }
  const started = draftFor(schema, "add", undefined, "2026-10-05")
  const draft = { ...started, position, observedOn: "2026-10-03", source: { kind: "publication" as const }, cc0: true, notCopied: true, values: { ...started.values, name: "梅田", reading: "うめだ", access: "24時間", tags: "改札横" } }
  const sent = (from: Parameters<typeof envelopeOf>[1]) => (envelopeOf(schema, from, CONTRIBUTOR, undefined) as { readonly submission: { readonly observation: unknown } }).submission.observation

  test("is a correction of the rest where the list has a position: what was typed, its name among the other names, and no reading or position", () => {
    const turned = turnedTo(schema, draft, subject("a", "梅田駅", { tags: ["うめえき"], access: "営業時間内" }, { latitude: 34.7, longitude: 135.5 }))
    expect(turned === undefined ? undefined : sent(turned)).toEqual({ kind: "amend", subject: { id: "a", name: "梅田駅" }, attributes: { access: "24時間", tags: ["うめえき", "梅田", "改札横"] } })
    expect([turned?.observedOn, turned?.source.kind, turned?.cc0]).toEqual(["2026-10-03", "publication", true])
  })

  test("is a report of its position where the list has none, and what else was typed is held to follow it, to be consented to anew", () => {
    const listed = subject("a", "梅 田")
    const turned = turnedTo(schema, draft, listed)
    expect(turned === undefined ? undefined : sent(turned)).toEqual({ kind: "locate", subject: { id: "a", name: "梅 田" }, position })
    const rest = restOf(schema, turned ?? draft, listed)
    expect(sent(rest)).toEqual({ kind: "amend", subject: { id: "a", name: "梅 田" }, attributes: { access: "24時間", tags: ["改札横"] } })
    expect([rest.cc0, rest.notCopied, saysSomething(schema, rest)]).toEqual([false, false, true])
  })

  test("a position reported with nothing else typed has nothing left unsent", () => {
    const listed = subject("a", "梅田駅", { tags: ["うめえき"] })
    expect(saysSomething(schema, restOf(schema, draftFor(schema, "locate", listed, "2026-10-05"), listed))).toBe(false)
  })

  test("is asked about by what it says of the person's answers, which only a new thing carries", () => {
    expect(envelopeOf(schema, { ...draft, apartFrom: ["b"] }, CONTRIBUTOR, undefined)).toMatchObject({ apartFrom: ["b"] })
    expect(envelopeOf(schema, draftFor(schema, "gone", subject("a", "梅田駅"), "2026-10-05"), CONTRIBUTOR, undefined)).not.toHaveProperty("apartFrom")
  })
})

describe("places", () => {
  const listed = subject("node/1", "市役所")
  const subjects = new Map([[listed.id, listed]])
  const read = (address: string): Place => {
    const url = new URL(address, "https://survey.example")
    return placeOf(url.pathname, url.search)
  }

  test("every place has an address that reads back as itself, ids with slashes included", () => {
    const places: readonly Place[] = [
      { type: "list" },
      { type: "map" },
      { type: "subject", id: "osm:way/1" },
      { type: "report", kind: "add", id: undefined },
      { type: "report", kind: "amend", id: "osm:way/1" },
      { type: "placing", kind: "locate", id: "osm:way/1" },
      { type: "taken", ref: "42" },
      { type: "privacy" },
      { type: "licenses" },
    ]
    for (const place of places) expect(read(addressOf(place))).toEqual(place)
  })

  test("an address that names no place is the list", () => {
    expect(read("/nowhere")).toEqual({ type: "list" })
    expect(read("/subject")).toEqual({ type: "list" })
    expect(read("/report?kind=repaint")).toEqual({ type: "list" })
  })

  test("the list is beside, the map and placing in the middle, a thing and its report on the far side", () => {
    expect(paneOf("list")).toBe("side")
    expect(paneOf("map")).toBe("main")
    expect(paneOf("placing")).toBe("main")
    expect(paneOf("subject")).toBe("aux")
    expect(paneOf("report")).toBe("aux")
    expect(paneOf("privacy")).toBe("page")
  })

  test("going back with no history leads one step up", () => {
    expect(parentOf({ type: "placing", kind: "add", id: undefined })).toEqual({ type: "report", kind: "add", id: undefined })
    expect(parentOf({ type: "report", kind: "amend", id: "node/1" })).toEqual({ type: "subject", id: "node/1" })
    expect(parentOf({ type: "report", kind: "add", id: undefined })).toEqual({ type: "list" })
    expect(parentOf({ type: "subject", id: "node/1" })).toEqual({ type: "list" })
  })

  test("closing the detail leads under all of it, to the list or the map it was opened over", () => {
    const [list, map] = [{ type: "list" } as const, { type: "map" } as const]
    const looked = (id: string): Place => ({ type: "subject", id })
    const trail: readonly (Place | undefined)[] = [list, map, looked("a"), { type: "report", kind: "locate", id: "a" }, { type: "placing", kind: "locate", id: "a" }, looked("b")]
    expect([2, 3, 4, 5].map((step) => stepUnder(trail, step))).toEqual([1, 1, 1, 1])
    expect(stepUnder([list, looked("a")], 1)).toBe(0)
    expect(stepUnder([looked("a")], 0)).toBeUndefined()
    expect(stepUnder([undefined, undefined, looked("a")], 2)).toBeUndefined()
  })

  test("a place shows the listed thing it names", () => {
    expect(showingOf({ type: "subject", id: "node/1" }, subjects, aedSchema)).toEqual({ type: "subject", subject: listed })
    expect(showingOf({ type: "report", kind: "amend", id: "node/1" }, subjects, aedSchema)).toEqual({ type: "report", kind: "amend", subject: listed })
    expect(showingOf({ type: "report", kind: "add", id: undefined }, subjects, aedSchema)).toEqual({ type: "report", kind: "add", subject: undefined })
  })

  test("a thing with no position is located, and one with a position is corrected", () => {
    const waiting = subject("a", "梅田駅")
    const placed = subject("b", "難波駅", {}, { latitude: 34.7, longitude: 135.5 })
    const both = new Map([waiting, placed].map((each) => [each.id, each] as const))
    expect(reportsOn(waiting, correctedSchema)).toEqual(["locate", "amend", "gone"])
    expect(reportsOn(placed, correctedSchema)).toEqual(["correct", "amend", "gone"])
    expect(reportsOn(placed, aedSchema)).toEqual(["amend", "gone"])
    expect(showingOf({ type: "placing", kind: "correct", id: "b" }, both, correctedSchema)).toEqual({ type: "placing", kind: "correct", subject: placed })
    expect(showingOf({ type: "report", kind: "locate", id: "b" }, both, correctedSchema)).toBeUndefined()
    expect(showingOf({ type: "report", kind: "correct", id: "a" }, both, correctedSchema)).toBeUndefined()
  })

  test("a place naming a thing the list lacks, or a report that makes no sense, shows nothing", () => {
    expect(showingOf({ type: "subject", id: "node/9" }, subjects, aedSchema)).toBeUndefined()
    expect(showingOf({ type: "report", kind: "amend", id: undefined }, subjects, aedSchema)).toBeUndefined()
    expect(showingOf({ type: "report", kind: "add", id: "node/1" }, subjects, aedSchema)).toBeUndefined()
    expect(showingOf({ type: "placing", kind: "amend", id: "node/1" }, subjects, aedSchema)).toBeUndefined()
  })
})

describe("a file of the list kept from an earlier visit", () => {
  test("stands for the published one only where both tell the same version", () => {
    expect(keptStands('"a1"', '"a1"')).toBe(true)
    expect(keptStands('"a1"', '"b2"')).toBe(false)
    expect(keptStands('"a1"', undefined)).toBe(false)
    expect(keptStands(undefined, undefined)).toBe(false)
  })
})

describe("what an address asks the list to be searched for", () => {
  test("is what `find` names, and nothing where it names none", () => {
    expect(findOf("?find=%E3%82%AC%E3%82%A4%E3%82%A2%20%E9%9B%A3%E6%B3%A2%E5%BA%97&return=https%3A%2F%2Fapp.test%2F")).toBe("ガイア 難波店")
    expect(findOf("?find=%20%20")).toBe("")
    expect(findOf("")).toBe("")
  })
})

describe("what an address names a new thing", () => {
  test("is what `name` gives, only where the address opens a report of a new thing", () => {
    const search = "?kind=add&name=%20%E3%82%AC%E3%82%A4%E3%82%A2%20%E9%9B%A3%E6%B3%A2%E5%BA%97%20&return=https%3A%2F%2Fapp.test%2F"
    expect(nameOf(placeOf("/report", search), search)).toBe("ガイア 難波店")
    expect(nameOf(placeOf("/report", "?kind=add&name=%20%20"), "?kind=add&name=%20%20")).toBeUndefined()
    expect(nameOf(placeOf("/report", "?kind=add"), "?kind=add")).toBeUndefined()
    expect(nameOf(placeOf("/report", "?kind=amend&id=a1&name=x"), "?kind=amend&id=a1&name=x")).toBeUndefined()
    expect(nameOf(placeOf("/subject", "?id=a1&name=x"), "?id=a1&name=x")).toBeUndefined()
  })

  test("goes into the name field of the draft, and nothing else changes", () => {
    const draft = draftFor(aedSchema, "add", undefined, "2026-12-15")
    const named = namedDraft(draft, aedSchema.nameField, "駅前AED")
    expect(named.values[aedSchema.nameField]).toBe("駅前AED")
    expect({ ...named, values: { ...named.values, [aedSchema.nameField]: draft.values[aedSchema.nameField] } }).toEqual(draft)
  })
})

describe("the frame's panes", () => {
  test("a width is kept within its bounds, a minimum above the maximum yielding to it", () => {
    expect(clampSize(100, 200, 360)).toBe(200)
    expect(clampSize(500, 200, 360)).toBe(360)
    expect(clampSize(250, 200, 360)).toBe(250)
    expect(clampSize(300, 400, 320)).toBe(320)
  })
})

describe("credits", () => {
  test("the copyright is the notice in the licence text, the author where it has none", () => {
    expect(copyrightIn("MIT License\n\nCopyright (c) 2026 Someone\n\nPermission is hereby granted", "Author")).toBe("Copyright (c) 2026 Someone")
    expect(copyrightIn("Licensed under the Apache License. The copyright holder grants", { name: "Author" })).toBe("Author")
    expect(copyrightIn(undefined, undefined)).toBeUndefined()
  })

  test("a repository is a page to open, however the manifest writes it", () => {
    expect(repositoryPage("git+https://github.com/maplibre/maplibre-gl-js.git")).toBe("https://github.com/maplibre/maplibre-gl-js")
    expect(repositoryPage("git://github.com/mapbox/earcut.git")).toBe("https://github.com/mapbox/earcut")
    expect(repositoryPage("git@github.com:solidjs/solid.git")).toBe("https://github.com/solidjs/solid")
    expect(repositoryPage("github:mourner/kdbush")).toBe("https://github.com/mourner/kdbush")
    expect(repositoryPage("mourner/tinyqueue")).toBe("https://github.com/mourner/tinyqueue")
    expect(repositoryPage(undefined)).toBeUndefined()
  })
})

describe("blocksOfMarkdown", () => {
  test("reads headings, paragraphs and lists, joining a paragraph's lines", () => {
    expect(blocksOfMarkdown("# 方針\n\n一行目\n二行目\n\n## 保存するもの\n\n- ひとつ\n- ふたつ\n")).toEqual([
      { type: "heading", level: 1, inlines: [{ type: "text", text: "方針" }] },
      { type: "paragraph", inlines: [{ type: "text", text: "一行目二行目" }] },
      { type: "heading", level: 2, inlines: [{ type: "text", text: "保存するもの" }] },
      { type: "list", items: [[{ type: "text", text: "ひとつ" }], [{ type: "text", text: "ふたつ" }]] },
    ])
  })

  test("a heading need not be set apart from what follows it", () => {
    expect(blocksOfMarkdown("## 見出し\n本文").map((block) => block.type)).toEqual(["heading", "paragraph"])
  })

  test("reads strong text and links, and leaves out comments", () => {
    expect(blocksOfMarkdown("<!-- 編集する人へ -->\n\n**必ず**[一覧](https://list.example/)を見る")).toEqual([
      { type: "paragraph", inlines: [{ type: "strong", text: "必ず" }, { type: "link", text: "一覧", url: "https://list.example/" }, { type: "text", text: "を見る" }] },
    ])
  })

  test("a link to anything but a page or a mail address stays text, and HTML is not passed through", () => {
    expect(blocksOfMarkdown("[押す](javascript:alert(1))<b>x</b>")).toEqual([{ type: "paragraph", inlines: [{ type: "text", text: "[押す](javascript:alert(1))<b>x</b>" }] }])
  })
})

describe("callers", () => {
  const origins = ["https://app.example", "http://localhost:8136"]
  const naming = (address: string): string => `?${new URLSearchParams({ return: address }).toString()}`

  test("a return address is taken from the query when it is a page of an origin named", () => {
    expect(returnAddressOf(naming("https://app.example/back?game=a"), origins)).toBe("https://app.example/back?game=a")
    expect(returnAddressOf(naming("http://localhost:8136/back"), origins)).toBe("http://localhost:8136/back")
    expect(returnAddressOf("?kind=add", origins)).toBeUndefined()
  })

  test("a return address anywhere else is passed over", () => {
    const elsewhere = [
      "https://evil.example/back",
      "https://app.example.evil.example/back",
      "https://app.example@evil.example/back",
      "http://app.example/back",
      "https://app.example:8443/back",
      "//app.example/back",
      "/back",
      "javascript:alert(1)",
      "data:text/html,x",
      "",
    ]
    elsewhere.forEach((address) => expect(returnAddressOf(naming(address), origins)).toBeUndefined())
    expect(returnAddressOf(naming("https://app.example/back"), [])).toBeUndefined()
  })

  test("an address kept is held to the origins again when it is read back", () => {
    expect(callerAddress("https://app.example/back", origins)).toBe("https://app.example/back")
    expect(callerAddress("https://evil.example/back", origins)).toBeUndefined()
    expect(callerAddress(undefined, origins)).toBeUndefined()
  })

  test("an answer goes into the query beside what the caller put there", () => {
    const answered = new URL(answeredAddress("https://app.example/back?game=a", { report: "0199-x", name: "梅田駅 中央改札 & 東" }))
    expect(`${answered.origin}${answered.pathname}`).toBe("https://app.example/back")
    expect(Object.fromEntries(answered.searchParams)).toEqual({ game: "a", report: "0199-x", name: "梅田駅 中央改札 & 東" })
  })

  test("an answer of nothing goes back as the caller's address was", () => {
    expect(answeredAddress("https://app.example/back?game=a", {})).toBe("https://app.example/back?game=a")
  })
})

describe("offered values", () => {
  test("are each text under the key once, trimmed, passing over what is not one", () => {
    const text = ['{"name":" 甲 "}', '{"name":"乙"}', '{"name":"甲"}', '{"name":3}', '{"other":"丙"}', "not json", ""].join("\n")
    expect(valuesOfJsonl(text, "name")).toEqual(["甲", "乙"])
  })

  test("narrow to what holds the text, beginnings first, in the order given", () => {
    const values = ["(社)中央リサイクル", "中央商事", "東西中央"]
    expect(narrowOffered(values, "")).toEqual(values)
    expect(narrowOffered(values, "中央")).toEqual(["中央商事", "(社)中央リサイクル", "東西中央"])
    expect(narrowOffered(values, "北")).toEqual([])
  })
})
