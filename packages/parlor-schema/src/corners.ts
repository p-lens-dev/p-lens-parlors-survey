/**
 * A corner a parlor may have: its game at a rate, as its board says it. A
 * report chooses its corners from these and types no rate, so a corner is
 * the same corner whoever reports it.
 */
export interface Corner {
  /** What the form calls it: `4円パチンコ`, `20円スロット`. */
  readonly label: string
  /** The game as the published lists write it. */
  readonly game: "pachinko" | "pachislot"
  /** The rate as the published lists write it: `4円`, `0.5円`. */
  readonly tier: string
  /** What one ball or medal costs, in yen: 4 at `4円`. */
  readonly rate: number
  /** What ¥1,000 usually rents there, in balls or medals (`RENTED_FOR`): an example to a reporter, never sent for them. */
  readonly rental: number
  /** What a replay that takes a fee usually pays out there, and what it deducts, in balls or medals (`REPLAYED`): an example, never sent. */
  readonly replay: { readonly paidOut: number; readonly deducted: number }
}

/**
 * What a corner's rate is turned over against for what ¥1,000 usually
 * rents there: ¥1,000 at pachinko, and at pachislot the 46 medals 20円
 * rents for ¥1,000 — the rate turned over less 8% — as most parlors rent
 * medals. A rate this does not divide names its rental itself.
 */
const RENTED_FOR: Readonly<Record<Corner["game"], number>> = { pachinko: 1000, pachislot: 920 }

/**
 * What a replay that takes a fee usually pays out and deducts where ¥1,000
 * rents so many: what app.p-lens.jp begins a replay's fee from, at 4円
 * pachinko and at 20円 pachislot, half of what ¥1,000 rents paid out. The
 * other corners' are in proportion to what they rent.
 */
const REPLAYED: Readonly<Record<Corner["game"], { readonly rental: number; readonly paidOut: number; readonly deducted: number }>> = {
  pachinko: { rental: 250, paidOut: 125, deducted: 133 },
  pachislot: { rental: 46, paidOut: 23, deducted: 25 },
}

/** What a replay usually pays out and deducts at a corner that rents so many for ¥1,000. */
const replayOf = (game: Corner["game"], rental: number): Corner["replay"] => {
  const usual = REPLAYED[game]
  return { paidOut: Math.round((rental * usual.paidOut) / usual.rental), deducted: Math.round((rental * usual.deducted) / usual.rental) }
}

const cornerOf = (game: Corner["game"], rate: number, rental = RENTED_FOR[game] / rate): Corner => ({
  label: `${String(rate)}円${game === "pachinko" ? "パチンコ" : "スロット"}`,
  game,
  tier: `${String(rate)}円`,
  rate,
  rental,
  replay: replayOf(game, rental),
})

/** The corners a report may choose, by how many parlors have them: the four most have, those some have, and those few have. */
export const CORNER_GROUPS: readonly (readonly Corner[])[] = [
  [cornerOf("pachinko", 4), cornerOf("pachislot", 20), cornerOf("pachislot", 5), cornerOf("pachinko", 1)],
  [cornerOf("pachinko", 2), cornerOf("pachinko", 0.5), cornerOf("pachislot", 10), cornerOf("pachislot", 8), cornerOf("pachislot", 6, 153), cornerOf("pachislot", 2), cornerOf("pachislot", 1)],
  [cornerOf("pachinko", 0.25), cornerOf("pachinko", 0.2), cornerOf("pachislot", 0.5)],
]

/** The corners a report may choose, the commonest first. */
export const CORNERS: readonly Corner[] = CORNER_GROUPS.flat()

/** Where one group of corners ends and the next begins, by its first corner's place among them all. */
export const CORNER_BREAKS: readonly number[] = CORNER_GROUPS.slice(0, -1).map((_, at) => CORNER_GROUPS.slice(0, at + 1).flat().length)

/** The corner a row of a report chose, by what the form calls it. */
export const cornerCalled = (label: unknown): Corner | undefined => CORNERS.find((corner) => corner.label === label)

/** Words by corner, one for each game: what a count is called, or counted in, in a row of that corner. */
export const wordsByCorner = (words: Readonly<Record<Corner["game"], string>>): Readonly<Record<string, string>> => Object.fromEntries(CORNERS.map((corner) => [corner.label, words[corner.game]] as const))
