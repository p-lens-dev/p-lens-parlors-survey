import type { ListedSubject } from "../core/listed"
import type { Position, Source } from "../core/observation"
import { namesOf } from "../core/namesake"
import { addedFields, correctableFields, kanaOf, type AttributeValue, type Column, type Field, type ObservationKind, type Row, type SurveySchema } from "../core/schema"

/** A row of a table as the form holds it: what was typed in each cell, by its column. A cell put away is not in it; one asked for is, blank until it is typed in. */
export type RowDraft = Readonly<Record<string, string>>

/** A field's value as the form holds it: what was typed, a box ticked, or a table's rows. */
export type DraftValue = string | boolean | readonly RowDraft[]

/** A report while it is being written. */
export interface Draft {
  readonly kind: ObservationKind
  /** The listed thing it concerns; none for a new one. */
  readonly subject: ListedSubject | undefined
  readonly values: Readonly<Record<string, DraftValue | undefined>>
  readonly position: Position | undefined
  readonly source: Source
  readonly observedOn: string
  /** The day the thing has been gone since, in a report that it is gone; empty where it is not known. */
  readonly goneOn: string
  /** The name the person would have the report published under; empty for none. */
  readonly nickname: string
  readonly cc0: boolean
  readonly notCopied: boolean
  /** Whether a correction asks for what it usually does, or also for the other names the thing goes by, as one that follows another report does. */
  readonly reach: "usual" | "with-names"
  /** The ids of the listed things the person has said a new one is not. */
  readonly apartFrom: readonly string[]
}

const isRows = (value: AttributeValue): value is readonly Row[] => Array.isArray(value) && value.every((item) => typeof item === "object")

const asDraftValue = (value: AttributeValue | undefined): DraftValue | undefined => {
  if (value === undefined) return undefined
  if (typeof value === "boolean") return value
  if (isRows(value)) return value.map((row) => Object.fromEntries(Object.entries(row).map(([key, cell]) => [key, String(cell)] as const)))
  return Array.isArray(value) ? value.join("、") : String(value)
}

/**
 * What a reading read from a text writes into its field: what was read,
 * where the field is empty, still holds what the reader wrote there last or
 * is as the list has it — never over what a person typed. A reading with
 * anything but kana in it, a word the reader could not read, writes nothing.
 */
export const readingWritten = (read: string, current: string, writtenBefore: string | undefined, listed: string): string | undefined => {
  const reading = kanaOf(read)
  return /^[ぁ-ゖー]+$/.test(reading) && (current.trim() === "" || current === writtenBefore || current === listed) && current !== reading ? reading : undefined
}

/** A text's reading: the list's own where the text is as the list has it, so a text put back puts its reading back, and otherwise what the reader reads. */
export const readingFor = (text: string, listed: { readonly text: string; readonly reading: string }, read: (text: string) => string): string =>
  text === listed.text && listed.reading !== "" ? listed.reading : read(text)

/** A field's value as the form holds it before anything is typed: a table opens with one row added, for the first to be typed straight in, and a field put away has none until it is asked for. */
export const emptyValue = (field: Field): DraftValue | undefined => {
  if (field.tuckedBeside !== undefined) return undefined
  return field.kind.type === "rows" ? [newRow(field.kind.columns)] : blankValue(field)
}

/** A field's value as the form holds it when it is asked for and nothing is typed in it. */
export const blankValue = (field: Field): DraftValue => (field.kind.type === "flag" ? false : field.kind.type === "rows" ? [] : "")

/** The keys of the columns put away as one group. */
const keysOf = (columns: readonly Column[], group: string): readonly string[] => columns.filter((column) => column.tucked === group).map((column) => column.key)

/** Whether a row's group is asked for: it holds one of the group's cells. */
export const tuckOut = (columns: readonly Column[], row: RowDraft, group: string): boolean => keysOf(columns, group).some((key) => row[key] !== undefined)

/** A row with a group asked for, each of its cells the row does not hold holding its column's initial value, or blank. */
export const withTuck = (columns: readonly Column[], row: RowDraft, group: string): RowDraft => ({
  ...Object.fromEntries(columns.filter((column) => column.tucked === group).map((column) => [column.key, column.initial ?? ""] as const)),
  ...row,
})

/** A row with a group put away, and what was typed in it gone. */
export const withoutTuck = (columns: readonly Column[], row: RowDraft, group: string): RowDraft => Object.fromEntries(Object.entries(row).filter(([key]) => !keysOf(columns, group).includes(key)))

/**
 * A row after one of its cells was changed. A choice that fills other
 * cells writes them: the usual value for what was chosen, into a cell left
 * empty or still holding what the choice before wrote — never over what a
 * person typed. Choosing nothing takes back what the choice had written.
 * A text writes nothing yet (`rowSettled`).
 */
export const rowAfter = (columns: readonly Column[], row: RowDraft, key: string, value: string): RowDraft => {
  const column = columns.find((each) => each.key === key)
  const fills = column?.kind.type === "choice" ? column.fills : undefined
  if (fills === undefined) return { ...row, [key]: value }
  const before = fills[row[key] ?? ""] ?? {}
  const after = fills[value] ?? {}
  const written = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((cell) => (row[cell] ?? "") === "" || row[cell] === before[cell])
  return { ...row, [key]: value, ...Object.fromEntries(written.map((cell) => [cell, after[cell] ?? ""] as const)) }
}

/**
 * A row once the text in one of its cells has stood still. A text that
 * fills other cells writes the usual value for what it holds into a cell
 * left empty or holding what some value of the text writes there — never
 * over what a person typed. A text it has nothing for leaves the row as it
 * is.
 */
export const rowSettled = (columns: readonly Column[], row: RowDraft, key: string): RowDraft => {
  const fills = columns.find((column) => column.key === key && column.kind.type === "text")?.fills
  const after = fills?.[row[key] ?? ""]
  if (fills === undefined || after === undefined) return row
  const written = Object.keys(after).filter((cell) => (row[cell] ?? "") === "" || Object.values(fills).some((fill) => fill[cell] === row[cell]))
  return written.every((cell) => row[cell] === after[cell]) ? row : { ...row, ...Object.fromEntries(written.map((cell) => [cell, after[cell] ?? ""] as const)) }
}

/**
 * A row as it is added to a table: each cell that has one, and is not put
 * away, holding its column's initial value, and each cell an initial value fills holding
 * what that value writes there.
 */
export const newRow = (columns: readonly Column[]): RowDraft => {
  const there = columns.filter((column) => column.tucked === undefined)
  const initial = Object.fromEntries(there.flatMap((column) => (column.initial === undefined ? [] : [[column.key, column.initial] as const])))
  const written = there.flatMap((column) => Object.entries(column.initial === undefined ? {} : (column.fills?.[column.initial] ?? {})))
  return { ...Object.fromEntries(written), ...initial }
}

/** Whether a row holds no more than it was added with: nothing typed or asked for, or only what it starts with. */
const untouched = (columns: readonly Column[], row: RowDraft): boolean => {
  const added = newRow(columns)
  return columns.every((column) => (row[column.key] ?? "").trim() === (added[column.key] ?? "") && (column.tucked === undefined || (row[column.key] === undefined) === (added[column.key] === undefined)))
}

/** What was typed for a number as it is sent: a number, or the words of its ticked box for a thing with no bound. */
const sentNumber = (kind: Extract<Field["kind"], { readonly type: "number" }>, text: string): number | string => (text === kind.unbounded ? text : Number(text))

/** A row of the form as it is sent: each cell by its column's kind, an empty cell saying nothing but in a group asked for, where it is sent blank for the server to refuse. */
const sentRow = (columns: readonly Column[], row: RowDraft): Readonly<Record<string, unknown>> =>
  Object.fromEntries(
    columns.flatMap((column) => {
      const text = (row[column.key] ?? "").trim()
      if (text === "" && column.tucked !== undefined && tuckOut(columns, row, column.tucked)) return [[column.key, ""] as const]
      return text === "" ? [] : [[column.key, column.kind.type === "number" ? sentNumber(column.kind, text) : text] as const]
    }),
  )

const draftRows = (value: DraftValue | undefined): readonly RowDraft[] => (typeof value === "object" ? value : [])

const columnsOf = (field: Field): readonly Column[] => (field.kind.type === "rows" ? field.kind.columns : [])

/** The columns a table's rows are typed in: all but the one it shares with the table it is joined to, which is typed there. */
export const typedColumns = (field: Field): readonly Column[] => columnsOf(field).filter((column) => column.key !== field.joins?.by)

/** A field's value as the list has it, as the form holds it: a table joined to another in that table's order, a new row where the list has none. */
const listedOf = (subject: ListedSubject | undefined, field: Field): DraftValue | undefined => {
  const joins = field.joins
  const there = joins === undefined ? [] : draftRows(asDraftValue(subject?.attributes[joins.field]))
  if (joins === undefined || there.length === 0) return asDraftValue(subject?.attributes[field.key])
  const here = draftRows(asDraftValue(subject?.attributes[field.key]))
  return there.map((row) => {
    const listed = here.find((candidate) => candidate[joins.by] === row[joins.by])
    return listed === undefined ? newRow(typedColumns(field)) : Object.fromEntries(Object.entries(listed).filter(([key]) => key !== joins.by))
  })
}

/** A field's value as the list has it on the thing a report concerns, as the form holds it. */
export const listedValue = (draft: Draft, field: Field): DraftValue | undefined => listedOf(draft.subject, field) ?? emptyValue(field)

/** Whether a report begins from what the list says, to be changed. */
const startsFromList = (kind: ObservationKind): boolean => kind === "amend" || kind === "correct"

/** A report to start from: a correction begins from what the list says, and a new thing holds only the fields its form asks for. */
export const draftFor = (schema: SurveySchema, kind: ObservationKind, subject: ListedSubject | undefined, today: string): Draft => ({
  kind,
  subject,
  values: Object.fromEntries(
    (kind === "add" ? addedFields(schema) : schema.fields).map((field) => [field.key, (startsFromList(kind) ? listedOf(subject, field) : undefined) ?? emptyValue(field)] as const),
  ),
  position: undefined,
  source: { kind: "on-site" },
  observedOn: today,
  goneOn: "",
  nickname: "",
  cc0: false,
  notCopied: false,
  reach: "usual",
  apartFrom: [],
})

/** A draft with its name given, as an address that opens the form can give it. */
export const namedDraft = (draft: Draft, nameField: string, name: string): Draft => ({ ...draft, values: { ...draft.values, [nameField]: name } })

/** A form value as the field's kind sends it; blank text sends nothing, but in a field put away that was asked for, where it is sent for the server to refuse. */
const sentValue = (field: Field, value: DraftValue | undefined): unknown => {
  if (value === undefined) return undefined
  if (typeof value === "boolean") return value
  if (typeof value !== "string") {
    const columns = columnsOf(field)
    const rows = value.filter((row) => !untouched(columns, row)).map((row) => sentRow(columns, row))
    return rows.length === 0 ? undefined : rows
  }
  const text = value.trim()
  if (text === "") return field.tuckedBeside === undefined ? undefined : ""
  switch (field.kind.type) {
    case "words":
      return text.split(/[,、]/).map((word) => word.trim()).filter((word) => word !== "")
    case "number":
      return sentNumber(field.kind, text)
    case "text":
    case "kana":
    case "choice":
    case "flag":
    case "rows":
    case "photo":
      return text
  }
}

/** The two tables a field is one of, where it is joined to another or another to it: the one joined to first. */
const joinedPair = (schema: SurveySchema, field: Field): readonly [Field, Field] | undefined => {
  const joined = field.joins === undefined ? schema.fields.find((other) => other.joins?.field === field.key) : field
  const to = schema.fields.find((other) => other.key === joined?.joins?.field)
  return joined === undefined || to === undefined ? undefined : [to, joined]
}

/**
 * What a draft sends of a field. Of two tables joined, the rows of a card
 * something was typed in are sent in both, what they share with each, for
 * the server to judge the card whole.
 */
const sentOf = (schema: SurveySchema, draft: Draft, field: Field): unknown => {
  const pair = joinedPair(schema, field)
  if (pair === undefined) return sentValue(field, draft.values[field.key])
  const [to, joined] = pair
  const by = joined.joins?.by ?? ""
  const others = draftRows(draft.values[joined.key])
  const cards = draftRows(draft.values[to.key])
    .map((row, at) => ({ row, other: others[at] ?? newRow(typedColumns(joined)) }))
    .filter(({ row, other }) => !untouched(columnsOf(to), row) || !untouched(typedColumns(joined), other))
  if (cards.length === 0) return undefined
  return cards.map(({ row, other }) => (field.key === to.key ? sentRow(columnsOf(to), row) : sentRow(columnsOf(joined), { ...other, [by]: row[by] ?? "" })))
}

const attributesOf = (schema: SurveySchema, draft: Draft, fields: readonly Field[]): Record<string, unknown> =>
  Object.fromEntries(
    fields.flatMap((field) => {
      const sent = sentOf(schema, draft, field)
      return sent === undefined ? [] : [[field.key, sent] as const]
    }),
  )

/** Whether a field keeps the other names a thing goes by, and a correction asks for it among the rest. */
export const asksNames = (schema: SurveySchema, reach: Draft["reach"], field: Field): boolean => reach === "with-names" && field.key === schema.alsoCalledIn && field.amendable

/** The fields a correction asks for: those its kind corrects, and the other names where it reaches to them. */
export const fieldsCorrected = (schema: SurveySchema, kind: "amend" | "correct", reach: Draft["reach"]): readonly Field[] => {
  const correctable = correctableFields(schema, kind)
  return schema.fields.filter((field) => correctable.includes(field) || (kind === "amend" && asksNames(schema, reach, field)))
}

/** Only what a correction changes is sent: a field left as the list has it says nothing, and of two tables joined, both are sent where either is changed. */
const changedFields = (schema: SurveySchema, draft: Draft, kind: "amend" | "correct"): readonly Field[] =>
  fieldsCorrected(schema, kind, draft.reach).filter((field) =>
    (joinedPair(schema, field) ?? [field]).some((each) => JSON.stringify(listedOf(draft.subject, each)) !== JSON.stringify(draft.values[each.key])),
  )

/** Whether a report cannot be sent until it is placed: a new thing where its survey asks where it is; and a report of what the list has wrong is, at first, of the position, unless it changes something else. */
export const needsPosition = (schema: SurveySchema, draft: Draft): boolean =>
  draft.position === undefined && ((draft.kind === "add" && schema.addPosition !== "later") || draft.kind === "locate" || (draft.kind === "correct" && Object.keys(attributesOf(schema, draft, changedFields(schema, draft, "correct"))).length === 0))

/** The other names a listed thing would go by: those the list has, then those a draft gives it and its own name there, where the thing does not go by them already. */
const namesWith = (schema: SurveySchema, draft: Draft, subject: ListedSubject): string | undefined => {
  const field = schema.fields.find((candidate) => candidate.key === schema.alsoCalledIn && candidate.kind.type === "words")
  if (field === undefined) return undefined
  const wordsOf = (value: unknown): readonly string[] => (Array.isArray(value) ? value.filter((word): word is string => typeof word === "string") : [])
  const same = schema.sameName ?? ((left: string, right: string) => left === right)
  const listed = wordsOf(subject.attributes[field.key])
  const typedName = draft.values[schema.nameField]
  const given = [...(typeof typedName === "string" ? [typedName.trim()] : []), ...wordsOf(sentValue(field, draft.values[field.key]))].filter((word) => word !== "")
  return given
    .reduce<readonly string[]>((names, word) => ([...namesOf(subject, schema), ...names].some((name) => same(name, word)) ? names : [...names, word]), listed)
    .join("、")
}

/**
 * The correction of a listed thing that tells of it what a draft holds
 * besides its position: what is typed in each field a correction asks for,
 * and the name typed, as one more name the thing goes by. What else is
 * typed to tell a new thing by — its reading, its address — the list
 * already has of this one, and is no correction of it.
 */
export const restOf = (schema: SurveySchema, draft: Draft, subject: ListedSubject): Draft => {
  const base: Draft = { ...draftFor(schema, "amend", subject, draft.observedOn), source: draft.source, reach: "with-names" }
  const typed = correctableFields(schema, "amend").flatMap((field) => (field.key === schema.nameField || sentOf(schema, draft, field) === undefined ? [] : [[field.key, draft.values[field.key] ?? ""] as const]))
  const names = namesWith(schema, draft, subject)
  return { ...base, values: { ...base.values, ...Object.fromEntries(typed), ...(schema.alsoCalledIn === undefined || names === undefined ? {} : { [schema.alsoCalledIn]: names }) } }
}

/** Whether a correction says anything: something in it is not as the list has it. */
export const saysSomething = (schema: SurveySchema, draft: Draft): boolean => Object.keys(attributesOf(schema, draft, changedFields(schema, draft, "amend"))).length > 0

/**
 * A new thing's draft as a report on the listed thing it turns out to be:
 * of its position, where the list has none, what else was typed held to
 * follow it (`restOf`); otherwise of the rest. Nothing where the survey
 * takes neither.
 */
export const turnedTo = (schema: SurveySchema, draft: Draft, subject: ListedSubject): Draft | undefined => {
  const takes = (kind: ObservationKind): boolean => schema.observations.includes(kind)
  if (subject.position === undefined && takes("locate")) return { ...draft, kind: "locate", subject }
  return takes("amend") ? { ...restOf(schema, draft, subject), nickname: draft.nickname, cc0: draft.cc0, notCopied: draft.notCopied } : undefined
}

const subjectRef = (draft: Draft) => ({ id: draft.subject?.id ?? "", name: draft.subject?.name ?? "" })

const observationOf = (schema: SurveySchema, draft: Draft): unknown => {
  switch (draft.kind) {
    case "add":
      return { kind: "add", attributes: attributesOf(schema, draft, addedFields(schema)), position: draft.position }
    case "locate":
      return { kind: "locate", subject: subjectRef(draft), position: draft.position }
    case "correct":
      return { kind: "correct", subject: subjectRef(draft), position: draft.position, attributes: attributesOf(schema, draft, changedFields(schema, draft, "correct")) }
    case "gone":
      return { kind: "gone", subject: subjectRef(draft), ...(draft.goneOn === "" ? {} : { goneOn: draft.goneOn }) }
    case "amend":
      return { kind: "amend", subject: subjectRef(draft), attributes: attributesOf(schema, draft, changedFields(schema, draft, "amend")) }
  }
}

/** The body the server is sent. It is not judged here: the server judges every report and the page shows its answer. */
export const envelopeOf = (schema: SurveySchema, draft: Draft, contributor: string, turnstile: string | undefined): unknown => ({
  submission: { observation: observationOf(schema, draft), provenance: { source: draft.source, observedOn: draft.observedOn, contributor, ...(draft.nickname.trim() === "" ? {} : { nickname: draft.nickname }) } },
  consent: { cc0: draft.cc0, notCopied: draft.notCopied },
  turnstile,
  ...(draft.kind === "add" ? { apartFrom: draft.apartFrom } : {}),
})

/** The day so many days after another, YYYY-MM-DD: the last day a report may be of, where its survey takes days ahead. */
export const dayAfter = (day: string, days: number): string => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)

/** The day in the device's own time zone, YYYY-MM-DD: the day the person would say they saw it. */
export const localDay = (now: Date): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
