import { Err, Ok, type Result } from "./result"

/** One row of a `rows` field: a value for each of its columns that was given. */
export type Row = Readonly<Record<string, string | number>>

/** A value a person gives for a field. */
export type AttributeValue = string | number | boolean | readonly string[] | readonly Row[]

/** What a person says about a thing, field by field. */
export type Attributes = Readonly<Record<string, AttributeValue>>

/** What a cell of a row holds: a short text, one of a few choices, or a number. */
export type ColumnKind = Extract<FieldKind, { readonly type: "text" | "choice" | "number" }>

/** One column of a `rows` field. */
export interface Column {
  readonly key: string
  readonly label: string
  readonly kind: ColumnKind
  /** Whether a row must have it. */
  readonly required: boolean
  /** What its empty cell shows in the form: an example of what goes there. */
  readonly placeholder?: string
  /** What its empty cell shows in one row, by what the row's other cells hold: a placeholder worked out from them. A row it has nothing for shows `placeholder`. */
  readonly placeholderBy?: (row: Readonly<Record<string, string>>) => string | undefined
  /** What its cell holds in a row just added, or, where it is put away, once it is asked for: what most rows hold, there to be typed over. A row holding nothing but these is not sent. */
  readonly initial?: string
  /**
   * Other words for its label, by what another column of the row holds: a
   * count is of one thing in a row of this kind and of another in a row of
   * that. A row whose other column holds none of them keeps `label`.
   */
  readonly labelBy?: { readonly column: string; readonly labels: Readonly<Record<string, string>> }
  /** What the form shows after its label, thinner and fainter: what a count is for so much of. A record leaves it out. */
  readonly labelNote?: string
  /**
   * What the form asks for it as, by what another column of the row holds,
   * where a question says more than its label: a price asked for only where
   * it is not the usual one. A record calls it by its label. A row whose
   * other column holds none of them is asked by its label.
   */
  readonly askedBy?: { readonly column: string; readonly labels: Readonly<Record<string, string>> }
  /** The unit its value is counted in, by what another column of the row holds, shown after the value in the form and in a record. A row whose other column holds none of them shows its kind's unit, if that has one. */
  readonly unitBy?: { readonly column: string; readonly units: Readonly<Record<string, string>> }
  /** Whether its cell takes the whole of a line in the form. Left out, it shares one with another. */
  readonly ownLine?: "whole"
  /**
   * What each of its values writes into other cells of the row, by their
   * column: the usual value, there to be typed over where the thing
   * differs. A choice writes as it is chosen, into a cell left empty or
   * still holding what another option wrote; a text once the typing has
   * stood still, into a cell left empty or holding what some value of it
   * writes, and a text it has nothing for writes nothing.
   */
  readonly fills?: Readonly<Record<string, Readonly<Record<string, string>>>>
  /** The group it is put away with: columns few rows need, out of sight in the form until asked for, and each to be filled in once asked for. A key of the field's `tucks`. */
  readonly tucked?: string
}

/** What a column's empty cell shows in one row: what the row's other cells call for, or its `placeholder`. */
export const columnPlaceholder = (column: Column, row: Readonly<Record<string, string>>): string | undefined => column.placeholderBy?.(row) ?? column.placeholder

/** A column's label in one row: its other words where the row's other column calls for them. */
export const columnLabel = (column: Column, row: Readonly<Record<string, unknown>>): string => column.labelBy?.labels[String(row[column.labelBy.column] ?? "")] ?? column.label

/** What the form asks for a column as in one row: its question where the row's other column calls for one, or its label. */
export const columnAsked = (column: Column, row: Readonly<Record<string, unknown>>): string => column.askedBy?.labels[String(row[column.askedBy.column] ?? "")] ?? columnLabel(column, row)

/** The unit a kind of value is counted in, where it has one. */
export const kindUnit = (kind: FieldKind): string | undefined => (kind.type === "number" ? kind.unit : undefined)

/** The unit a column's value is counted in in one row, where it has one there: the one the row's other column calls for, or its kind's. */
export const columnUnit = (column: Column, row: Readonly<Record<string, unknown>>): string | undefined => column.unitBy?.units[String(row[column.unitBy.column] ?? "")] ?? kindUnit(column.kind)

/** A group of columns put away until asked for: what the button that brings it out says, in a row whose other column calls for other words those, and what the one that puts it away again is called. */
export interface Tuck {
  readonly add: string
  readonly addBy?: { readonly column: string; readonly labels: Readonly<Record<string, string>> }
  readonly away: string
}

/** What the button that brings a group out says in one row. */
export const tuckAdd = (tuck: Tuck, row: Readonly<Record<string, unknown>>): string => tuck.addBy?.labels[String(row[tuck.addBy.column] ?? "")] ?? tuck.add

/**
 * What kind of value a field takes. `kana` is a reading in hiragana, katakana
 * folded into it. `rows` is a table a person adds rows to, as many as the
 * thing has — the hours of each day, the price of each size — every row the
 * same columns. `photo` can be declared, but no photo is taken until the kit
 * has somewhere to keep one: a submission carrying one is refused.
 */
export type FieldKind =
  | { readonly type: "text"; readonly maxLength: number; readonly minLength?: number }
  | {
      readonly type: "kana"
      readonly maxLength: number
      readonly minLength?: number
      /** The text field it is the reading of: read from it in the form once its text has stood still, there to be typed over where the reading is otherwise. */
      readonly readsFrom?: string
    }
  | {
      readonly type: "choice"
      readonly options: readonly string[]
      /** Where the form draws a line among the options, before the option at each of these places: the ones most choose set apart from the rarer. */
      readonly breaks?: readonly number[]
      /** What the form shows after an option, in smaller type where it is the one chosen — a size's usual price — the option alone being what is sent and kept. */
      readonly notes?: Readonly<Record<string, string>>
    }
  | { readonly type: "words"; readonly maxCount: number; readonly maxLength: number }
  | {
      readonly type: "number"
      readonly min?: number
      readonly max?: number
      readonly unit?: string
      /** What a box beside the number says, ticked for a thing that has no bound — 上限なし — kept as these words in place of a number. */
      readonly unbounded?: string
    }
  | { readonly type: "flag" }
  | {
      readonly type: "rows"
      readonly columns: readonly Column[]
      readonly maxCount: number
      /** What the button that adds a row says, where the form's own words for it do not say enough. */
      readonly add?: string
      /** The groups of columns put away until asked for, by key: what the button that brings one out says, and what the one that puts it away again is called. */
      readonly tucks?: Readonly<Record<string, Tuck>>
    }
  | { readonly type: "photo" }

export interface Field {
  readonly key: string
  readonly label: string
  readonly hint?: string
  readonly kind: FieldKind
  /** Whether a new thing must have it. */
  readonly required: boolean
  /** Whether a person may correct it on a listed thing. */
  readonly amendable: boolean
  /**
   * The table it is put away beside, few reports needing it: out of sight in
   * the form until the button facing that table's own is pressed, then to be
   * filled in, and shown
   * under the table, with what the button says and what the one that puts
   * it away again is called.
   */
  readonly tuckedBeside?: { readonly field: string; readonly add: string; readonly away: string }
  /**
   * The table each of its rows is joined to a row of, one to one, by the
   * column they share: what is said of one thing in two tables, entered in
   * one card, the shared column asked for once, and neither said without
   * the other. The form holds the two in one order, under what the two are
   * called together and one hint for both, in place of their own.
   */
  readonly joins?: { readonly field: string; readonly by: string; readonly label: string; readonly hint?: string }
  /**
   * In a correction, shown as the list has it under the thing's name and
   * corrected only when asked for, with the other fields of its group: a
   * key of the schema's `asks`. A survey that takes `correct` asks for it
   * there, and `amend` leaves it as it is.
   */
  readonly askedInCorrection?: string
  /**
   * Whether a report of a new thing asks for it, or leaves it to a report
   * once the thing is listed, to keep that form short. Left out, it is
   * asked. The server still reads one sent with a new thing, from a page
   * opened before the survey left it for later.
   */
  readonly whenNew?: "asked" | "later"
}

/** Why something a person sent cannot be taken. `field` is a field's key or a part of the submission. */
export interface Problem {
  readonly field: string
  readonly reason: string
}

/** The kinds of report a survey takes about the things it surveys. */
export type ObservationKind = "add" | "locate" | "correct" | "gone" | "amend"

/**
 * What a survey collects: the fields of one kind of thing, which reports it
 * takes, and the rules of its domain. The kit knows nothing of shops, AEDs
 * or road signs; a schema is all that tells them apart.
 */
export interface SurveySchema {
  /** A short id, used in labels and records: `aed`, `toilet`. */
  readonly id: string
  /** What one of them is called, for headings: AED, トイレ. */
  readonly noun: string
  readonly fields: readonly Field[]
  readonly observations: readonly ObservationKind[]
  /** The field a thing is called by. */
  readonly nameField: string
  /** The groups of fields a correction asks for only when asked to, by key: what the button that brings one out says, and what the one that puts it back as the list has it is called. */
  readonly asks?: Readonly<Record<string, { readonly ask: string; readonly away: string }>>
  /** Rules beyond each field's kind, run once every field has the kind it should; may settle values too. */
  readonly refine?: (attributes: Attributes, kind: "add" | "amend") => Result<Attributes, readonly Problem[]>
  /** Words for the reasons `refine` gives, keyed by reason. */
  readonly reasons?: Readonly<Record<string, string>>
  /**
   * When two names are one name, for a survey whose things go by one name
   * each: a new thing, or a correction, under a name a listed thing already
   * goes by is then refused. Left out, names may repeat.
   */
  readonly sameName?: (left: string, right: string) => boolean
  /** Other fields of a listed thing that also name it, compared as its name is. */
  readonly alsoNamedBy?: readonly string[]
  /**
   * When a new thing may be one already listed: one that stands within so
   * many metres of it, or one that what is written of both says is in the
   * same place. The person is then asked before the report is taken, and
   * may say it is another. Left out, nobody is asked.
   */
  readonly alike?: { readonly withinMetres: number; readonly samePlace?: (added: Attributes, listed: Attributes) => boolean }
  /** The `words` field that keeps the other names a thing goes by: a name given to what turns out to be a listed thing is kept there, and a report that follows another asks for it. */
  readonly alsoCalledIn?: string
  /**
   * How many days ahead of today the day a report is of may be, for a
   * survey of things made known before they hold — a price posted to
   * change next month, an opening announced. Left out, a report is of a
   * day already come.
   */
  readonly observedAhead?: number
  /**
   * Whether a report of a new thing says where it is: `asked`, as when left
   * out; or `later`, for a survey whose new things wait for a person anyway,
   * the position then told by a report of where it is once the thing is
   * listed, which can be held against what the list knows of it.
   */
  readonly addPosition?: "asked" | "later"
}

type Json = Readonly<Record<string, unknown>>

export const isJson = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)

/** Text as a reading is kept: widths settled, katakana as hiragana, no spaces. */
export const kanaOf = (text: string): string =>
  text
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[ァ-ヶ]/g, (character) => String.fromCodePoint((character.codePointAt(0) ?? 0) - 0x60))

const settledText = (value: unknown): string => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "")

const lengthOf = (text: string): number => [...text].length

const isEmpty = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0)

const lengthProblem = (key: string, text: string, minLength: number | undefined, maxLength: number): Problem | undefined => {
  if (lengthOf(text) > maxLength) return { field: key, reason: "too-long" }
  return minLength !== undefined && lengthOf(text) < minLength ? { field: key, reason: "too-short" } : undefined
}

/** Whether something put away was asked for and left blank: a blank text is sent of it only then, and nothing is while it is put away. */
const isUnanswered = (sent: unknown): boolean => typeof sent === "string" && sent.trim() === ""

/**
 * One row as sent, read column by column, or why the row is not one: a
 * required cell left empty, a cell put away that was asked for and left
 * blank, or a cell that is not of its column's kind. The
 * problem is the field's, since a form shows it under the table. A row with
 * every cell empty is no row, and is dropped before this.
 */
const rowOf = (field: Field, columns: readonly Column[], sent: Readonly<Record<string, unknown>>): Result<Row, Problem> => {
  if (columns.some((column) => column.required && isEmpty(sent[column.key]))) return Err({ field: field.key, reason: "incomplete-row" })
  if (columns.some((column) => column.tucked !== undefined && isUnanswered(sent[column.key]))) return Err({ field: field.key, reason: "unanswered" })
  const cells = columns.filter((column) => !isEmpty(sent[column.key])).map((column) => ({ column, value: valueOf({ ...column, amendable: false }, sent[column.key]) }))
  return cells.every(({ value }) => value.ok && (typeof value.value === "string" || typeof value.value === "number"))
    ? Ok(Object.fromEntries(cells.flatMap(({ column, value }) => (value.ok && (typeof value.value === "string" || typeof value.value === "number") ? [[column.key, value.value] as const] : []))))
    : Err({ field: field.key, reason: "invalid-row" })
}

/** One field's value as sent, read by its kind, or why it is not one. Empty values are handled before this. */
const valueOf = (field: Field, sent: unknown): Result<AttributeValue, Problem> => {
  const { key, kind } = field
  switch (kind.type) {
    case "text": {
      const text = settledText(sent)
      const problem = lengthProblem(key, text, kind.minLength, kind.maxLength)
      return problem === undefined ? Ok(text) : Err(problem)
    }
    case "kana": {
      const kana = kanaOf(typeof sent === "string" ? sent : "")
      if (!/^[ぁ-ゖー]+$/.test(kana)) return Err({ field: key, reason: "not-kana" })
      const problem = lengthProblem(key, kana, kind.minLength, kind.maxLength)
      return problem === undefined ? Ok(kana) : Err(problem)
    }
    case "choice": {
      const choice = settledText(sent)
      return kind.options.includes(choice) ? Ok(choice) : Err({ field: key, reason: "not-a-choice" })
    }
    case "words": {
      const words = Array.isArray(sent) ? [...new Set(sent.map(settledText).filter((word) => word !== ""))] : []
      if (words.length > kind.maxCount) return Err({ field: key, reason: "too-many" })
      return words.some((word) => lengthOf(word) > kind.maxLength) ? Err({ field: key, reason: "too-long" }) : Ok(words)
    }
    case "number": {
      if (kind.unbounded !== undefined && sent === kind.unbounded) return Ok(kind.unbounded)
      const number = typeof sent === "number" ? sent : Number.NaN
      if (!Number.isFinite(number)) return Err({ field: key, reason: "invalid" })
      return (kind.min !== undefined && number < kind.min) || (kind.max !== undefined && number > kind.max) ? Err({ field: key, reason: "out-of-range" }) : Ok(number)
    }
    case "flag":
      return typeof sent === "boolean" ? Ok(sent) : Err({ field: key, reason: "invalid" })
    case "rows": {
      const given = (Array.isArray(sent) ? sent : []).filter(isJson).filter((row) => kind.columns.some((column) => !isEmpty(row[column.key]) || (column.tucked !== undefined && isUnanswered(row[column.key]))))
      if (given.length > kind.maxCount) return Err({ field: key, reason: "too-many" })
      const rows = given.map((row) => rowOf(field, kind.columns, row))
      const refused = rows.find((row) => !row.ok)
      return refused !== undefined && !refused.ok ? refused : Ok(rows.flatMap((row) => (row.ok ? [row.value] : [])))
    }
    case "photo":
      return Err({ field: key, reason: "unsupported" })
  }
}

/**
 * The fields a report about a listed thing may correct. A survey that takes
 * `correct` has the fields asked for only when asked to corrected there, and
 * the rest in `amend`; one that does not has them all in `amend`.
 */
export const correctableFields = (schema: SurveySchema, kind: "amend" | "correct"): readonly Field[] =>
  schema.fields.filter((field) => field.amendable && kind === (field.askedInCorrection !== undefined && schema.observations.includes("correct") ? "correct" : "amend"))

/** The fields the form of a new thing asks for. */
export const addedFields = (schema: SurveySchema): readonly Field[] => schema.fields.filter((field) => field.whenNew !== "later")

/** The fields read from a report. An `amend` may still name every field open to correction: a page opened before a survey took `correct` sends them there. */
const fieldsRead = (schema: SurveySchema, kind: "add" | "amend" | "correct"): readonly Field[] => {
  switch (kind) {
    case "add":
      return schema.fields
    case "amend":
      return schema.fields.filter((field) => field.amendable)
    case "correct":
      return correctableFields(schema, kind)
  }
}

const rowsIn = (value: AttributeValue | undefined): readonly Row[] => (Array.isArray(value) ? value.filter((item): item is Row => typeof item === "object") : [])

/** A problem where a row of one of two tables joined has none in the other: of the table it is missing from. */
const joinProblems = (fields: readonly Field[], attributes: Attributes): readonly Problem[] =>
  fields.flatMap((field) => {
    const joins = field.joins
    if (joins === undefined || !fields.some((other) => other.key === joins.field)) return []
    const [here, there] = [field.key, joins.field].map((key) => new Set(rowsIn(attributes[key]).map((row) => row[joins.by])))
    const lacks = (has: ReadonlySet<unknown> | undefined, wanted: ReadonlySet<unknown> | undefined): boolean => [...(wanted ?? [])].some((by) => !has?.has(by))
    return [...(lacks(here, there) ? [{ field: field.key, reason: "not-joined" }] : []), ...(lacks(there, here) ? [{ field: joins.field, reason: "not-joined" }] : [])]
  })

/**
 * Attributes as sent, read field by field against the schema, then by its
 * domain rules: every problem, or the attributes as the survey keeps them.
 * A new thing needs its required fields; a correction needs at least one
 * correctable field and takes nothing else, as does a `correct` that gives
 * no position. Unknown keys are dropped, and so is a table left with no row.
 */
export const readAttributes = (schema: SurveySchema, sent: unknown, kind: "add" | "amend" | "correct"): Result<Attributes, readonly Problem[]> => {
  const given = isJson(sent) ? sent : {}
  const read = fieldsRead(schema, kind).map((field) => ({ field, sent: given[field.key] }))
  const missing: readonly Problem[] = kind === "add" ? read.filter(({ field, sent }) => field.required && isEmpty(sent)).map(({ field }) => ({ field: field.key, reason: "required" })) : []
  const present = read.filter(({ sent }) => !isEmpty(sent))
  const unanswered: readonly Problem[] = read.filter(({ field, sent }) => field.tuckedBeside !== undefined && isUnanswered(sent)).map(({ field }) => ({ field: field.key, reason: "unanswered" }))
  if (kind !== "add" && present.length === 0 && unanswered.length === 0) return Err([{ field: "attributes", reason: "required" }])
  const values = present.map(({ field, sent }) => ({ field, value: valueOf(field, sent) }))
  const problems = [...missing, ...unanswered, ...values.flatMap(({ value }) => (value.ok ? [] : [value.error]))]
  if (problems.length > 0) return Err(problems)
  const attributes: Attributes = Object.fromEntries(values.flatMap(({ field, value }) => (value.ok && !isEmpty(value.value) ? [[field.key, value.value] as const] : [])))
  if (kind !== "add" && Object.keys(attributes).length === 0) return Err([{ field: "attributes", reason: "required" }])
  const refined = schema.refine === undefined ? Ok(attributes) : schema.refine(attributes, kind === "add" ? "add" : "amend")
  if (!refined.ok) return refined
  const unjoined = joinProblems(fieldsRead(schema, kind), refined.value)
  return unjoined.length > 0 ? Err(unjoined) : refined
}
