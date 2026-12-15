import { createSignal, For, Show, type JSX } from "solid-js"

import type { Told } from "../core/told"
import type { Words } from "../core/words"

/**
 * What others have already told of a thing, laid out whole: on the thing's
 * own panel, and above a report's form, so the person sees it before typing.
 * Where the survey knows the day each was told, a small switch at its top
 * right turns the cells to those days and back, the rows and their heads
 * left as they are.
 */
/**
 * Where nothing is told of a thing yet: the same heading, saying so, and a
 * way to tell it right there, for whoever sees the gap and knows.
 */
export const ToldNone = (props: { readonly words: Words; readonly onTell: () => void }): JSX.Element => (
  <section class="flex flex-col gap-1.5 rounded-md bg-surface-3 px-3 py-2" aria-label={props.words.ui.told}>
    <h3 class="text-xs font-semibold text-text-secondary">{props.words.ui.told}</h3>
    <p class="text-sm text-text-primary">{props.words.ui.toldNone}</p>
    <button type="button" class="self-start text-sm text-accent underline underline-offset-2" onClick={() => props.onTell()}>
      {props.words.ui.toldInvite}
    </button>
  </section>
)

export const ToldTable = (props: { readonly words: Words; readonly told: Told }): JSX.Element => {
  const [showing, setShowing] = createSignal<"values" | "days">("values")
  const rows = (): readonly (readonly string[])[] => (showing() === "days" ? (props.told.days ?? props.told.rows) : props.told.rows)
  return (
  <section class="flex flex-col gap-1.5 rounded-md bg-surface-3 px-3 py-2" aria-label={props.words.ui.told}>
    <div class="flex items-baseline justify-between gap-2">
      <h3 class="text-xs font-semibold text-text-secondary">{props.words.ui.told}</h3>
      <Show when={props.told.days !== undefined}>
        <button
          type="button"
          class="shrink-0 text-xs text-text-muted underline underline-offset-2 hover:text-text-primary"
          aria-pressed={showing() === "days"}
          onClick={() => setShowing((was) => (was === "days" ? "values" : "days"))}
        >
          {showing() === "days" ? props.words.ui.toldValues : props.words.ui.toldDays}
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
