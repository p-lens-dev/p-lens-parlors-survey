import { createEffect, createMemo, createSignal, For, Index, Match, on, Show, splitProps, Switch, type JSX } from "solid-js"

import type { ListedSubject } from "../core/listed"
import type { Told } from "../core/told"
import type { Source } from "../core/observation"
import { problemText } from "../core/problem-text"
import { columnAsked, columnPlaceholder, columnUnit, kindUnit, tuckAdd, type Column, type Field, type ObservationKind, type Problem } from "../core/schema"
import type { SurveyConfig } from "./config"
import { Button, Check, CloseButton, FieldBox, FieldGroup, inputClass, TextInput } from "./controls"
import { OfferedInput } from "./OfferedInput"
import type { Offers } from "./offered"
import { createDebounced } from "./debounce"
import { asksNames, dayAfter, blankValue, fieldsCorrected, listedValue, needsPosition, newRow, readingFor, readingWritten, restOf, rowAfter, rowSettled, saysSomething, tuckOut, typedColumns, withoutTuck, withTuck, type Draft, type DraftValue, type RowDraft } from "./draft"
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
          <div class="grid grid-cols-[minmax(0,1fr)]">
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
                <span class="pointer-events-none col-start-1 row-start-1 mr-6 self-center overflow-hidden whitespace-nowrap pl-4 text-base text-text-primary" aria-hidden="true">
                  {text()}
                  <span class="text-[0.6875rem]">{note()}</span>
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
              placeholder={text() === unbounded() ? undefined : props.placeholder}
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
const LabelledInput = (props: { readonly kind: Field["kind"]; readonly label: string; readonly note?: string | undefined; readonly hint?: string | undefined; readonly children: JSX.Element }): JSX.Element => (
  <Show when={isUnbounded(props.kind)} fallback={<FieldBox label={props.label} note={props.note} hint={props.hint}>{props.children}</FieldBox>}>
    <FieldGroup label={props.label} note={props.note} hint={props.hint}>
      {props.children}
    </FieldGroup>
  </Show>
)

type RowsKind = Extract<Field["kind"], { readonly type: "rows" }>

/** A field's kind, where it is a table. */
const rowsOf = (field: Field): RowsKind | undefined => (field.kind.type === "rows" ? field.kind : undefined)

/** One cell of a row under its label, one that takes the whole line, or a number with a box for no bound, across the row. A text that fills other cells says when what it holds has stood still. */
const Cell = (props: { readonly column: Column; readonly row: RowDraft; readonly onChange: (value: string) => void; readonly onSettled: () => void }): JSX.Element => {
  if (props.column.kind.type === "text" && props.column.fills !== undefined) {
    const settled = createDebounced(() => props.row[props.column.key] ?? "")
    createEffect(on(settled, () => props.onSettled(), { defer: true }))
  }
  return (
    <div class={isUnbounded(props.column.kind) || props.column.ownLine === "whole" ? "col-span-2" : ""}>
      <LabelledInput kind={props.column.kind} label={columnAsked(props.column, props.row)} note={props.column.labelNote}>
        <FieldInput field={{ ...props.column, label: columnAsked(props.column, props.row), amendable: false }} value={props.row[props.column.key] ?? ""} placeholder={columnPlaceholder(props.column, props.row)} unit={columnUnit(props.column, props.row)} onChange={(value) => props.onChange(typeof value === "string" ? value : "")} />
      </LabelledInput>
    </div>
  )
}

/**
 * One row's cells two abreast, or one to a line where it takes the whole of
 * it; the columns few rows need are put away behind a small button each
 * group, brought out by it and put away again, emptied, by the ✕ beside
 * them, each to be filled in while it is out.
 */
const RowCells = (props: { readonly columns: readonly Column[]; readonly tucks: RowsKind["tucks"]; readonly row: RowDraft; readonly onChange: (row: RowDraft) => void }): JSX.Element => {
  const settle = (key: string): void => {
    const settled = rowSettled(props.columns, props.row, key)
    if (settled !== props.row) props.onChange(settled)
  }
  const cell = (column: Column): JSX.Element => <Cell column={column} row={props.row} onChange={(value) => props.onChange(rowAfter(props.columns, props.row, column.key, value))} onSettled={() => settle(column.key)} />
  return (
    <>
      <div class="grid grid-cols-2 gap-2">
        <For each={props.columns.filter((column) => column.tucked === undefined)}>{cell}</For>
      </div>
      <For each={Object.entries(props.tucks ?? {})}>
        {([group, words]) => (
          <Show
            when={tuckOut(props.columns, props.row, group)}
            fallback={
              <div>
                <button type="button" class="text-xs text-accent underline underline-offset-2" onClick={() => props.onChange(withTuck(props.columns, props.row, group))}>
                  {tuckAdd(words, props.row)}
                </button>
              </div>
            }
          >
            <div class="flex items-end gap-1">
              <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <For each={props.columns.filter((column) => column.tucked === group)}>{cell}</For>
              </div>
              <CloseButton label={words.away} onClick={() => props.onChange(withoutTuck(props.columns, props.row, group))} />
            </div>
          </Show>
        )}
      </For>
    </>
  )
}

/** A table joined to another as the form shows it: its rows in that table's cards. */
interface JoinedTable {
  readonly field: Field
  readonly kind: RowsKind
  readonly rows: readonly RowDraft[]
  readonly onChange: (rows: readonly RowDraft[]) => void
}

/**
 * A table a person adds rows to, a card a row. Where another table is joined
 * to it, its row is in the same card under a line. A row added holds its columns' initial values. A card but
 * the first is taken away by the ✕ in its corner; one left empty, or holding
 * only what it was added with, is not sent. One more is added below until
 * the table holds as many as it may; what is put away beside the table is
 * brought out from the far end of that line. Rows are kept by where they
 * stand, so typing in a cell rebuilds nothing.
 */
const RowsInput = (props: {
  readonly kind: RowsKind
  readonly rows: readonly RowDraft[]
  readonly joined: JoinedTable | undefined
  readonly addRow: string
  readonly removeRow: string
  readonly aside: JSX.Element
  readonly onChange: (rows: readonly RowDraft[]) => void
}): JSX.Element => {
  const replaced = (rows: readonly RowDraft[], at: number, changed: RowDraft): readonly RowDraft[] => rows.map((row, index) => (index === at ? changed : row))
  const add = (): void => {
    const joined = props.joined
    joined?.onChange([...joined.rows, newRow(typedColumns(joined.field))])
    props.onChange([...props.rows, newRow(props.kind.columns)])
  }
  const remove = (at: number): void => {
    const joined = props.joined
    props.onChange(props.rows.filter((_, index) => index !== at))
    joined?.onChange(joined.rows.filter((_, index) => index !== at))
  }
  return (
    <div class="flex flex-col gap-2">
      <Index each={props.rows}>
        {(row, at) => (
          <div class="relative flex flex-col gap-2 rounded-md border border-border p-2">
            <Show when={at > 0}>
              <div class="absolute right-1 top-1 z-10 flex">
                <CloseButton label={props.removeRow} size="tiny" onClick={() => remove(at)} />
              </div>
            </Show>
            <RowCells columns={props.kind.columns} tucks={props.kind.tucks} row={row()} onChange={(changed) => props.onChange(replaced(props.rows, at, changed))} />
            <Show when={props.joined}>
              {(joined) => {
                const by = (): string => joined().field.joins?.by ?? ""
                return (
                  <>
                    <hr class="mt-2 border-border" />
                    <RowCells
                      columns={typedColumns(joined().field)}
                      tucks={joined().kind.tucks}
                      row={{ ...joined().rows[at], [by()]: row()[by()] ?? "" }}
                      onChange={(changed) => joined().onChange(replaced(joined().rows, at, Object.fromEntries(Object.entries(changed).filter(([key]) => key !== by()))))}
                    />
                  </>
                )
              }}
            </Show>
          </div>
        )}
      </Index>
      <div class="flex flex-wrap items-center gap-2">
        <Show when={props.rows.length < props.kind.maxCount}>
          <Button tone="outline" size="compact" onClick={add}>
            {props.kind.add ?? props.addRow}
          </Button>
        </Show>
        <div class="ml-auto flex gap-2">{props.aside}</div>
      </div>
    </div>
  )
}

/** A field's label as the form shows it: marked when a new thing may leave it out. */
const labelOf = (field: Field, draft: Draft, optional: string, label = field.label): string =>
  `${label}${draft.kind === "add" && !field.required ? optional : ""}`

/** A table under its label, or, where another is joined to it, under what the two are called together and the hint for both. */
const TableFrame = (props: { readonly label: string; readonly hint: string | undefined; readonly together: string | undefined; readonly children: JSX.Element }): JSX.Element => (
  <Show when={props.together} fallback={<FieldGroup label={props.label} hint={props.hint}>{props.children}</FieldGroup>}>
    {(together) => (
      <div class="flex flex-col gap-1.5" role="group" aria-label={together()}>
        <span class="text-sm font-semibold text-text-primary">{together()}</span>
        <Show when={props.hint}>{(hint) => <span class="text-xs text-text-muted">{hint()}</span>}</Show>
        {props.children}
      </div>
    )}
  </Show>
)

/**
 * A table with the fields put away beside it: each brought out by its
 * button facing the table's own, or shown already where it holds
 * something, under the table, and put away again, emptied, by the small
 * ✕ at the end of its label's line.
 */
const TableWithBeside = (props: {
  readonly field: Field
  readonly kind: RowsKind
  readonly joined: Field | undefined
  readonly beside: readonly Field[]
  readonly draft: Draft
  readonly words: SurveyConfig["words"]
  readonly offers: Offers
  readonly setValue: (key: string, value: DraftValue | undefined) => void
}): JSX.Element => {
  const out = (field: Field): boolean => props.draft.values[field.key] !== undefined
  const rowsAt = (key: string): readonly RowDraft[] => ((value) => (typeof value === "object" ? value : []))(props.draft.values[key])
  const label = (): string => labelOf(props.field, props.draft, props.words.ui.optional)
  const together = (): string | undefined => {
    const called = props.joined?.joins?.label
    return called === undefined ? undefined : labelOf(props.field, props.draft, props.words.ui.optional, called)
  }
  const joined = (): JoinedTable | undefined => {
    const field = props.joined
    const kind = field === undefined ? undefined : rowsOf(field)
    if (field === undefined || kind === undefined) return undefined
    return { field, kind, rows: rowsAt(field.key), onChange: (rows) => props.setValue(field.key, rows) }
  }
  return (
    <TableFrame label={label()} hint={props.joined === undefined ? props.field.hint : props.joined.joins?.hint} together={together()}>
      <div class="flex flex-col gap-2">
      <RowsInput
        kind={props.kind}
        rows={rowsAt(props.field.key)}
        joined={joined()}
        addRow={props.words.ui.addRow}
        removeRow={props.words.ui.removeRow}
        aside={
          <For each={props.beside.filter((field) => !out(field))}>
            {(field) => (
              <Button tone="outline" size="compact" onClick={() => props.setValue(field.key, blankValue(field))}>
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
              <CloseButton label={field.tuckedBeside?.away ?? ""} size="small" onClick={() => props.setValue(field.key, undefined)} />
            </div>
            <FieldInput field={field} value={props.draft.values[field.key]} offers={props.offers[field.key]} onChange={(value) => props.setValue(field.key, value)} />
            <Show when={field.hint}>{(hint) => <span class="text-xs text-text-muted">{hint()}</span>}</Show>
          </div>
        )}
      </For>
      </div>
    </TableFrame>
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

/** Whether a field is the reading of a thing's name. */
const readsName = (config: SurveyConfig, field: Field): boolean => field.kind.type === "kana" && field.kind.readsFrom === config.schema.nameField

/**
 * What tells a listed thing apart under its name, in a report that corrects
 * it: the correctable fields asked for only when asked to, in this report or
 * another. Its other names are left out, and so is its name's reading in a
 * report that tells more of it, where the name is not what is at issue.
 */
const identifyingFields = (config: SurveyConfig, kind: ObservationKind, reach: Draft["reach"]): readonly Field[] =>
  kind === "amend" || kind === "correct"
    ? config.schema.fields.filter(
        (field) =>
          field.amendable &&
          !asksNames(config.schema, reach, field) &&
          field.askedInCorrection !== undefined &&
          field.key !== config.schema.nameField &&
          field.key !== config.schema.alsoCalledIn &&
          !(kind === "amend" && readsName(config, field)),
      )
    : []

/** The keys of a table and of the one joined to it: what is put away beside either is put away beside both. */
const tablesOf = (config: SurveyConfig, field: Field): readonly string[] => [field.key, ...config.schema.fields.filter((other) => other.joins?.field === field.key).map((other) => other.key)]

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
  const rest = fieldsFor(config, kind, reach).filter((field) => field.tuckedBeside === undefined && field.joins === undefined && !asked.includes(field))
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
  readonly setValue: (key: string, value: DraftValue | undefined) => void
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
 * What others have already told of the thing, laid out whole above the
 * form, so the person sees it before typing; where the survey knows the day
 * each was told, a small switch at its top right turns the cells to those
 * days and back, the rows and their heads left as they are.
 */
const ToldTable = (props: { readonly words: { readonly title: string; readonly days: string; readonly values: string }; readonly told: Told }): JSX.Element => {
  const [showing, setShowing] = createSignal<"values" | "days">("values")
  const rows = (): readonly (readonly string[])[] => (showing() === "days" ? (props.told.days ?? props.told.rows) : props.told.rows)
  return (
  <section class="flex flex-col gap-1.5 rounded-md bg-surface-3 px-3 py-2" aria-label={props.words.title}>
    <div class="flex items-baseline justify-between gap-2">
      <h3 class="text-xs font-semibold text-text-secondary">{props.words.title}</h3>
      <Show when={props.told.days !== undefined}>
        <button
          type="button"
          class="shrink-0 text-xs text-text-muted underline underline-offset-2 hover:text-text-primary"
          aria-pressed={showing() === "days"}
          onClick={() => setShowing((was) => (was === "days" ? "values" : "days"))}
        >
          {showing() === "days" ? props.words.values : props.words.days}
        </button>
      </Show>
    </div>
    <table class="w-full text-sm text-text-primary">
      <thead>
        <tr>
          <For each={props.told.columns}>{(column) => <th class="py-0.5 pr-3 text-left text-xs font-normal text-text-muted">{column}</th>}</For>
        </tr>
      </thead>
      <tbody>
        <For each={rows()}>
          {(row) => (
            <tr>
              <For each={row}>{(cell) => <td class="py-0.5 pr-3 tabular-nums">{cell}</td>}</For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
    <Show when={props.told.note}>{(note) => <p class="text-xs text-text-muted">{note()}</p>}</Show>
  </section>
  )
}

/**
 * The form a report is written in, whatever it reports: the fields its kind
 * needs, a position when it places something, how it was learned, the day,
 * and the two consents. Until it has the position it needs, what sends it
 * leads to the map instead, and is drawn as a lesser button.
 */
export const ComposePanel = (props: {
  readonly config: SurveyConfig
  /** What each field offers, as far as it has been read. */
  readonly offers: Offers
  /** What others have already told of the thing, where this kind of report shows it. */
  readonly told: Told | undefined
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
  const setValue = (key: string, value: DraftValue | undefined): void => set({ values: { ...props.draft.values, [key]: value } })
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
        <For each={identifyingFields(props.config, props.draft.kind, props.draft.reach)}>
          {(field) => <Show when={listedText(props.draft, field)}>{(text) => <p class="text-sm text-text-secondary">{text()}</p>}</Show>}
        </For>
      </div>

      <Show when={props.told}>{(told) => <ToldTable words={{ title: words.ui.told, days: words.ui.toldDays, values: words.ui.toldValues }} told={told()} />}</Show>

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
                    joined={fieldsFor(props.config, props.draft.kind, props.draft.reach).find((other) => other.joins?.field === field().key)}
                    beside={fieldsFor(props.config, props.draft.kind, props.draft.reach).filter((other) => other.tuckedBeside !== undefined && tablesOf(props.config, field()).includes(other.tuckedBeside.field))}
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

      <Show when={props.draft.kind === "add" && props.config.schema.addPosition !== "later"}>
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

      <FieldBox label={`${words.nickname}${words.ui.optional}`} hint={words.nicknameHint}>
        <TextInput type="text" autocomplete="off" value={props.draft.nickname} onInput={(event) => set({ nickname: event.currentTarget.value })} />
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
          <Button type="submit" tone={needsPosition(props.config.schema, props.draft) ? "outline" : "primary"} disabled={props.sending.type === "sending"}>
            {props.sending.type === "sending" ? words.ui.sending : words.ui.send}
          </Button>
        }
      >
        {(asking) => <AlikeAsked config={props.config} subjects={asking().subjects} onSame={props.onSame} onApart={() => props.onApart(asking().subjects)} />}
      </Show>
    </form>
  )
}
