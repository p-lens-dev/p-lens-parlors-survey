import { describe, expect, test } from "bun:test"
import { readerFrom } from "open-location-survey-kit/reading"

import { CHAIN_WORDS } from "../src/chains"

const model = new Uint8Array(await Bun.file(new URL("../model.bin", import.meta.url)).arrayBuffer())

describe("a parlor's reading model", () => {
  test("decodes, and reads every chain's words as the chain does, in any case", () => {
    const read = readerFrom(model)
    if (!read.ok) throw new Error(read.error)
    expect(CHAIN_WORDS.map(([word]) => read.value(word))).toEqual(CHAIN_WORDS.map(([, reading]) => reading))
    expect([read.value("D'STATION"), read.value("ＳＬＯＴ")]).toEqual(["でぃーすてーしょん", "すろっと"])
  })

  test("reads a name of a chain, a place and a branch, initialisms and digits as they are named", () => {
    const read = readerFrom(model)
    if (!read.ok) throw new Error(read.error)
    expect([read.value("マルハン梅田店"), read.value("パーラーABC"), read.value("123新宿店"), read.value("D'station 新宿南口店")]).toEqual(["まるはんうめだてん", "ぱーらーえーびーしー", "いちにっさんしんじゅくてん", "でぃーすてーしょんしんじゅくみなみぐちてん"])
  })
})
