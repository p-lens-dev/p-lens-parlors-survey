import { For, Show, type JSX } from "solid-js"

import type { ListedSubject } from "../core/listed"
import type { ObservationKind } from "../core/schema"
import type { Told } from "../core/told"
import type { SurveyConfig } from "./config"
import { Button, type ButtonTone } from "./controls"
import { reportsOn } from "./place"
import { ToldNone, ToldTable } from "./ToldTable"

/** A link as the list gives it, only when it is a web address: the list is read from elsewhere, and a link is followed by whoever presses it. */
const webAddressOf = (link: string | undefined): string | undefined => (link !== undefined && /^https?:\/\//i.test(link) ? link : undefined)

/** How a report's button looks: what is most wanted of the thing stands out, its position while it has none and the rest of it once it has. */
const toneOf = (kind: ObservationKind, subject: ListedSubject): ButtonTone => {
  switch (kind) {
    case "locate":
      return "primary"
    case "amend":
      return subject.position === undefined ? "secondary" : "invite"
    case "gone":
      return "danger"
    case "add":
    case "correct":
      return "secondary"
  }
}

/**
 * The report that tells what the panel shows nothing of yet: only of a
 * thing with a position, as one without asks first of all for where it is.
 */
const tellsWhatIsMissing = (config: SurveyConfig, subject: ListedSubject, told: Told | undefined): ObservationKind | undefined =>
  config.told === undefined || told !== undefined || subject.position === undefined ? undefined : config.told.kinds.find((kind) => reportsOn(subject, config.schema).includes(kind))

/** A listed thing, and what can be told about it. */
export const SubjectPanel = (props: {
  readonly config: SurveyConfig
  readonly subject: ListedSubject
  /** What others have already told of it; none shows nothing. */
  readonly told: Told | undefined
  readonly onReport: (kind: ObservationKind) => void
  /** Shows it on the map, where the map is a screen of its own and the thing has a position. */
  readonly onShowMap: (() => void) | undefined
}): JSX.Element => {
  const words = props.config.words
  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-col gap-1">
        <h2 class="text-lg font-bold text-text-primary">{props.subject.name}</h2>
        <p class="text-sm text-text-secondary">{props.config.summarize(props.subject)}</p>
        <Show when={webAddressOf(props.config.linkOf(props.subject))}>
          {(url) => (
            <a class="text-sm text-accent underline" href={url()} target="_blank" rel="noreferrer">
              {words.ui.officialPage}
            </a>
          )}
        </Show>
        <Show when={props.subject.position === undefined ? undefined : props.config.positionCreditOf(props.subject)}>
          {(nickname) => (
            <p class="break-words text-xs text-text-muted">
              {words.ui.positionCredit}
              {nickname()}
            </p>
          )}
        </Show>
        <Show when={props.subject.position === undefined}>
          <p class="mt-1 rounded-md bg-surface-3 px-3 py-2 text-sm text-warning">{props.subject.approximate === undefined ? words.ui.noPositionYet : words.ui.approximateOnly}</p>
        </Show>
      </div>
      <Show when={props.told}>{(told) => <ToldTable words={words} told={told()} />}</Show>
      <Show when={tellsWhatIsMissing(props.config, props.subject, props.told)}>{(kind) => <ToldNone words={words} onTell={() => props.onReport(kind())} />}</Show>
      <Show when={props.onShowMap}>
        {(showMap) => (
          <Button tone="outline" onClick={() => showMap()()}>
            {words.ui.showOnMap}
          </Button>
        )}
      </Show>
      <div class="flex flex-col gap-2">
        <For each={reportsOn(props.subject, props.config.schema)}>
          {(kind) => (
            <Button tone={toneOf(kind, props.subject)} onClick={() => props.onReport(kind)}>
              {words.observations[kind]}
            </Button>
          )}
        </For>
      </div>
    </div>
  )
}
