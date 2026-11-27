import type { Read } from "open-location-survey-kit/reading"

/** A parlor's name and the reading its operator gives it. */
export interface Named {
  readonly name: string
  readonly reading: string
}

/** The parlors of a list file whose reading is the one their operator gives for the branch: what the model is measured against, never trained on. */
export const officialReadings = (jsonl: string): readonly Named[] =>
  jsonl
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      const parlor: unknown = JSON.parse(line)
      if (typeof parlor !== "object" || parlor === null) return []
      const { name, reading, readingSource }: Readonly<Record<string, unknown>> = Object.fromEntries(Object.entries(parlor))
      return readingSource === "official-branch" && typeof name === "string" && typeof reading === "string" ? [{ name, reading }] : []
    })

/** How many names a reader reads as their operator does, and those it misreads. */
export const accuracyOf = (read: Read, named: readonly Named[]): { readonly correct: number; readonly misses: readonly (Named & { readonly read: string })[] } => {
  const misses = named.map((each) => ({ ...each, read: read(each.name) })).filter((each) => each.read !== each.reading)
  return { correct: named.length - misses.length, misses }
}
