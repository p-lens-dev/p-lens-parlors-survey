import { describe, expect, test } from "bun:test"

import { toldRates } from "../src/told"

const tiers = [
  { id: "a", tiers: { pachinko: { "4円": { rental: 250 }, "1円": { rental: 1000 } }, pachislot: { "20円": { rental: 46 } } }, checked: "2026-10-11" },
  { id: "a", tiers: { pachinko: { "4円": { rental: 240 } } }, checked: "2026-11-01" },
  { id: "a", tiers: { pachinko: { "4円": { rental: 200 } } }, checked: "2027-03-01" },
  { id: "b", tiers: { pachinko: { "1円": { rental: 1000 } } }, checked: "2026-10-11" },
]
  .map((line) => JSON.stringify(line))
  .join("\n")

const observations = [
  { parlor: "a", observedOn: "2026-10-11", game: "pachinko", tier: "4円", prize: "小", tokens: 140, yen: 500 },
  { parlor: "a", observedOn: "2026-10-11", game: "pachislot", tier: "20円", prize: "小", tokens: 26, yen: 500 },
  { parlor: "c", observedOn: "2026-10-11", game: "pachislot", tier: "20円", prize: "小", tokens: 28, yen: 490 },
]
  .map((line) => JSON.stringify(line))
  .join("\n")

describe("toldRates", () => {
  const told = toldRates([tiers, observations], "2026-12-06")

  test("shows every corner told of, in the order a report chooses them, the latest in force", () => {
    expect(told.get("a")?.rows).toEqual([
      ["4円パチンコ", "240玉", "28玉"],
      ["20円スロット", "46枚", "5.2枚"],
      ["1円パチンコ", "1000玉", "—"],
    ])
  })

  test("gives the day each was told, in the same rows", () => {
    expect(told.get("a")?.days).toEqual([
      ["4円パチンコ", "2026/11/01", "2026/10/11"],
      ["20円スロット", "2026/10/11", "2026/10/11"],
      ["1円パチンコ", "2026/10/11", "—"],
    ])
  })

  test("writes a day whole, its month and day to two figures", () => {
    const early = JSON.stringify({ id: "d", tiers: { pachinko: { "4円": { rental: 250 } } }, checked: "2026-01-01" })
    expect(toldRates([early, ""], "2026-12-06").get("d")?.days).toEqual([["4円パチンコ", "2026/01/01", "—"]])
  })

  test("marks what is not told, and states an exchange to two places at most", () => {
    expect(told.get("c")?.rows).toEqual([["20円スロット", "—", "5.71枚"]])
  })

  test("shows a parlor told of only at a less common corner", () => {
    expect(told.get("b")?.rows).toEqual([["1円パチンコ", "1000玉", "—"]])
  })

  test("reads a file that could not be read as telling nothing", () => {
    expect(toldRates(["", ""], "2026-12-06").size).toBe(0)
    expect(toldRates([tiers, "not json"], "2026-12-06").get("a")?.rows[0]).toEqual(["4円パチンコ", "240玉", "—"])
  })
})
