import { describe, expect, test } from "bun:test"

import { alikeOf } from "../src/core/alike"
import { subjectUnknown } from "../src/core/known"
import { withApproximate } from "../src/core/approximate"
import { subjectsOfJsonl, type ListedSubject } from "../src/core/listed"
import { nameTaken } from "../src/core/namesake"
import { readEnvelope } from "../src/core/observation"
import { problemText } from "../src/core/problem-text"
import { readAttributes, type Attributes, type Field, type SurveySchema } from "../src/core/schema"
import { japanese } from "../src/core/words"
import { ADD, aedSchema, correctedSchema, envelope, JUDGING, namedOnceSchema } from "./fixtures"

describe("readAttributes", () => {
  test("reads each field by its kind: text settled, kana in hiragana, words deduplicated", () => {
    const read = readAttributes(aedSchema, ADD.attributes, "add")
    expect(read).toEqual({ ok: true, value: { name: "梅田駅 中央改札", reading: "うめだえき", access: "24時間", floor: -1, indoor: true, tags: ["改札横"] } })
  })

  test("needs the required fields of a new thing", () => {
    const read = readAttributes(aedSchema, { name: "梅田駅" }, "add")
    expect(read).toEqual({ ok: false, error: [{ field: "access", reason: "required" }] })
  })

  test("refuses values that are not of their field's kind", () => {
    const read = readAttributes(aedSchema, { name: "x", reading: "ume da 1", access: "夜だけ", floor: 500, tags: ["a", "b", "c", "d"] }, "add")
    expect(read.ok ? [] : read.error.map((problem) => `${problem.field}:${problem.reason}`)).toEqual(["name:too-short", "reading:not-kana", "access:not-a-choice", "floor:out-of-range", "tags:too-many"])
  })

  test("takes no photo until the kit has somewhere to keep one", () => {
    const read = readAttributes(aedSchema, { ...ADD.attributes, photo: "data:image/png;base64,AAAA" }, "add")
    expect(read).toEqual({ ok: false, error: [{ field: "photo", reason: "unsupported" }] })
  })

  test("a correction takes only correctable fields, and needs one", () => {
    expect(readAttributes(aedSchema, { access: "営業時間内", indoor: false }, "amend")).toEqual({ ok: true, value: { access: "営業時間内" } })
    expect(readAttributes(aedSchema, { indoor: false }, "amend")).toEqual({ ok: false, error: [{ field: "attributes", reason: "required" }] })
  })

  test("reads a table row by row: empty rows dropped, each cell by its column's kind, a row short of a required cell or holding a wrong one refused", () => {
    const hours: Field = {
      key: "hours",
      label: "開いている時間",
      kind: { type: "rows", maxCount: 2, columns: [{ key: "day", label: "曜日", kind: { type: "choice", options: ["平日", "休日"] }, required: true }, { key: "until", label: "何時まで", kind: { type: "number", min: 0, max: 24 }, required: false }] },
      required: false,
      amendable: true,
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, hours] }
    expect(readAttributes(schema, { hours: [{ day: "平日", until: 22, extra: "x" }, {}, { day: " 休日 " }] }, "amend")).toEqual({ ok: true, value: { hours: [{ day: "平日", until: 22 }, { day: "休日" }] } })
    expect(readAttributes(schema, { hours: [{ until: 22 }] }, "amend")).toEqual({ ok: false, error: [{ field: "hours", reason: "incomplete-row" }] })
    expect(readAttributes(schema, { hours: [{ day: "毎日" }] }, "amend")).toEqual({ ok: false, error: [{ field: "hours", reason: "invalid-row" }] })
    expect(readAttributes(schema, { hours: [{ day: "平日" }, { day: "休日" }, { day: "平日" }] }, "amend")).toEqual({ ok: false, error: [{ field: "hours", reason: "too-many" }] })
    expect(readAttributes(schema, { hours: [{}] }, "amend")).toEqual({ ok: false, error: [{ field: "attributes", reason: "required" }] })
  })

  test("takes a number's words for no bound in place of the number, and no other words", () => {
    const hours: Field = {
      key: "hours",
      label: "開いている時間",
      kind: { type: "rows", maxCount: 2, columns: [{ key: "day", label: "曜日", kind: { type: "choice", options: ["平日", "休日"] }, required: true }, { key: "until", label: "何時まで", kind: { type: "number", min: 0, max: 24, unbounded: "閉まらない" }, required: false }] },
      required: false,
      amendable: true,
    }
    const schema = { ...aedSchema, fields: [...aedSchema.fields, hours] }
    expect(readAttributes(schema, { hours: [{ day: "平日", until: "閉まらない" }, { day: "休日", until: 22 }] }, "amend")).toEqual({ ok: true, value: { hours: [{ day: "平日", until: "閉まらない" }, { day: "休日", until: 22 }] } })
    expect(readAttributes(schema, { hours: [{ day: "平日", until: "ずっと" }] }, "amend")).toEqual({ ok: false, error: [{ field: "hours", reason: "invalid-row" }] })
  })

  test("runs the schema's own rules last, which may settle values", () => {
    const strict = { ...aedSchema, refine: () => ({ ok: false as const, error: [{ field: "name", reason: "no-station" }] }) }
    expect(readAttributes(strict, ADD.attributes, "add")).toEqual({ ok: false, error: [{ field: "name", reason: "no-station" }] })
  })
})

describe("readEnvelope", () => {
  test("takes a new thing with its position rounded and the basemap it was pinned on", () => {
    const read = readEnvelope(envelope(ADD), JUDGING)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.submission.observation).toMatchObject({ kind: "add", position: { latitude: 34.7041235, longitude: 135.4981, method: "pin", basemap: "gsi-pale" } })
  })

  test("refuses a pin placed on a basemap the survey does not offer", () => {
    const read = readEnvelope(envelope({ ...ADD, position: { ...ADD.position, basemap: "google" } }), JUDGING)
    expect(read).toEqual({ ok: false, error: [{ field: "position", reason: "basemap" }] })
  })

  test("takes a new thing with no position where the survey leaves it for later", () => {
    const { position: _position, ...unplaced } = ADD
    const read = readEnvelope(envelope(unplaced), { ...JUDGING, schema: { ...aedSchema, addPosition: "later" } })
    expect(read.ok && read.value.submission.observation.kind === "add" ? read.value.submission.observation.position : "missing").toBeUndefined()
  })

  test("refuses a new thing's position where the survey leaves it for later", () => {
    const read = readEnvelope(envelope(ADD), { ...JUDGING, schema: { ...aedSchema, addPosition: "later" } })
    expect(read).toEqual({ ok: false, error: [{ field: "position", reason: "not-allowed" }] })
  })

  test("refuses a new thing with no position where the survey asks for it", () => {
    const { position: _position, ...unplaced } = ADD
    expect(readEnvelope(envelope(unplaced), JUDGING).ok).toBe(false)
  })

  test("takes a GPS position without a basemap", () => {
    const read = readEnvelope(envelope({ ...ADD, position: { latitude: 34.7, longitude: 135.5, method: "gps", basemap: "anything" } }), JUDGING)
    expect(read.ok && read.value.submission.observation.kind === "add" ? read.value.submission.observation.position?.basemap : "missing").toBeUndefined()
  })

  test("needs both consents", () => {
    for (const consent of [{ cc0: true }, { notCopied: true }, null]) {
      const read = readEnvelope(envelope(ADD, {}, consent), JUDGING)
      expect(read.ok ? [] : read.error).toContainEqual({ field: "consent", reason: "required" })
    }
  })

  describe("a report that the list has a thing wrong", () => {
    const subject = { id: "node/1", name: "梅田駅" }
    const position = { latitude: 34.7, longitude: 135.5, method: "gps", basemap: undefined }
    const correct = (sent: Record<string, unknown>) => readEnvelope(envelope({ kind: "correct", subject, ...sent }), { ...JUDGING, schema: correctedSchema })

    test("gives a position, what the thing is known by, or both", () => {
      const taken = (sent: Record<string, unknown>) => ((read) => (read.ok ? read.value.submission.observation : read.error))(correct(sent))
      expect(taken({ position, attributes: {} })).toEqual({ kind: "correct", subject, position, attributes: {} } as never)
      expect(taken({ attributes: { name: "大阪梅田駅" } })).toEqual({ kind: "correct", subject, position: undefined, attributes: { name: "大阪梅田駅" } } as never)
      expect(taken({ position, attributes: { name: "大阪梅田駅" } })).toEqual({ kind: "correct", subject, position, attributes: { name: "大阪梅田駅" } } as never)
    })

    test("is refused saying neither, or only what is corrected apart from the position", () => {
      const refused = [{ field: "attributes", reason: "required" }]
      expect(correct({ attributes: {} })).toEqual({ ok: false, error: refused })
      expect(correct({ attributes: { access: "24時間" } })).toEqual({ ok: false, error: refused })
    })

    test("is refused with a position that is not one", () => {
      expect(correct({ position: { latitude: 99, longitude: 0, method: "gps" }, attributes: { name: "大阪梅田駅" } })).toEqual({ ok: false, error: [{ field: "position", reason: "invalid" }] })
    })
  })

  test("refuses a kind the survey does not take", () => {
    const read = readEnvelope(envelope({ kind: "gone", subject: { id: "1", name: "x" } }), { ...JUDGING, schema: { ...aedSchema, observations: ["add"] } })
    expect(read).toEqual({ ok: false, error: [{ field: "kind", reason: "not-allowed" }] })
  })

  test("takes how it was known by its kind alone, keeping nothing else that was sent with it", () => {
    const written = readEnvelope(envelope(ADD, { source: { kind: "publication", url: "javascript:alert(1)" } }), JUDGING)
    expect(written.ok && written.value.submission.provenance.source).toEqual({ kind: "publication" })
    expect(readEnvelope(envelope(ADD, { source: { kind: "rumour" } }), JUDGING).ok).toBe(false)
  })

  test("takes an observation from the last year, not the future", () => {
    expect(readEnvelope(envelope(ADD, { observedOn: "2026-10-05" }), JUDGING).ok).toBe(true)
    for (const observedOn of ["2026-10-07", "2025-09-01", "2026-02-30x"]) expect(readEnvelope(envelope(ADD, { observedOn }), JUDGING).ok).toBe(false)
  })

  test("takes a day ahead, as far as a survey of things made known before they hold says, and no further", () => {
    const ahead = { ...JUDGING, schema: { ...aedSchema, observedAhead: 30 } }
    expect(readEnvelope(envelope(ADD, { observedOn: "2026-11-04" }), ahead).ok).toBe(true)
    expect(readEnvelope(envelope(ADD, { observedOn: "2026-11-20" }), ahead).ok).toBe(false)
  })

  test("takes the day that is already tomorrow where the person stands, east of the server's UTC day", () => {
    expect(readEnvelope(envelope(ADD, { observedOn: "2026-10-06" }), JUDGING).ok).toBe(true)
  })

  test("refuses a contributor that is not a UUID", () => {
    expect(readEnvelope(envelope(ADD, { contributor: "alice" }), JUDGING).ok).toBe(false)
  })

  test("takes a nickname where one is written, and none otherwise", () => {
    const nicknameIn = (nickname: unknown): unknown => ((read) => (read.ok ? read.value.submission.provenance : read.error))(readEnvelope(envelope(ADD, { nickname }), JUDGING))
    expect(nicknameIn(" バク勝ち必勝マン ")).toMatchObject({ nickname: "バク勝ち必勝マン" })
    for (const none of [undefined, "", "  ", 7]) expect(nicknameIn(none)).not.toHaveProperty("nickname")
    expect(nicknameIn("名".repeat(12))).toMatchObject({ nickname: "名".repeat(12) })
    expect(nicknameIn("名".repeat(13))).toEqual([{ field: "nickname", reason: "too-long" }])
    expect(nicknameIn("名\n前")).toEqual([{ field: "nickname", reason: "invalid" }])
  })

  test("reports every problem of a sloppy report at once", () => {
    const read = readEnvelope({ submission: { observation: { kind: "add", attributes: {} }, provenance: {} } }, JUDGING)
    expect(read.ok ? [] : read.error.map((problem) => problem.field)).toEqual(["name", "access", "position", "source", "observedOn", "contributor", "consent"])
  })
})

describe("what a report names", () => {
  const about = (subject: unknown, provenance: Record<string, unknown> = {}) => readEnvelope(envelope({ kind: "gone", subject }, provenance), JUDGING)

  test("is on one line, with nothing unprintable in it", () => {
    expect(about({ id: "node/1", name: "旧庁舎" }).ok).toBe(true)
    expect(about({ id: "node/1", name: "旧庁舎\n@someone" }).ok).toBe(false)
    expect(about({ id: "node/1\u0000", name: "旧庁舎" }).ok).toBe(false)
    expect(about({ id: "node/1", name: "旧庁舎\u2028跡" }).ok).toBe(false)
  })
})

describe("a report that a listed thing is gone", () => {
  const gone = (goneOn: unknown, observedOn = "2026-10-01") => readEnvelope(envelope({ kind: "gone", subject: { id: "node/1", name: "旧庁舎" }, goneOn }, { observedOn }), JUDGING)
  const taken = (read: ReturnType<typeof gone>): unknown => (read.ok ? read.value.submission.observation : read.error)

  test("may say since which day, however long ago, up to the day it was seen gone", () => {
    expect(taken(gone("2026-09-30"))).toEqual({ kind: "gone", subject: { id: "node/1", name: "旧庁舎" }, goneOn: "2026-09-30" })
    expect(taken(gone("2026-10-01"))).toMatchObject({ goneOn: "2026-10-01" })
    expect(taken(gone("2019-03-31"))).toMatchObject({ goneOn: "2019-03-31" })
  })

  test("says nothing of the day where none is given", () => {
    for (const none of [undefined, "", "  "]) expect(taken(gone(none))).toEqual({ kind: "gone", subject: { id: "node/1", name: "旧庁舎" } })
  })

  test("is refused where the day is none, or after the day it was seen gone", () => {
    for (const wrong of ["2026-10-02", "2026-02-30", "2026/09/30", "昨日"]) expect(taken(gone(wrong))).toEqual([{ field: "goneOn", reason: "invalid" }])
    expect(problemText({ field: "goneOn", reason: "invalid" }, aedSchema, japanese)).toBe("なくなった日は確認した日までの日付にしてください")
  })
})

describe("subjectUnknown", () => {
  const listed = [{ id: "node/1", name: "旧庁舎", position: undefined, attributes: { name: "旧庁舎" } }]
  const gone = (id: string, name: string) => ({ kind: "gone" as const, subject: { id, name } })

  test("holds nothing against a report about a listed thing under its listed name", () => {
    expect(subjectUnknown(gone("node/1", "旧庁舎"), listed)).toEqual([])
  })

  test("refuses a thing the list does not have, and a listed thing under another name", () => {
    expect(subjectUnknown(gone("node/9", "旧庁舎"), listed)).toEqual([{ field: "subject", reason: "not-listed" }])
    expect(subjectUnknown(gone("node/1", "新庁舎"), listed)).toEqual([{ field: "subject", reason: "not-listed" }])
  })

  test("holds nothing against a report when the list could not be read", () => {
    expect(subjectUnknown(gone("node/9", "どこか"), [])).toEqual([])
  })
})

describe("problemText", () => {
  test("names the field by its label and the reason in the schema's words before the kit's", () => {
    const schema = { ...aedSchema, reasons: { "no-station": "に駅名を入れてください" } }
    expect(problemText({ field: "name", reason: "no-station" }, schema, japanese)).toBe("設置場所に駅名を入れてください")
    expect(problemText({ field: "consent", reason: "required" }, schema, japanese)).toBe("2つの同意にチェックを入れてください")
    expect(problemText({ field: "access", reason: "required" }, schema, japanese)).toBe("利用できる時間を入力してください")
  })
})

describe("subjectsOfJsonl", () => {
  test("reads things with and without a position, passing over lines that are not things", () => {
    const text = ['{"id":"a","name":"梅田駅","lat":34.7,"lon":135.5,"access":"24時間"}', "not json", '{"id":"b","name":"新大阪駅"}', '{"id":"c"}', '{"id":"a","name":"重複"}'].join("\n")
    const subjects = subjectsOfJsonl(text, aedSchema)
    expect(subjects.map((subject) => [subject.id, subject.name, subject.position === undefined])).toEqual([
      ["a", "梅田駅", false],
      ["b", "新大阪駅", true],
    ])
    expect(subjects[0]?.attributes).toEqual({ name: "梅田駅", access: "24時間" })
  })
})

describe("withApproximate", () => {
  const listed = subjectsOfJsonl(['{"id":"a","name":"梅田駅","lat":34.7,"lon":135.5}', '{"id":"b","name":"新大阪駅","floor":1}', '{"id":"c","name":"難波駅","floor":1}', '{"id":"d","name":"天王寺駅"}'].join("\n"), aedSchema)
  const text = ['{"id":"a","lat":34.6,"lon":135.4,"floor":1}', '{"id":"b","lat":34.73,"lon":135.49,"floor":1}', '{"id":"c","lat":34.66,"lon":135.5,"floor":2}', '{"id":"d","lat":134.6,"lon":135.5}', "not json"].join("\n")
  const read = withApproximate(listed, text, (subject, line) => subject.attributes["floor"] === line["floor"])

  test("says about where a thing with no position is, and of no other", () => {
    expect(read.map((subject) => subject.approximate)).toEqual([undefined, { latitude: 34.73, longitude: 135.49 }, undefined, undefined])
  })

  test("is never a position", () => {
    expect(read.map((subject) => subject.position)).toEqual(listed.map((subject) => subject.position))
  })
})

describe("alikeOf", () => {
  const schema = { ...aedSchema, alike: { withinMetres: 100, samePlace: (added: Attributes, listed: Attributes) => added["floor"] !== undefined && added["floor"] === listed["floor"] } }
  const at = (id: string, latitude: number | undefined, attributes: Attributes = {}): ListedSubject => ({ id, name: id, position: latitude === undefined ? undefined : { latitude, longitude: 135.5 }, attributes })
  const add = { kind: "add" as const, attributes: { name: "梅田駅", floor: -1 }, position: { latitude: 34.7, longitude: 135.5, method: "gps" as const, basemap: undefined } }
  const ids = (listed: readonly ListedSubject[], observation: Parameters<typeof alikeOf>[0] = add, judged: SurveySchema = schema) => alikeOf(observation, judged, listed).map((subject) => subject.id)

  test("finds what stands within the distance, the nearest first, and what the schema says is in the same place, with a position or without", () => {
    expect(ids([at("same place", undefined, { floor: -1 }), at("80 m", 34.70072), at("6 m", 34.70005), at("120 m", 34.70108), at("elsewhere", undefined, { floor: 2 })])).toEqual(["6 m", "80 m", "same place"])
  })

  test("finds nothing for a report of a listed thing, nor in a survey that does not say", () => {
    expect(ids([at("a", 34.7)], { kind: "locate", subject: { id: "a", name: "a" }, position: add.position })).toEqual([])
    expect(ids([at("a", 34.7)], add, aedSchema)).toEqual([])
  })
})

describe("nameTaken", () => {
  const listed: readonly ListedSubject[] = [
    { id: "a", name: "梅田駅 中央改札", position: undefined, attributes: {} },
    { id: "b", name: "難波駅 北改札", position: undefined, attributes: { formerName: "難波駅 改札" } },
  ]
  const position = { latitude: 34.7, longitude: 135.5, method: "gps" as const, basemap: undefined }
  const add = (name: string) => ({ kind: "add" as const, attributes: { name }, position })
  const amend = (id: string, attributes: Record<string, string>) => ({ kind: "amend" as const, subject: { id, name: "x" }, attributes })
  const taken = [{ field: "name", reason: "listed" }]

  test("refuses a new thing under a name a listed thing goes by, by its name or another field that names it", () => {
    expect(nameTaken(add("梅田駅中央改札"), namedOnceSchema, listed)).toEqual(taken)
    expect(nameTaken(add("難波駅 改札"), namedOnceSchema, listed)).toEqual(taken)
    expect(nameTaken(add("梅田駅 東改札"), namedOnceSchema, listed)).toEqual([])
  })

  test("refuses a correction to another listed thing's name, never to its own", () => {
    expect(nameTaken(amend("b", { name: "梅田駅 中央改札" }), namedOnceSchema, listed)).toEqual(taken)
    expect(nameTaken(amend("a", { name: "梅田駅中央改札" }), namedOnceSchema, listed)).toEqual([])
    expect(nameTaken(amend("b", { reading: "なんば" }), namedOnceSchema, listed)).toEqual([])
    expect(nameTaken({ ...amend("b", { name: "梅田駅 中央改札" }), kind: "correct", position: undefined }, namedOnceSchema, listed)).toEqual(taken)
    expect(nameTaken({ ...amend("a", { name: "梅田駅中央改札" }), kind: "correct", position: undefined }, namedOnceSchema, listed)).toEqual([])
  })

  test("holds nothing against a report about where a thing is or that it is gone, nor in a survey whose names may repeat", () => {
    expect(nameTaken({ kind: "locate", subject: { id: "a", name: "梅田駅 中央改札" }, position }, namedOnceSchema, listed)).toEqual([])
    expect(nameTaken({ kind: "gone", subject: { id: "a", name: "梅田駅 中央改札" } }, namedOnceSchema, listed)).toEqual([])
    expect(nameTaken(add("梅田駅 中央改札"), aedSchema, listed)).toEqual([])
  })
})
