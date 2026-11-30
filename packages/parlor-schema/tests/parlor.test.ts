import { describe, expect, test } from "bun:test"
import { columnAsked, columnLabel, columnPlaceholder, columnUnit, readAttributes, tuckAdd, type Column, type Tuck } from "open-location-survey-kit"

import type { Submission, SurveyRecord } from "open-location-survey-kit"

import { divideReport, observationLines } from "../src/broker"
import { brokerOrder, parlorSchema } from "../src/parlor"
import { parlorWords } from "../src/words"

const PARLOR = { name: "マルハン上小田井駅前店", reading: "マルハンカミオタイエキマエテン", prefecture: "愛知県", address: "愛知県名古屋市西区貴生町68番地", keywords: ["上小田井マルハン"] }

const reasons = (sent: Record<string, unknown>, kind: "add" | "amend" = "add"): readonly string[] => {
  const read = readAttributes(parlorSchema, sent, kind)
  return read.ok ? [] : read.error.map((problem) => `${problem.field}:${problem.reason}`)
}

/** A prize at each corner, and a corner of each prize: what a report of corners alone, or of prizes alone, lacks. */
const prizeEach = (tiers: readonly { readonly corner: string }[]) => tiers.map(({ corner }) => ({ name: "大", corner, tokens: 1400, yen: 5000 }))
const cornerEach = (prizes: readonly { readonly corner: string }[]) => prizes.map(({ corner }) => ({ corner, rental: 250 }))

describe("parlorSchema", () => {
  test("takes a parlor, its reading in hiragana and its address without the prefecture", () => {
    expect(readAttributes(parlorSchema, PARLOR, "add")).toEqual({
      ok: true,
      value: { name: "マルハン上小田井駅前店", reading: "まるはんかみおたいえきまえてん", prefecture: "愛知県", address: "名古屋市西区貴生町68番地", keywords: ["上小田井マルハン"] },
    })
  })

  test("wants a chain and its branch: a place in kanji or a branch ending in 店", () => {
    expect(reasons({ ...PARLOR, name: "マルハンです" })).toEqual(["name:no-place"])
    expect(reasons({ ...PARLOR, name: "マルハンメガシティ柏", reading: "まるはんめがしてぃかしわ", keywords: [] })).toEqual([])
    expect(reasons({ ...PARLOR, name: "KYOICHI ナンバ店", reading: "きょーいちなんばてん", keywords: ["きょういち"] })).toEqual([])
  })

  test("refuses names a book cannot write, test input and vulgar words, but not パチンコ", () => {
    expect(reasons({ ...PARLOR, name: "マルハン:梅田店" })).toEqual(["name:unwritable"])
    expect(reasons({ ...PARLOR, name: "テスト梅田店" })).toEqual(["name:placeholder"])
    for (const name of ["マルハンメガシティ2000 蒲田 1", "マルハンメガシティ2000 蒲田 7"]) expect([name, reasons({ ...PARLOR, name, reading: "まるはんめがしてぃにせんかまた", keywords: [] })]).toEqual([name, []])
    expect(reasons({ ...PARLOR, name: "うんこ梅田店" })).toEqual(["name:forbidden"])
    expect(reasons({ ...PARLOR, name: "パチンコ大阪本店" })).toEqual([])
  })

  test("wants an address down to the municipality and the street number, in the prefecture chosen", () => {
    expect(reasons({ ...PARLOR, address: "西区貴生町68番地" })).toEqual(["address:no-municipality"])
    expect(reasons({ ...PARLOR, address: "名古屋市西区貴生町" })).toEqual(["address:no-number"])
    expect(reasons({ ...PARLOR, address: "兵庫県神戸市中央区三宮町1-1-1" })).toEqual(["address:other-prefecture"])
    expect(reasons({ ...PARLOR, prefecture: "東京都", address: "新宿区歌舞伎町1-2-3" })).toEqual([])
  })

  test("a prefecture is one of the list's", () => {
    expect(reasons({ ...PARLOR, prefecture: "大阪" })).toEqual(["prefecture:not-a-choice"])
  })

  test("a correction may fix the name, reading, search words or address, never the prefecture", () => {
    expect(readAttributes(parlorSchema, { reading: "ミリオンツノミネテン", prefecture: "東京都" }, "amend")).toEqual({ ok: true, value: { reading: "みりおんつのみねてん" } })
    expect(reasons({ reading: "あいうえお" }, "amend")).toEqual(["reading:placeholder"])
  })

  test("a correction of the address alone wants it down to the street number, and keeps it as typed", () => {
    expect(readAttributes(parlorSchema, { address: "愛知県名古屋市西区貴生町68番地" }, "amend")).toEqual({ ok: true, value: { address: "愛知県名古屋市西区貴生町68番地" } })
    expect(readAttributes(parlorSchema, { address: "新宿区歌舞伎町1-2-3" }, "amend")).toEqual({ ok: true, value: { address: "新宿区歌舞伎町1-2-3" } })
    expect(reasons({ address: "上小田井貴生町68番地" }, "amend")).toEqual(["address:no-municipality"])
    expect(reasons({ address: "名古屋市西区貴生町" }, "amend")).toEqual(["address:no-number"])
  })

  test("takes two names as one whatever their widths, case, spaces and marks, as app.p-lens.jp does", () => {
    const same = parlorSchema.sameName ?? (() => false)
    for (const other of ["キコーナ松戸店", "ｷｺｰﾅ 松戸店", "きこーな・松戸店"]) expect([other, same("キコーナ 松戸店", other)]).toEqual([other, true])
    expect(same("P ARK", "Park")).toBe(true)
    expect(same("キコーナ 松戸店", "キコーナ 八柱店")).toBe(false)
    expect(parlorSchema.alsoNamedBy).toEqual(["officialName"])
  })

  test("takes a parlor's corners, each chosen from the corners there are with what it rents and as much more as is known, on a new parlor or as a correction", () => {
    const tiers = [{ corner: "4円パチンコ", rental: 250, replayPaidOut: 125, replayDeducted: 133, replayCap: 25000 }, { corner: "1円パチンコ", rental: 1000 }, { corner: "20円スロット", rental: 50, replayCap: 5000 }]
    const prizes = prizeEach(tiers)
    expect(readAttributes(parlorSchema, { ...PARLOR, tiers, prizes }, "add")).toMatchObject({ ok: true, value: { tiers, prizes } })
    expect(readAttributes(parlorSchema, { tiers, prizes }, "amend")).toEqual({ ok: true, value: { tiers, prizes } })
  })

  test("takes a corner that lets a member replay as much as they like as 上限なし in place of a count, and no other words", () => {
    const tiers = [{ corner: "4円パチンコ", rental: 250, replayCap: "上限なし" }]
    expect(readAttributes(parlorSchema, { tiers, prizes: prizeEach(tiers) }, "amend")).toEqual({ ok: true, value: { tiers, prizes: prizeEach(tiers) } })
    expect(reasons({ tiers: [{ corner: "4円パチンコ", replayCap: "無制限" }] }, "amend")).toEqual(["tiers:invalid-row"])
    expect(reasons({ tiers: [{ corner: "4円パチンコ", rental: "上限なし" }] }, "amend")).toEqual(["tiers:invalid-row"])
  })

  test("refuses corners that do not read as corners: none chosen, one there is not, a count not whole, half a replay, one corner twice", () => {
    expect(reasons({ tiers: [{ rental: 250 }] }, "amend")).toEqual(["tiers:incomplete-row"])
    expect(reasons({ tiers: [{ corner: "40円スロット" }] }, "amend")).toEqual(["tiers:invalid-row"])
    expect(reasons({ tiers: [{ corner: "4円パチンコ", rental: 250.5 }] }, "amend")).toEqual(["tiers:not-whole"])
    expect(reasons({ tiers: [{ corner: "20円スロット", replayCap: 2500.5 }] }, "amend")).toEqual(["tiers:not-whole"])
    expect(reasons({ tiers: [{ corner: "4円パチンコ", replayPaidOut: 125 }] }, "amend")).toEqual(["tiers:replay-half"])
    expect(reasons({ tiers: [{ corner: "4円パチンコ", rental: 280 }, { corner: "4円パチンコ", rental: 250 }] }, "amend")).toEqual(["tiers:repeated-tier"])
  })

  test("refuses a corner that does not say what it rents, on a new parlor or as a correction", () => {
    expect(reasons({ tiers: [{ corner: "4円パチンコ" }] }, "amend")).toEqual(["tiers:tier-without-rental"])
    expect(reasons({ ...PARLOR, tiers: [{ corner: "4円パチンコ", rental: 250 }, { corner: "1円パチンコ", replayCap: 500 }] })).toEqual(["tiers:tier-without-rental"])
    expect(parlorSchema.reasons?.["tier-without-rental"]).toBeDefined()
  })

  test("refuses a replay that deducts less than it pays out, and takes one that deducts as much", () => {
    const replay = (replayPaidOut: number, replayDeducted: number) => reasons({ tiers: [{ corner: "20円スロット", rental: 46, replayPaidOut, replayDeducted }], prizes: prizeEach([{ corner: "20円スロット" }]) }, "amend")
    expect([replay(50, 10), replay(50, 50), replay(46, 50)]).toEqual([["tiers:replay-gain"], [], []])
    expect(parlorSchema.reasons?.["replay-gain"]).toBeDefined()
  })

  test("asks whether a new parlor is one listed at the same address, however each writes it", () => {
    const at = (left: string, right: string, prefecture = "愛知県") => parlorSchema.alike?.samePlace?.({ prefecture: "愛知県", address: left }, { prefecture, address: right })
    for (const [left, right] of [
      ["名古屋市港区遠若町２丁目６０番8", "名古屋市港区遠若町2-60-8"],
      ["酒田市幸町二丁目１１番１号", "酒田市幸町2-11-1"],
      ["堺市西区浜寺石津町東１丁６番３６号", "堺市西区浜寺石津町東1-6-36"],
      ["青梅市藤橋３丁目２番地の１０朝日ビル１階", "青梅市藤橋3-2-10"],
      ["国分寺市東恋ケ窪5丁目6-3 恋ヶ窪SC 1階", "国分寺市東恋ヶ窪5ー6ー3"],
      ["福島市大字太平寺字坿屋敷35番地", "福島市太平寺坿屋敷35"],
      ["刈谷市幸町二十一丁目3番", "刈谷市幸町21-3"],
    ] as const)
      expect([left, at(left, right)]).toEqual([left, true])
    expect(at("名古屋市港区遠若町2-60-8", "名古屋市港区遠若町2-60-81")).toBe(false)
    expect(at("名古屋市港区遠若町2-60-8", "名古屋市港区遠若町2-60-8", "岐阜県")).toBe(false)
    expect(at("名古屋市中村区三番町5-1", "名古屋市中村区三番町5-2")).toBe(false)
    expect([parlorSchema.alike?.withinMetres, parlorSchema.alsoCalledIn]).toEqual([100, "keywords"])
  })

  test("sets the corners most parlors have apart from those some have, and those from the rarest", () => {
    const corner = (parlorSchema.fields.find((field) => field.key === "prizes")?.kind as { columns: readonly Column[] }).columns.find((column) => column.key === "corner")
    const kind = corner?.kind.type === "choice" ? corner.kind : undefined
    expect(kind?.breaks?.map((at) => kind.options[at])).toEqual(["2円パチンコ", "0.25円パチンコ"])
  })
  test("shows what ¥1,000 usually rents in a corner's empty count and writes nothing in, and calls the count and its unit by the corner's game", () => {
    const [corner, rental] = (parlorSchema.fields.find((field) => field.key === "tiers")?.kind as { readonly columns: readonly Column[] }).columns
    const shown = (label: string): string | undefined => (rental === undefined ? undefined : columnPlaceholder(rental, { corner: label }))
    expect(["4円パチンコ", "1円パチンコ", "20円スロット", "5円スロット", "8円スロット", "6円スロット", "0.5円スロット", "0.2円パチンコ", ""].map(shown)).toEqual(["250", "1000", "46", "184", "115", "153", "1840", "5000", undefined])
    expect(corner?.fills).toBeUndefined()
    expect(rental === undefined ? [] : [columnLabel(rental, {}), columnLabel(rental, { corner: "4円パチンコ" }), columnLabel(rental, { corner: "20円スロット" })]).toEqual(["貸し数", "貸玉数", "貸メダル数"])
    expect(rental?.labelNote).toBe("(千円あたり)")
    expect(["", "4円パチンコ", "20円スロット"].map((label) => (rental === undefined ? undefined : columnUnit(rental, { corner: label })))).toEqual([undefined, "玉", "枚"])
  })

  test("counts what a corner rents, replays and takes in balls or medals by its game", () => {
    const columns = (parlorSchema.fields.find((field) => field.key === "tiers")?.kind as { readonly columns: readonly Column[] }).columns
    const counted = (corner: string) => columns.flatMap((column) => (columnUnit(column, { corner }) === undefined ? [] : [`${column.key}:${String(columnUnit(column, { corner }))}`]))
    expect(counted("4円パチンコ")).toEqual(["rental:玉", "replayPaidOut:玉", "replayDeducted:玉", "replayCap:玉"])
    expect(counted("20円スロット")).toEqual(["rental:枚", "replayPaidOut:枚", "replayDeducted:枚", "replayCap:枚"])
    expect(counted("")).toEqual([])
  })

  test("shows in a replay's two empty counts what one with a fee usually pays out and deducts at its corner, in whole tokens, and nothing before a corner is chosen", () => {
    const columns = (parlorSchema.fields.find((field) => field.key === "tiers")?.kind as { readonly columns: readonly Column[] }).columns
    const shown = (corner: string) => columns.filter((column) => column.key === "replayPaidOut" || column.key === "replayDeducted").map((column) => columnPlaceholder(column, { corner }))
    expect(["4円パチンコ", "2円パチンコ", "1円パチンコ", "0.5円パチンコ", "0.25円パチンコ", "0.2円パチンコ"].map(shown)).toEqual([["125", "133"], ["250", "266"], ["500", "532"], ["1000", "1064"], ["2000", "2128"], ["2500", "2660"]])
    expect(["20円スロット", "10円スロット", "8円スロット", "6円スロット", "5円スロット", "2円スロット", "1円スロット", "0.5円スロット"].map(shown)).toEqual([["23", "25"], ["46", "50"], ["58", "63"], ["77", "83"], ["92", "100"], ["230", "250"], ["460", "500"], ["920", "1000"]])
    expect(shown("")).toEqual([undefined, undefined])
  })

  test("shows 2000 balls or 500 medals in the empty count of the most replayed in a day, at any corner of the game", () => {
    const columns = (parlorSchema.fields.find((field) => field.key === "tiers")?.kind as { readonly columns: readonly Column[] }).columns
    const shown = (corner: string) => columns.filter((column) => column.key === "replayCap").map((column) => columnPlaceholder(column, { corner }))
    expect(["4円パチンコ", "1円パチンコ", "20円スロット", "5円スロット", ""].map(shown)).toEqual([["2000"], ["2000"], ["500"], ["500"], [undefined]])
  })

  test("refuses what was asked for and left blank — a replay's fee, its cap, sharing, a prize's sum, the broker's name — and takes it put away", () => {
    const tier = { corner: "4円パチンコ", rental: 250 }
    const prize = { name: "大", corner: "4円パチンコ", tokens: 1400 }
    expect([{ replayPaidOut: "", replayDeducted: "" }, { replayPaidOut: 125, replayDeducted: "" }, { replayCap: "" }, { share: "" }].map((blank) => reasons({ tiers: [{ ...tier, ...blank }] }, "amend"))).toEqual([["tiers:unanswered"], ["tiers:unanswered"], ["tiers:unanswered"], ["tiers:unanswered"]])
    expect(reasons({ prizes: [{ ...prize, yen: "" }] }, "amend")).toEqual(["prizes:unanswered"])
    expect(reasons({ broker: "" }, "amend")).toEqual(["broker:unanswered"])
    expect(reasons({ ...PARLOR, broker: "" })).toEqual(["broker:unanswered"])
    expect(reasons({ tiers: [tier], prizes: [prize] }, "amend")).toEqual([])
  })

  test("puts the most a corner replays in a day away apart from the replay's fee, and calls it by the corner's game", () => {
    const kind = parlorSchema.fields.find((field) => field.key === "tiers")?.kind as { readonly columns: readonly Column[]; readonly tucks: Readonly<Record<string, unknown>> }
    const cap = kind.columns.find((column) => column.key === "replayCap")
    expect([cap?.tucked, Object.keys(kind.tucks)]).toEqual(["cap", ["replay", "cap", "share"]])
    expect(cap === undefined ? [] : [columnLabel(cap, {}), columnLabel(cap, { corner: "4円パチンコ" }), columnLabel(cap, { corner: "20円スロット" })]).toEqual(["再プレイ上限", "再プレイ上限玉数", "再プレイ上限メダル数"])
  })

  test("takes whether a corner lets a member share their balls or medals with a companion as できる or できない, put away until asked for, and no other words", () => {
    const tiers = [{ corner: "4円パチンコ", rental: 250, share: "できる" }, { corner: "20円スロット", rental: 46, share: "できない" }]
    expect(readAttributes(parlorSchema, { tiers, prizes: prizeEach(tiers) }, "amend")).toEqual({ ok: true, value: { tiers, prizes: prizeEach(tiers) } })
    expect(reasons({ tiers: [{ corner: "4円パチンコ", share: "島のみ" }] }, "amend")).toEqual(["tiers:invalid-row"])
    const kind = parlorSchema.fields.find((field) => field.key === "tiers")?.kind as { readonly columns: readonly Column[] }
    const share = kind.columns.find((column) => column.key === "share")
    expect([share?.tucked, share?.initial]).toEqual(["share", "できない"])
  })

  test("chooses a prize from 大, 中, 小 and 極小, shown with what a broker usually pays for each, starting at 大, and asks for the sum only where it is another, with 2% less as the example but for 極小", () => {
    const kind = parlorSchema.fields.find((field) => field.key === "prizes")?.kind as { readonly columns: readonly Column[]; readonly tucks: Readonly<Record<string, Tuck>> }
    const [corner, name, tokens, yen] = kind.columns
    const tuck = kind.tucks[yen?.tucked ?? ""]
    expect(["大", "小", ""].map((prize) => (tuck === undefined ? undefined : tuckAdd(tuck, { name: prize })))).toEqual(["景品1枚が5000円でない場合の手入力", "景品1枚が500円でない場合の手入力", "交換所で受け取った額の手入力"])
    expect(name?.kind).toEqual({ type: "choice", options: ["大", "中", "小", "極小"], notes: { 大: "（5000円相当）", 中: "（1000円相当）", 小: "（500円相当）", 極小: "（100円相当）" } })
    expect([corner, name, tokens, yen].map((column) => [column?.key, column?.ownLine])).toEqual([["corner", undefined], ["name", undefined], ["tokens", undefined], ["yen", "whole"]])
    expect([name?.initial, name?.fills, yen?.initial]).toEqual(["大", undefined, undefined])
    expect(["大", "中", "極小", ""].map((prize) => (yen === undefined ? undefined : columnAsked(yen, { name: prize })))).toEqual(["景品1枚が5000円でない場合の手入力", "景品1枚が1000円でない場合の手入力", "景品1枚が100円でない場合の手入力", "交換所で受け取った額"])
    expect(yen === undefined ? [] : [columnLabel(yen, { name: "大" }), ...["大", "中", "小", "極小", ""].map((prize) => columnPlaceholder(yen, { name: prize }))]).toEqual(["交換所で受け取った額", "4900", "980", "490", undefined, undefined])
    expect(["", "4円パチンコ", "20円スロット"].map((label) => (tokens === undefined ? [] : [columnAsked(tokens, { corner: label }), columnUnit(tokens, { corner: label })]))).toEqual([["必要な数", undefined], ["必要な数", "玉"], ["必要な数", "枚"]])
    expect(reasons({ prizes: [{ name: "大景品", corner: "4円パチンコ", yen: 5000 }] }, "amend")).toEqual(["prizes:invalid-row"])
  })

  test("shows in a prize's empty count what its sum, typed or usual, comes to at par at its corner, and nothing until there are both", () => {
    const tokens = (parlorSchema.fields.find((field) => field.key === "prizes")?.kind as { readonly columns: readonly Column[] }).columns.find((column) => column.key === "tokens")
    const shown = (row: Readonly<Record<string, string>>): string | undefined => (tokens === undefined ? undefined : columnPlaceholder(tokens, row))
    expect([shown({ corner: "4円パチンコ", yen: "5000" }), shown({ corner: "20円スロット", yen: "1000" }), shown({ corner: "6円スロット", yen: "500" }), shown({ corner: "4円パチンコ" }), shown({ yen: "5000" }), shown({ corner: "4円パチンコ", name: "大" }), shown({ corner: "4円パチンコ", name: "大", yen: "4800" })]).toEqual(["1250", "50", "83", undefined, undefined, "1250", "1200"])
  })

  test("takes a parlor's special prizes a prize of a corner a row: what the parlor takes for each, always, and what the broker paid, the usual sum where none is typed", () => {
    const prizes = [
      { name: "大", corner: "4円パチンコ", tokens: 1400, yen: 4900 },
      { name: "小", corner: "1円パチンコ", tokens: 560, yen: 500 },
      { name: "小", corner: "20円スロット", tokens: 25, yen: 500 },
    ]
    expect(readAttributes(parlorSchema, { tiers: cornerEach(prizes), prizes }, "amend")).toEqual({ ok: true, value: { tiers: cornerEach(prizes), prizes } })
    expect(reasons({ prizes: [{ name: "大", corner: "4円パチンコ" }] }, "amend")).toEqual(["prizes:prize-without-count"])
    expect(reasons({ prizes: [{ name: "小", corner: "20円スロット", yen: 500 }] }, "amend")).toEqual(["prizes:prize-without-count"])
    expect(reasons({ ...PARLOR, prizes: [{ name: "小", corner: "20円スロット", yen: 500 }] })).toEqual(["prizes:prize-without-count"])
    expect(parlorSchema.reasons?.["prize-without-count"]).toBeDefined()
    const unsaid = [{ name: "中", corner: "4円パチンコ", tokens: 280 }, { name: "大", corner: "1円パチンコ", tokens: 1400, yen: 4800 }]
    const settled = [{ name: "中", corner: "4円パチンコ", tokens: 280, yen: 1000 }, { name: "大", corner: "1円パチンコ", tokens: 1400, yen: 4800 }]
    expect(readAttributes(parlorSchema, { tiers: cornerEach(unsaid), prizes: unsaid }, "amend")).toEqual({ ok: true, value: { tiers: cornerEach(unsaid), prizes: settled } })
    expect(reasons({ ...PARLOR, tiers: cornerEach(unsaid), prizes: unsaid })).toEqual([])
    expect(reasons({ prizes: [{ name: "大", corner: "4円パチンコ", tokens: 1400.5 }] }, "amend")).toEqual(["prizes:not-whole"])
    expect(reasons({ prizes: [{ name: "大", corner: "4円パチンコ", tokens: 1400, yen: 4800 }, { name: "大", corner: "4円パチンコ", tokens: 1400, yen: 5000 }] }, "amend")).toEqual(["prizes:repeated-prize"])
  })

  test("asks in 住所や座標の間違い報告 for the name, its reading, the address and the search words only behind one button, 店名や住所の変更報告", () => {
    expect(parlorSchema.fields.filter((field) => field.askedInCorrection === "identity").map((field) => field.key)).toEqual(["name", "reading", "address", "keywords"])
    expect(parlorSchema.asks).toEqual({ identity: { ask: "店名や住所の変更報告", away: "店名や住所の変更をやめる" } })
  })

  test("refuses a corner without its prize, a prize without its corner, and a second prize of one corner", () => {
    const tiers = [{ corner: "4円パチンコ", rental: 250 }]
    const prize = { name: "大", corner: "4円パチンコ", tokens: 1400 }
    expect(reasons({ tiers }, "amend")).toEqual(["prizes:not-joined"])
    expect(reasons({ prizes: [prize] }, "amend")).toEqual(["tiers:not-joined"])
    expect(reasons({ ...PARLOR, tiers })).toEqual(["prizes:not-joined"])
    expect(reasons({ tiers, prizes: [{ ...prize, corner: "1円パチンコ" }] }, "amend")).toEqual(["prizes:not-joined", "tiers:not-joined"])
    expect(reasons({ tiers, prizes: [prize, { ...prize, name: "小", tokens: 140 }] }, "amend")).toEqual(["prizes:repeated-prize"])
    expect(reasons({ tiers, prizes: [prize] }, "amend")).toEqual([])
  })

  test("heads the corners 料金 and the prizes 交換率, and the two together 料金と交換率", () => {
    const labelled = (key: string) => parlorSchema.fields.find((field) => field.key === key)?.label
    expect([labelled("tiers"), labelled("prizes")]).toEqual(["料金", "交換率"])
    expect(parlorSchema.fields.find((field) => field.key === "prizes")?.joins).toMatchObject({ field: "tiers", by: "corner", label: "料金と交換率" })
  })

  test("takes a report of a day up to half a year ahead: a change posted before it comes", () => {
    expect(parlorSchema.observedAhead).toBe(183)
  })
})

const SEEN: Submission["provenance"] = { source: { kind: "on-site" }, observedOn: "2026-10-11", contributor: "0192f0a0-1234-7abc-8def-0123456789ab" }

const SUBJECT = { id: "osm:way/1", name: "マルハン上小田井駅前店" }

const PRIZES = [
  { name: "小", corner: "4円パチンコ", tokens: 280, yen: 1000 },
  { name: "大", corner: "4円パチンコ", tokens: 1400, yen: 5000 },
  { name: "小", corner: "20円スロット", tokens: 25, yen: 500 },
]

const amending = (attributes: Record<string, unknown>): Submission => ({ observation: { kind: "amend", subject: SUBJECT, attributes: attributes as never }, provenance: SEEN })

describe("a parlor's report divided between the parlor and the broker", () => {
  test("keeps with the parlor what it takes for each prize and no yen, and gives the broker the rows with their sums, with its name", () => {
    const { here, there } = divideReport(amending({ reading: "まるはんかみおたいえきまえてん", prizes: PRIZES, broker: "大阪景品センター" }))
    expect(here?.observation).toEqual({
      kind: "amend",
      subject: SUBJECT,
      attributes: { reading: "まるはんかみおたいえきまえてん", prizes: [{ name: "小", corner: "4円パチンコ", tokens: 280 }, { name: "大", corner: "4円パチンコ", tokens: 1400 }, { name: "小", corner: "20円スロット", tokens: 25 }] },
    } as never)
    expect(there?.observation).toEqual({ kind: "amend", subject: SUBJECT, attributes: { prizes: PRIZES, broker: "大阪景品センター" } } as never)
  })

  test("is the parlor's whole where it says nothing of the broker, and the broker's whole where it says nothing else", () => {
    const posted = amending({ tiers: [{ corner: "4円パチンコ", rental: 250 }] })
    expect(divideReport(posted)).toEqual({ here: posted, there: undefined })
    const named = divideReport(amending({ broker: "大阪景品センター" }))
    expect([named.here, named.there?.observation.kind === "amend" && named.there.observation.attributes]).toEqual([undefined, { broker: "大阪景品センター" }] as never)
  })

  test("gives the broker its name alone where the report names it and no prize", () => {
    const { here, there } = divideReport(amending({ reading: "まるはんかみおたいえきまえてん", broker: "大阪景品センター" }))
    expect(here?.observation).toEqual({ kind: "amend", subject: SUBJECT, attributes: { reading: "まるはんかみおたいえきまえてん" } } as never)
    expect(there?.observation).toEqual({ kind: "amend", subject: SUBJECT, attributes: { broker: "大阪景品センター" } } as never)
  })

  test("names a new parlor to the broker by its name, with where it was placed", () => {
    const position = { latitude: 34.7, longitude: 135.5, method: "gps" as const, basemap: undefined }
    const { here, there } = divideReport({ observation: { kind: "add", attributes: { name: "新規店梅田", prizes: [PRIZES[0]] } as never, position }, provenance: SEEN })
    expect(here?.observation).toEqual({ kind: "add", attributes: { name: "新規店梅田", prizes: [{ name: "小", corner: "4円パチンコ", tokens: 280 }] }, position } as never)
    expect(there?.observation).toEqual({ kind: "add", attributes: { name: "新規店梅田", prizes: [PRIZES[0]] }, position } as never)
  })
})

describe("what was seen at a broker, as lines of the observations", () => {
  const record = (submission: Submission): SurveyRecord => ({ id: "0192f0a0-0000-7000-8000-000000000001", survey: "parlor", takenAt: "2026-10-11T09:00:00.000Z", license: "CC0-1.0", ...submission })

  test("is a line a prize paid for, under the report's id and the observer's pseudonym, its corner as the lists write one, and no broker where none is named", () => {
    const there = divideReport(amending({ prizes: PRIZES })).there as Submission
    expect(observationLines(record(there)).map((line) => JSON.parse(line) as unknown)).toEqual([
      { parlor: "osm:way/1", observedOn: "2026-10-11", source: "on-site", game: "pachinko", tier: "4円", prize: "小", tokens: 280, yen: 1000, submission: "0192f0a0-0000-7000-8000-000000000001", observer: SEEN.contributor },
      { parlor: "osm:way/1", observedOn: "2026-10-11", source: "on-site", game: "pachinko", tier: "4円", prize: "大", tokens: 1400, yen: 5000, submission: "0192f0a0-0000-7000-8000-000000000001", observer: SEEN.contributor },
      { parlor: "osm:way/1", observedOn: "2026-10-11", source: "on-site", game: "pachislot", tier: "20円", prize: "小", tokens: 25, yen: 500, submission: "0192f0a0-0000-7000-8000-000000000001", observer: SEEN.contributor },
    ])
  })
  test("keeps the broker's name where the report gives one", () => {
    const there = divideReport(amending({ prizes: [PRIZES[0]], broker: "大阪景品センター" })).there as Submission
    expect(observationLines(record(there)).map((line) => (JSON.parse(line) as { broker: string }).broker)).toEqual(["大阪景品センター"])
  })

  test("is one line of the name alone where the report names the broker and says no sum", () => {
    const there = divideReport(amending({ broker: "大阪景品センター" })).there as Submission
    expect(observationLines(record(there)).map((line) => JSON.parse(line) as unknown)).toEqual([
      { parlor: "osm:way/1", observedOn: "2026-10-11", source: "on-site", broker: "大阪景品センター", submission: "0192f0a0-0000-7000-8000-000000000001", observer: SEEN.contributor },
    ])
  })

  test("is none for a parlor the list does not have yet", () => {
    const position = { latitude: 34.7, longitude: 135.5, method: "gps" as const, basemap: undefined }
    expect(observationLines(record({ observation: { kind: "add", attributes: { name: "新規店梅田", prizes: [PRIZES[0]] } as never, position }, provenance: SEEN }))).toEqual([])
  })
})

describe("a report that says what a prize takes or came to", () => {
  test("is set down however it was known and of whatever day, saying how it was known", () => {
    const there = divideReport({ ...amending({ prizes: [PRIZES[0]], broker: "大阪景品センター" }), provenance: { ...SEEN, observedOn: "2026-11-01", source: { kind: "publication" } } }).there as Submission
    const line = JSON.parse(observationLines({ id: "0192f0a0-0000-7000-8000-000000000001", survey: "parlor", takenAt: "2026-10-11T09:00:00.000Z", license: "CC0-1.0", ...there })[0] ?? "{}") as { readonly source: string; readonly observedOn: string }
    expect([line.source, line.observedOn]).toEqual(["publication", "2026-11-01"])
  })
  test("leaves out a broker's name of spaces or marks alone, neither refusing it nor keeping it", () => {
    const refined = parlorSchema.refine?.({ prizes: [PRIZES[0]], broker: "、 " } as never, "amend")
    expect(refined?.ok ? refined.value : undefined).toEqual({ prizes: [PRIZES[0]] } as never)
    expect(reasons({ broker: "、" }, "amend")).toEqual(["attributes:required"])
  })
  test("names the broker with a prize or without", () => {
    expect(reasons({ tiers: [{ corner: "4円パチンコ", rental: 250 }], prizes: [PRIZES[1]], broker: "大阪景品センター" }, "amend")).toEqual([])
    expect(reasons({ broker: "大阪景品センター" }, "amend")).toEqual([])
  })
})


describe("the order brokers' names are offered in", () => {
  test("puts a name opening with its legal form in brackets first", () => {
    expect(["関西三本珈琲(株)", "(一社)全国流通商適正化協会", "（株）東西", "あおば"].toSorted(brokerOrder)).toEqual(["(一社)全国流通商適正化協会", "（株）東西", "あおば", "関西三本珈琲(株)"])
  })
})

describe("what a parlor's reports are called", () => {
  test("a report that the list has it wrong is called by the address and the position", () => {
    expect(parlorWords.observations.correct).toBe("住所や座標の間違い報告")
  })

  test("a correction is called by the rates it tells", () => {
    expect(parlorWords.observations.amend).toBe("料金と交換率を知らせる")
  })

  test("a closing is called one", () => {
    expect(parlorWords.observations.gone).toBe("閉店を知らせる")
    expect(parlorWords.goneOn).toBe("閉店日")
  })
})

describe("a report that the list has a parlor wrong", () => {
  test("takes the name, its reading, the address and the search words, and no rate or prize", () => {
    expect(readAttributes(parlorSchema, { address: "名古屋市西区貴生町70番地", prizes: PRIZES, broker: "大阪景品センター" }, "correct")).toEqual({ ok: true, value: { address: "名古屋市西区貴生町70番地" } })
  })

  test("is the parlor's whole, nothing of it going to the brokers", () => {
    const submission: Submission = { observation: { kind: "correct", subject: SUBJECT, position: undefined, attributes: { address: "名古屋市西区貴生町70番地" } }, provenance: SEEN }
    expect(divideReport(submission)).toEqual({ here: submission, there: undefined })
  })
})
