import { createEffect, createMemo, createSignal, For, Index, Match, on, Show, splitProps, Switch, type JSX } from "solid-js"

import type { ListedSubject } from "../core/listed"
import type { Source } from "../core/observation"
import { problemText } from "../core/problem-text"
import { columnAsked, columnPlaceholder, columnUnit, kindUnit, tuckAdd, type Column, type Field, type ObservationKind, type Problem } from "../core/schema"
import type { SurveyConfig } from "./config"
import { Button, Check, CloseButton, FieldBox, FieldGroup, inputClass, TextInput } from "./controls"
import { OfferedInput } from "./OfferedInput"
import type { Offers } from "./offered"
import { createDebounced } from "./debounce"
import { asksNames, dayAfter, emptyValue, fieldsCorrected, listedValue, newRow, readingFor, readingWritten, restOf, rowAfter, rowSettled, saysSomething, type Draft, type DraftValue, type RowDraft } from "./draft"
import { loadReader } from "./reading"
import { Turnstile } from "./Turnstile"

/** Where a report being written stands: being edited, on its way, held while the person says whether it is of a listed thing, or refused with what to fix. */
export type Sending =
  | { readonly type: "editing" }
  | { readonly type: "sending" }
  | { readonly type: "asking"; readonly subjects: readonly ListedSubject[] }
  | { readonly type: "failed"; readonly message: string; readonly problems: readonly Problem[] }

/** The line drawn among a choice's options: an option that cannot be chosen, since a line itself shows in no phone's picker. */
const OPTION_BREAK = "──────"

/** A select whose options have notes lends its box no width: its chosen option is drawn over it, narrower than the select takes itself to be. */
const NOTED_SELECT = "w-0! min-w-full"

/**
 * A select whose chosen option is drawn over, its note smaller, since a
 * select shows all of its text in one size: its own is left unpainted — by
 * its fill, as its arrow takes its colour — and its list painted as any.
 */
const DRAWN_OVER = "[-webkit-text-fill-color:transparent] [&>option]:[-webkit-text-fill-color:currentcolor]"

/** A number's input, with the unit it is counted in, where it has one, small at its right end. */
const NumberInput = (props: JSX.InputHTMLAttributes<HTMLInputElement> & { readonly kind: Field["kind"]; readonly unit: string | undefined }): JSX.Element => {
  const [own, rest] = splitProps(props, ["kind", "unit"])
  return (
    <div class="relative">
      <TextInput
        {...rest}
        type="number"
        inputMode="decimal"
        min={own.kind.type === "number" ? own.kind.min : undefined}
        max={own.kind.type === "number" ? own.kind.max : undefined}
        class={own.unit === undefined ? "" : "pr-8"}
      />
      <Show when={own.unit}>{(unit) => <span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-text-muted">{unit()}</span>}</Show>
    </div>
  )
}

const FieldInput = (props: {
  readonly field: Field
  readonly value: DraftValue | undefined
  readonly placeholder?: string | undefined
  /** The unit a number is counted in, where it is not its kind's. */
  readonly unit?: string | undefined
  /** What others have already given for it, offered as it is typed. */
  readonly offers?: readonly string[] | undefined
  readonly onChange: (value: DraftValue) => void
}): JSX.Element => {
  const text = (): string => (typeof props.value === "string" ? props.value : "")
  return (
    <Switch>
      <Match when={props.field.kind.type === "choice" ? props.field.kind : undefined}>
        {(kind) => (
          <div class="grid">
            <select class={`col-start-1 row-start-1 ${inputClass} ${kind().notes === undefined ? "" : NOTED_SELECT} ${kind().notes?.[text()] === undefined ? "" : DRAWN_OVER}`} value={text()} onChange={(event) => props.onChange(event.currentTarget.value)}>
              <option value="">—</option>
              <For each={kind().options}>
                {(option, at) => (
                  <>
                    <Show when={kind().breaks?.includes(at())}>
                      <option disabled>{OPTION_BREAK}</option>
                    </Show>
                    <option value={option}>{`${option}${kind().notes?.[option] ?? ""}`}</option>
                  </>
                )}
              </For>
            </select>
            <Show when={kind().notes?.[text()]}>
              {(note) => (
                <span class="pointer-events-none col-start-1 row-start-1 self-center whitespace-nowrap pl-4 pr-7 text-base text-text-primary" aria-hidden="true">
                  {text()}
                  <span class="text-xs">{note()}</span>
                </span>
              )}
            </Show>
          </div>
        )}
      </Match>
      <Match when={props.field.kind.type === "flag"}>
        <input type="checkbox" class="h-4 w-4 accent-accent" checked={props.value === true} onChange={(event) => props.onChange(event.currentTarget.checked)} />
      </Match>
      <Match when={props.field.kind.type === "number" && props.field.kind.unbounded !== undefined ? props.field.kind.unbounded : undefined}>
        {(unbounded) => (
          <div class="grid grid-cols-2 items-center gap-2">
            <NumberInput
              kind={props.field.kind}
              unit={props.unit ?? kindUnit(props.field.kind)}
              placeholder={props.placeholder}
              aria-label={props.field.label}
              disabled={text() === unbounded()}
              value={text() === unbounded() ? "" : text()}
              onInput={(event) => props.onChange(event.currentTarget.value)}
            />
            <Check checked={text() === unbounded()} onChange={(checked) => props.onChange(checked ? unbounded() : "")}>
              {unbounded()}
            </Check>
          </div>
        )}
      </Match>
      <Match when={props.field.kind.type === "number" ? props.field.kind : undefined}>
        {(kind) => <NumberInput kind={kind()} unit={props.unit ?? kindUnit(props.field.kind)} placeholder={props.placeholder} value={text()} onInput={(event) => props.onChange(event.currentTarget.value)} />}
      </Match>
      <Match when={props.field.kind.type === "text" && props.offers !== undefined && props.offers.length > 0 ? props.offers : undefined}>
        {(offers) => <OfferedInput value={text()} offers={offers()} placeholder={props.placeholder} onChange={props.onChange} />}
      </Match>
      <Match when={props.field.kind.type === "text" || props.field.kind.type === "kana" || props.field.kind.type === "words"}>
        <TextInput placeholder={props.placeholder} value={text()} onInput={(event) => props.onChange(event.currentTarget.value)} />
      </Match>
    </Switch>
  )
}

/** Whether a field's input is a number with a box beside it for a thing with no bound: two inputs, so not under one `label`. */
const isUnbounded = (kind: Field["kind"]): boolean => kind.type === "number" && kind.unbounded !== undefined

/** A field's input under its label: one input named by a `label`, or a number and its box for no bound named as a group. */
const LabelledInput = (props: { readonly kind: Field["kind"]; readonly label: string; readonly hint?: string | undefined; readonly children: JSX.Element }): JSX.Element => (
  <Show when={isUnbounded(props.kind)} fallback={<FieldBox label={props.label} hint={props.hint}>{props.children}</FieldBox>}>
    <FieldGroup label={props.label} hint={props.hint}>
      {props.children}
    </FieldGroup>
  </Show>
)

type RowsKind = Extract<Field["kind"], { readonly type: "rows" }>

/** A field's kind, where it is a table. */
const rowsOf = (field: Field): RowsKind | undefined => (field.kind.type === "rows" ? field.kind : undefined)

/** The room a cell takes in its row's two columns: half a line beside another, half a line alone, more where what it shows is longer, or the whole of one. */
const cellRoom = (column: Column): string => {
  if (isUnbounded(column.kind) || column.ownLine === "whole") return "col-span-2"
  return column.ownLine === "half" ? "col-span-2 w-fit min-w-[calc(50%-0.25rem)] max-w-full" : ""
}

/** One cell of a row under its label, one that takes the whole line, or a number with a box for no bound, across the row. A text that fills other cells says when what it holds has stood still. */
const Cell = (props: { readonly column: Column; readonly row: RowDraft; readonly onChange: (value: string) => void; readonly onSettled: () => void }): JSX.Element => {
  if (props.column.kind.type === "text" && props.column.fills !== undefined) {
    const settled = createDebounced(() => props.row[props.column.key] ?? "")
    createEffect(on(settled, () => props.onSettled(), { defer: true }))
  }
  return (
    <div class={cellRoom(props.column)}>
      <LabelledInput kind={props.column.kind} label={columnAsked(props.column, props.row)}>
        <FieldInput field={{ ...props.column, label: columnAsked(props.column, props.row), amendable: false }} value={props.row[props.column.key] ?? ""} placeholder={columnPlaceholder(props.column, props.row)} unit={columnUnit(props.column, props.row)} onChange={(value) => props.onChange(typeof value === "string" ? value : "")} />
      </LabelledInput>
    </div>
  )
}

/**
 * A table a person adds rows to. Each row is its columns' cells two
 * abreast, or one to a line where it has a line of its own; the columns few rows
 * need are put away behind a small button each group, brought out by it and
 * put away again, emptied, by the ✕ beside them. A row added holds its
 * columns' initial values. A row has nothing to remove it by: one left
 * empty, or holding only what it was added with, is not sent. One more row is added below
 * until the table holds as many as it may; what is put away beside the
 * table is brought out from the far end of that line. Rows are kept by
 * where they stand, so typing in a cell rebuilds nothing.
 */
const RowsInput = (props: {
  readonly kind: RowsKind
  readonly rows: readonly RowDraft[]
  readonly addRow: string
  readonly aside: JSX.Element
  readonly onChange: (rows: readonly RowDraft[]) => void
}): JSX.Element => {
  const [brought, setBrought] = createSignal<readonly string[]>([])
  const columns = (): readonly Column[] => props.kind.columns
  const setRow = (at: number, changed: RowDraft): void => props.onChange(props.rows.map((row, index) => (index === at ? changed : row)))
  const settle = (at: number, row: RowDraft, key: string): void => {
    const settled = rowSettled(columns(), row, key)
    if (settled !== row) setRow(at, settled)
  }
  const tuckedIn = (group: string): readonly Column[] => columns().filter((column) => column.tucked === group)
  const out = (at: number, group: string, row: RowDraft): boolean => brought().includes(`${String(at)}:${group}`) || tuckedIn(group).some((column) => (row[column.key] ?? "") !== "")
  const putAway = (at: number, group: string, row: RowDraft): void => {
    setBrought(brought().filter((key) => key !== `${String(at)}:${group}`))
    setRow(at, { ...row, ...Object.fromEntries(tuckedIn(group).map((column) => [column.key, ""] as const)) })
  }
  return (
    <div class="flex flex-col gap-2">
      <Index each={props.rows}>
        {(row, at) => (
          <div class="flex flex-col gap-2 rounded-md border border-border p-2">
            <div class="grid grid-cols-2 gap-2">
              <For each={columns().filter((column) => column.tucked === undefined)}>
                {(column) => <Cell column={column} row={row()} onChange={(value) => setRow(at, rowAfter(columns(), row(), column.key, value))} onSettled={() => settle(at, row(), column.key)} />}
              </For>
            </div>
            <For each={Object.entries(props.kind.tucks ?? {})}>
              {([group, words]) => (
                <Show
                  when={out(at, group, row())}
                  fallback={
                    <div>
                      <button type="button" class="text-xs text-accent underline underline-offset-2" onClick={() => setBrought([...brought(), `${String(at)}:${group}`])}>
                        {tuckAdd(words, row())}
                      </button>
                    </div>
                  }
                >
                  <div class="flex items-end gap-1">
                    <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                      <For each={tuckedIn(group)}>{(column) => <Cell column={column} row={row()} onChange={(value) => setRow(at, rowAfter(columns(), row(), column.key, value))} onSettled={() => settle(at, row(), column.key)} />}</For>
                    </div>
                    <CloseButton label={words.away} onClick={() => putAway(at, group, row())} />
                  </div>
                </Show>
              )}
            </For>
          </div>
        )}
      </Index>
      <div class="flex flex-wrap items-center gap-2">
        <Show when={props.rows.length < props.kind.maxCount}>
          <Button tone="outline" size="compact" onClick={() => props.onChange([...props.rows, newRow(columns())])}>
            {props.kind.add ?? props.addRow}
          </Button>
        </Show>
        <div class="ml-auto flex gap-2">{props.aside}</div>
      </div>
    </div>
  )
}

/** A field's label as the form shows it: marked when a new thing may leave it out. */
const labelOf = (field: Field, draft: Draft, optional: string): string =>
  `${field.label}${draft.kind === "add" && !field.required ? optional : ""}`

/** Whether a field's value as the form holds it says anything. */
const filled = (value: DraftValue | undefined): boolean => (typeof value === "string" ? value !== "" : value === true || (Array.isArray(value) && value.length > 0))

/**
 * A table with the fields put away beside it: each brought out by its
 * button facing the table's own, or shown already where it holds
 * something, under the table, and put away again, emptied, by the small
 * ✕ at the end of its label's line.
 */
const TableWithBeside = (props: {
  readonly field: Field
  readonly kind: RowsKind
  readonly beside: readonly Field[]
  readonly draft: Draft
  readonly words: SurveyConfig["words"]
  readonly offers: Offers
  readonly setValue: (key: string, value: DraftValue) => void
}): JSX.Element => {
  const [brought, setBrought] = createSignal<readonly string[]>([])
  const out = (field: Field): boolean => brought().includes(field.key) || filled(props.draft.values[field.key])
  const putAway = (field: Field): void => {
    setBrought(brought().filter((key) => key !== field.key))
    props.setValue(field.key, emptyValue(field))
  }
  return (
    <FieldGroup label={labelOf(props.field, props.draft, props.words.ui.optional)} hint={props.field.hint}>
      <div class="flex flex-col gap-2">
      <RowsInput
        kind={props.kind}
        rows={((value) => (typeof value === "object" ? value : []))(props.draft.values[props.field.key])}
        addRow={props.words.ui.addRow}
        aside={
          <For each={props.beside.filter((field) => !out(field))}>
            {(field) => (
              <Button tone="outline" size="compact" onClick={() => setBrought([...brought(), field.key])}>
                {field.tuckedBeside?.add}
              </Button>
            )}
          </For>
        }
        onChange={(rows) => props.setValue(props.field.key, rows)}
      />
      <For each={props.beside.filter(out)}>
        {(field) => (
          <div class="flex flex-col gap-1" role="group" aria-label={labelOf(field, props.draft, props.words.ui.optional)}>
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-text-secondary">{labelOf(field, props.draft, props.words.ui.optional)}</span>
              <CloseButton label={field.tuckedBeside?.away ?? ""} size="small" onClick={() => putAway(field)} />
            </div>
            <FieldInput field={field} value={props.draft.values[field.key]} offers={props.offers[field.key]} onChange={(value) => props.setValue(field.key, value)} />
            <Show when={field.hint}>{(hint) => <span class="text-xs text-text-muted">{hint()}</span>}</Show>
          </div>
        )}
      </For>
      </div>
    </FieldGroup>
  )
}

/** Every field a kind of report may ask for. */
const fieldsOf = (config: SurveyConfig, kind: ObservationKind, reach: Draft["reach"]): readonly Field[] => {
  switch (kind) {
    case "add":
      return config.schema.fields
    case "amend":
    case "correct":
      return fieldsCorrected(config.schema, kind, reach)
    case "locate":
    case "gone":
      return []
  }
}

/** The fields a report asks for. Photos wait for a place to keep them. */
const fieldsFor = (config: SurveyConfig, kind: ObservationKind, reach: Draft["reach"]): readonly Field[] => fieldsOf(config, kind, reach).filter((field) => field.kind.type !== "photo")

/** The correctable fields a correction asks for only when asked to, kept apart from the rest of its form. */
const askedFields = (config: SurveyConfig, kind: ObservationKind, reach: Draft["reach"]): readonly Field[] =>
  kind === "add" ? [] : fieldsFor(config, kind, reach).filter((field) => field.askedInCorrection !== undefined && !asksNames(config.schema, reach, field))

/** What tells a listed thing apart under its name, in a report that corrects it: the correctable fields asked for only when asked to, in this report or another. */
const identifyingFields = (config: SurveyConfig, kind: ObservationKind, reach: Draft["reach"]): readonly Field[] =>
  kind === "amend" || kind === "correct" ? config.schema.fields.filter((field) => field.amendable && !asksNames(config.schema, reach, field) && field.askedInCorrection !== undefined && field.key !== config.schema.nameField) : []

/** A part of the form: a field, or a group of fields a correction asks for only when asked to. */
type FormPart = { readonly type: "field"; readonly field: Field } | { readonly type: "asked"; readonly ask: string; readonly fields: readonly Field[] }

/**
 * The form's parts in the order it shows them: the groups asked for only
 * when asked to come after the last field that is not a table. They are
 * made anew only when the kind of report or its reach changes, since a part made anew
 * is drawn anew and the input being typed in would lose its focus.
 */
const formParts = (config: SurveyConfig, kind: ObservationKind, reach: Draft["reach"]): readonly FormPart[] => {
  const asked = askedFields(config, kind, reach)
  const rest = fieldsFor(config, kind, reach).filter((field) => field.tuckedBeside === undefined && !asked.includes(field))
  const at = rest.findLastIndex((field) => field.kind.type !== "rows") + 1
  const groups = [...new Set(asked.map((field) => field.askedInCorrection ?? ""))].map((ask): FormPart => ({ type: "asked", ask, fields: asked.filter((field) => field.askedInCorrection === ask) }))
  const fields = (some: readonly Field[]): readonly FormPart[] => some.map((field) => ({ type: "field", field }))
  return [...fields(rest.slice(0, at)), ...groups, ...fields(rest.slice(at))]
}

/** A field's value as the list has it, where it is text to show. */
const listedText = (draft: Draft, field: Field): string | undefined => {
  const value = listedValue(draft, field)
  return typeof value === "string" && value !== "" ? value : undefined
}

/**
 * A group of fields a correction asks for only when asked to: the button at
 * the right that brings them out, or the fields, shown already where one
 * holds something else than the list, under what the button said and the
 * small ✕ that puts them all back as the list has them.
 */
const AskedGroup = (props: {
  readonly fields: readonly Field[]
  readonly words: { readonly ask: string; readonly away: string }
  readonly draft: Draft
  readonly offers: Offers
  readonly optional: string
  readonly setValue: (key: string, value: DraftValue) => void
}): JSX.Element => {
  const [asked, setAsked] = createSignal(false)
  const out = (): boolean => asked() || props.fields.some((field) => JSON.stringify(props.draft.values[field.key]) !== JSON.stringify(listedValue(props.draft, field)))
  const putBack = (): void => {
    setAsked(false)
    props.fields.forEach((field) => props.setValue(field.key, listedValue(props.draft, field)))
  }
  return (
    <Show
      when={out()}
      fallback={
        <div class="flex justify-end">
          <Button tone="outline" size="compact" onClick={() => setAsked(true)}>
            {props.words.ask}
          </Button>
        </div>
      }
    >
      <div class="flex flex-col gap-3" role="group" aria-label={props.words.ask}>
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-text-secondary">{props.words.ask}</span>
          <CloseButton label={props.words.away} size="small" onClick={putBack} />
        </div>
        <For each={props.fields}>
          {(field) => (
            <LabelledInput kind={field.kind} label={labelOf(field, props.draft, props.optional)} hint={field.hint}>
              <FieldInput field={field} value={props.draft.values[field.key]} offers={props.offers[field.key]} onChange={(value) => props.setValue(field.key, value)} />
            </LabelledInput>
          )}
        </For>
      </div>
    </Show>
  )
}

/**
 * Each reading the form reads from another field, written in once that
 * field's text has stood still (`readingWritten`), and left alone where the
 * text has changed again by the time the reader is ready. The reader is loaded the
 * first time there is a text to read; a survey with no model, or one that
 * cannot be loaded, leaves the readings to be typed.
 */
const createReadings = (config: SurveyConfig, draft: () => Draft, setValue: (key: string, value: DraftValue) => void): void => {
  const model = config.readingModel
  if (model === undefined) return
  const asText = (value: DraftValue | undefined): string => (typeof value === "string" ? value : "")
  const textOf = (key: string): string => asText(draft().values[key])
  const listedOf = (key: string): string => asText(config.schema.fields.filter((field) => field.key === key).map((field) => listedValue(draft(), field))[0])
  config.schema.fields.forEach((field) => {
    const from = field.kind.type === "kana" ? field.kind.readsFrom : undefined
    if (from === undefined) return
    const settled = createDebounced(() => textOf(from))
    const [writtenBefore, setWrittenBefore] = createSignal<string | undefined>(undefined)
    createEffect(
      on(
        settled,
        (text) => {
          if (text.trim() === "") return
          void loadReader(model).then((reader) => {
            if (!reader.ok) return console.warn(reader.error)
            if (textOf(from) !== text) return
            const listed = { text: listedOf(from), reading: listedOf(field.key) }
            const written = readingWritten(readingFor(text, listed, reader.value), textOf(field.key), writtenBefore(), listed.reading)
            if (written === undefined) return
            setWrittenBefore(written)
            setValue(field.key, written)
          })
        },
        { defer: true },
      ),
    )
  })
}

const PositionRow = (props: { readonly config: SurveyConfig; readonly draft: Draft; readonly onPlace: () => void }): JSX.Element => {
  const words = props.config.words
  return (
    <FieldBox label={words.position}>
      <Show
        when={props.draft.position}
        fallback={
          <Button tone="primary" onClick={() => props.onPlace()}>
            {words.ui.placeOnMap}
          </Button>
        }
      >
        {(position) => (
          <div class="flex items-center justify-between gap-2 rounded-md bg-surface-3 px-3 py-2">
            <span class="text-sm text-text-primary">
              {position().latitude.toFixed(6)}, {position().longitude.toFixed(6)}
              <span class="ml-2 text-xs text-text-muted">{position().method === "gps" ? words.gps : words.pin}</span>
            </span>
            <button type="button" class="text-sm text-accent" onClick={() => props.onPlace()}>
              {words.ui.placeAgain}
            </button>
          </div>
        )}
      </Show>
    </FieldBox>
  )
}

const SourceFields = (props: { readonly config: SurveyConfig; readonly source: Source; readonly onChange: (source: Source) => void }): JSX.Element => {
  const words = props.config.words
  const options: readonly { readonly source: Source; readonly label: string }[] = [
    { source: { kind: "on-site" }, label: words.sources.onSite },
    { source: { kind: "publication" }, label: words.sources.publication },
    { source: { kind: "other" }, label: words.sources.other },
  ]
  return (
    <fieldset class="flex flex-col gap-2">
      <legend class="mb-1 text-xs font-semibold text-text-secondary">{words.ui.howKnown}</legend>
      <For each={options}>
        {(option) => (
          <label class="flex items-center gap-2 text-sm text-text-primary">
            <input type="radio" name="source" class="accent-accent" checked={props.source.kind === option.source.kind} onChange={() => props.onChange(option.source)} />
            {option.label}
          </label>
        )}
      </For>
      <p class="text-xs text-text-muted">{words.sourceHint}</p>
    </fieldset>
  )
}

/**
 * What is asked in place of sending a new thing that may be a listed one:
 * each it may be, to say it is that one, and one answer that it is none.
 */
const AlikeAsked = (props: {
  readonly config: SurveyConfig
  readonly subjects: readonly ListedSubject[]
  readonly onSame: (subject: ListedSubject) => void
  readonly onApart: () => void
}): JSX.Element => {
  const words = props.config.words.ui
  return (
    <div class="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-3" role="alert">
      <p class="text-sm font-semibold text-text-primary">{words.alike}</p>
      <For each={props.subjects}>
        {(subject) => (
          <div class="flex flex-col gap-1.5">
            <span class="text-sm font-semibold text-text-primary">{subject.name}</span>
            <span class="text-xs text-text-muted">{props.config.summarize(subject)}</span>
            <Button tone="primary" onClick={() => props.onSame(subject)}>
              {words.alikeYes}
            </Button>
          </div>
        )}
      </For>
      <Button onClick={() => props.onApart()}>{words.alikeNo}</Button>
    </div>
  )
}

/**
 * The form a report is written in, whatever it reports: the fields its kind
 * needs, a position when it places something, how it was learned, the day,
 * and the two consents.
 */
export const ComposePanel = (props: {
  readonly config: SurveyConfig
  /** What each field offers, as far as it has been read. */
  readonly offers: Offers
  readonly draft: Draft
  readonly sending: Sending
  readonly today: string
  readonly onChange: (draft: Draft) => void
  readonly onPlace: () => void
  readonly onTurnstile: (token: string | undefined) => void
  readonly onSend: () => void
  readonly onSame: (subject: ListedSubject) => void
  readonly onApart: (subjects: readonly ListedSubject[]) => void
}): JSX.Element => {
  const words = props.config.words
  const set = (patch: Partial<Draft>): void => props.onChange({ ...props.draft, ...patch })
  const setValue = (key: string, value: DraftValue): void => set({ values: { ...props.draft.values, [key]: value } })
  createReadings(props.config, () => props.draft, setValue)
  const kind = createMemo(() => props.draft.kind)
  const reach = createMemo(() => props.draft.reach)
  const parts = createMemo(() => formParts(props.config, kind(), reach()))
  const holdsRest = createMemo(() => {
    const subject = props.draft.subject
    return props.draft.kind === "locate" && subject !== undefined && saysSomething(props.config.schema, restOf(props.config.schema, props.draft, subject))
  })
  return (
    <form
      class="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (props.sending.type !== "asking") props.onSend()
      }}
    >
      <div>
        <h2 class="text-lg font-bold text-text-primary">{words.observations[props.draft.kind]}</h2>
        <Show when={props.draft.subject}>{(subject) => <p class="text-sm text-text-secondary">{subject().name}</p>}</Show>
        <For each={identifyingFields(props.config, props.draft.kind, props.draft.reach)}>{(field) => <Show when={listedText(props.draft, field)}>{(text) => <p class="text-sm text-text-secondary">{text()}</p>}</Show>}</For>
      </div>

      <Show when={props.draft.kind === "locate" || props.draft.kind === "correct"}>
        <PositionRow config={props.config} draft={props.draft} onPlace={props.onPlace} />
      </Show>

      <Show when={holdsRest()}>
        <p class="rounded-md bg-surface-3 px-3 py-2 text-sm text-warning">{words.ui.restLater}</p>
      </Show>

      <For each={parts()}>
        {(part) => (
          <Show
            when={part.type === "field" ? part.field : undefined}
            fallback={
              <Show when={part.type === "asked" ? part : undefined}>
                {(group) => <AskedGroup fields={group().fields} words={props.config.schema.asks?.[group().ask] ?? { ask: "", away: "" }} draft={props.draft} offers={props.offers} optional={words.ui.optional} setValue={setValue} />}
              </Show>
            }
          >
            {(field) => (
              <Show
                when={rowsOf(field())}
                fallback={
                  <LabelledInput kind={field().kind} label={labelOf(field(), props.draft, words.ui.optional)} hint={field().hint}>
                    <FieldInput field={field()} value={props.draft.values[field().key]} offers={props.offers[field().key]} onChange={(value) => setValue(field().key, value)} />
                  </LabelledInput>
                }
              >
                {(kind) => (
                  <TableWithBeside
                    field={field()}
                    kind={kind()}
                    beside={fieldsFor(props.config, props.draft.kind, props.draft.reach).filter((other) => other.tuckedBeside?.field === field().key)}
                    draft={props.draft}
                    words={words}
                    offers={props.offers}
                    setValue={setValue}
                  />
                )}
              </Show>
            )}
          </Show>
        )}
      </For>

      <Show when={props.draft.kind === "add"}>
        <PositionRow config={props.config} draft={props.draft} onPlace={props.onPlace} />
      </Show>
      <Show when={props.draft.kind === "gone"}>
        <p class="text-sm text-text-secondary">{words.ui.goneGuide}</p>
        <FieldBox label={`${words.goneOn}${words.ui.optional}`} hint={words.ui.goneOnHint}>
          <TextInput type="date" max={props.draft.observedOn} value={props.draft.goneOn} onInput={(event) => set({ goneOn: event.currentTarget.value })} />
        </FieldBox>
      </Show>

      <SourceFields config={props.config} source={props.draft.source} onChange={(source) => set({ source })} />

      <FieldBox label={words.observedOn}>
        <TextInput type="date" max={dayAfter(props.today, props.config.schema.observedAhead ?? 0)} value={props.draft.observedOn} onInput={(event) => set({ observedOn: event.currentTarget.value })} />
      </FieldBox>

      <div class="flex flex-col gap-2 rounded-md border border-border p-3">
        <Check checked={props.draft.cc0} onChange={(cc0) => set({ cc0 })}>
          {words.consentCc0}
        </Check>
        <Check checked={props.draft.notCopied} onChange={(notCopied) => set({ notCopied })}>
          {words.consentNotCopied}
        </Check>
      </div>

      <Show when={props.config.turnstileKey}>{(key) => <Turnstile siteKey={key()} onToken={props.onTurnstile} />}</Show>

      <Show when={props.sending.type === "failed" ? props.sending : undefined}>
        {(failed) => (
          <div class="rounded-md bg-surface-3 px-3 py-2 text-sm text-negative" role="alert">
            <p class="font-semibold">{failed().message}</p>
            <ul class="mt-1 list-disc pl-5">
              <For each={failed().problems}>{(problem) => <li>{problemText(problem, props.config.schema, words)}</li>}</For>
            </ul>
          </div>
        )}
      </Show>

      <Show
        when={props.sending.type === "asking" ? props.sending : undefined}
        fallback={
          <Button type="submit" tone="primary" disabled={props.sending.type === "sending"}>
            {props.sending.type === "sending" ? words.ui.sending : words.ui.send}
          </Button>
        }
      >
        {(asking) => <AlikeAsked config={props.config} subjects={asking().subjects} onSame={props.onSame} onApart={() => props.onApart(asking().subjects)} />}
      </Show>
    </form>
  )
}
