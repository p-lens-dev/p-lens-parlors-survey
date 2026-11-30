import { Show, type JSX } from "solid-js"

import type { Words } from "../core/words"
import { Button } from "./controls"

/**
 * What follows a report taken: thanks, where it will shortly be read beside
 * everyone else's, the id it was filed under, and — for a person a caller
 * sent — the way back to it, with what they reported. A position taken
 * leads on to the rest of what can be told of the thing, first of all where
 * the person has typed some of it already.
 */
export const TakenPanel = (props: {
  readonly words: Words
  readonly id: string
  readonly reportsUrl: string
  /** Goes on to the rest, and whether some of it is typed and not sent yet; undefined where there is nothing to go on to. */
  readonly more: { readonly unsent: boolean; readonly tell: () => void } | undefined
  readonly onReturn: (() => void) | undefined
  readonly onAnother: () => void
}): JSX.Element => (
  <div class="flex flex-col gap-4">
    <h2 class="text-lg font-bold text-positive">{props.words.ui.takenTitle}</h2>
    <p class="text-sm text-text-secondary">{props.words.ui.takenBody}</p>
    <a class="self-start text-sm font-semibold text-text-primary underline underline-offset-4 hover:text-positive" href={props.reportsUrl} target="_blank" rel="noreferrer">
      {props.words.ui.takenReports} ↗
    </a>
    <p class="text-xs text-text-muted">
      {props.words.ui.takenId} {props.id}
    </p>
    <Show when={props.more}>
      {(more) => (
        <>
          <Show when={more().unsent}>
            <p class="rounded-md bg-surface-3 px-3 py-2 text-sm text-warning">{props.words.ui.restUnsent}</p>
          </Show>
          <Button tone="invite" onClick={() => more().tell()}>
            {props.words.ui.tellMore}
          </Button>
        </>
      )}
    </Show>
    <Show when={props.onReturn}>
      {(back) => (
        <Button tone="primary" onClick={() => back()()}>
          {props.words.ui.returnToCaller}
        </Button>
      )}
    </Show>
    <Button onClick={() => props.onAnother()}>{props.words.ui.another}</Button>
  </div>
)
