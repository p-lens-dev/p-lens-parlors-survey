import type { Told } from "open-location-survey-kit"

import { CORNERS, type Corner } from "./corners"

type Game = Corner["game"]

const UNITS: Readonly<Record<Game, string>> = { pachinko: "玉", pachislot: "枚" }

/** The yen an exchange is stated for, as a board and app.p-lens.jp state one: the tokens ¥100 takes. */
const EXCHANGE_YEN = 100

/** The most places an exchange is stated to: 27.5玉, 5.15枚. */
const EXCHANGE_PLACES = 2

const UNKNOWN = "—"

type Json = Readonly<Record<string, unknown>>

const isJson = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value > 0

const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)

const linesOf = (text: string): readonly Json[] =>
  text.split("\n").flatMap((line) => {
    try {
      const parsed: unknown = JSON.parse(line)
      return isJson(parsed) ? [parsed] : []
    } catch {
      return []
    }
  })

const cornerKey = (parlor: string, game: Game, tier: string): string => `${parlor}\u0000${game}\u0000${tier}`

/** Lines in the order they stand in, by day and in a day by their place in the file, none of a day still to come. */
const inForce = <T>(lines: readonly T[], day: (line: T) => string, today: string): readonly T[] =>
  lines
    .map((line, at) => ({ line, at }))
    .filter(({ line }) => day(line) <= today)
    .toSorted((left, right) => day(left.line).localeCompare(day(right.line)) || left.at - right.at)
    .map(({ line }) => line)

/** A value as last told, and the day it was told. */
interface Dated<T> {
  readonly value: T
  readonly day: string
}

/** The rental each corner was last told to rent for ¥1,000, and the day it was checked, from p-lens-parlors' `tiers.jsonl`. */
const rentalsOf = (text: string, today: string): ReadonlyMap<string, Dated<number>> =>
  new Map(
    inForce(linesOf(text).filter((line) => typeof line["id"] === "string" && isDay(line["checked"]) && isJson(line["tiers"])), (line) => line["checked"] as string, today).flatMap((line) =>
      CORNERS.flatMap(({ game, tier }) => {
        const games = line["tiers"] as Json
        const corners = games[game]
        const corner = isJson(corners) ? corners[tier] : undefined
        const rental = isJson(corner) ? corner["rental"] : undefined
        return isCount(rental) ? [[cornerKey(line["id"] as string, game, tier), { value: rental, day: line["checked"] as string }] as const] : []
      }),
    ),
  )

/** The exchange each corner was last seen at, as tokens and the yen a broker paid for them, and the day it was seen, from p-lens-brokers' `observations.jsonl`. */
const exchangesOf = (text: string, today: string): ReadonlyMap<string, Dated<{ readonly tokens: number; readonly yen: number }>> =>
  new Map(
    inForce(
      linesOf(text).filter((line) => typeof line["parlor"] === "string" && isDay(line["observedOn"]) && isCount(line["tokens"]) && isCount(line["yen"])),
      (line) => line["observedOn"] as string,
      today,
    ).flatMap((line) => (CORNERS.some(({ game, tier }) => line["game"] === game && line["tier"] === tier) ? [[cornerKey(line["parlor"] as string, line["game"] as Game, line["tier"] as string), { value: { tokens: line["tokens"] as number, yen: line["yen"] as number }, day: line["observedOn"] as string }] as const] : [])),
  )

/** An exchange as the tokens ¥100 takes, to as few places as say it: 140 for ¥500 is 28, 26 for ¥500 5.2. */
const statedExchange = (exchange: { readonly tokens: number; readonly yen: number }): string => String(Number(((exchange.tokens * EXCHANGE_YEN) / exchange.yen).toFixed(EXCHANGE_PLACES)))

/** A day as the page writes it: 2026/10/11. */
const writtenDay = (day: string): string => day.replaceAll("-", "/")

/**
 * What players have already told of each parlor's corners, by the
 * parlor's id: a row for each corner either file tells of, in the order a
 * report chooses corners, with the rental last told for ¥1,000 and the
 * exchange last seen, as tokens for ¥100, and the same rows again with the
 * day each was told. The files are p-lens-parlors'
 * `tiers.jsonl` and p-lens-brokers' `observations.jsonl`, in that order; a
 * parlor neither tells of has none.
 */
export const toldRates = (texts: readonly string[], today: string): ReadonlyMap<string, Told> => {
  const rentals = rentalsOf(texts[0] ?? "", today)
  const exchanges = exchangesOf(texts[1] ?? "", today)
  const parlors = [...new Set([...rentals.keys(), ...exchanges.keys()].map((key) => key.split("\u0000")[0] ?? ""))]
  return new Map(
    parlors.map((parlor) => {
      const corners = CORNERS.flatMap((corner) => {
        const key = cornerKey(parlor, corner.game, corner.tier)
        const rental = rentals.get(key)
        const exchange = exchanges.get(key)
        return rental === undefined && exchange === undefined ? [] : [{ corner, rental, exchange }]
      })
      return [
        parlor,
        {
          columns: ["", "貸し数（千円）", "交換（100円）"],
          rows: corners.map(({ corner, rental, exchange }) => [
            corner.label,
            rental === undefined ? UNKNOWN : `${String(rental.value)}${UNITS[corner.game]}`,
            exchange === undefined ? UNKNOWN : `${statedExchange(exchange.value)}${UNITS[corner.game]}`,
          ]),
          days: corners.map(({ corner, rental, exchange }) => [corner.label, rental === undefined ? UNKNOWN : writtenDay(rental.day), exchange === undefined ? UNKNOWN : writtenDay(exchange.day)]),
        },
      ] as const
    }),
  )
}
