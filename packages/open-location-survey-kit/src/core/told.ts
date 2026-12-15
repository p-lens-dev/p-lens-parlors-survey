/**
 * What is already told of one thing, as a small table: its column heads,
 * its rows, the same rows with the day each cell was told where the survey
 * knows it, and a line under it. A survey reads it from its own files; the
 * page shows it on the thing's panel and at the top of a report that tells
 * more of it.
 */
export interface Told {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
  /** The rows again, each cell the day what it says was told: the page switches to them and back. */
  readonly days?: readonly (readonly string[])[]
  readonly note?: string
}
