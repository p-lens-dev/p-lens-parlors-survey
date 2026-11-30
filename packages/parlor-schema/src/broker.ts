import type { Attributes, AttributeValue, Row, Submission, SurveyRecord, SurveySchema } from "open-location-survey-kit"

import { cornerCalled } from "./corners"
import { PRIZES } from "./parlor"

/**
 * What a player saw special prizes come to at a broker, where it cannot be
 * set down at once: at a parlor new to the list, which has no id to set it
 * down under. It is filed as an issue in p-lens-brokers, by the parlor's
 * name, to be set down once the list has the parlor.
 */
export const brokerSchema: SurveySchema = {
  id: "broker",
  noun: "交換所での観測",
  nameField: "name",
  observations: ["add", "amend"],
  fields: [{ key: "name", label: "店名", kind: { type: "text", maxLength: 30 }, required: true, amendable: false }, PRIZES],
}

const isRows = (value: AttributeValue | undefined): value is readonly Row[] => Array.isArray(value) && value.every((item) => typeof item === "object")

/** A report's provenance without the name it is published under: the broker's side is published unread, where a name would be too. */
const withoutNickname = ({ nickname: _, ...provenance }: Submission["provenance"]): Submission["provenance"] => provenance

/** A prize's row as the parlor's side keeps it: without what the broker paid. */
const withoutYen = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "yen"))

/**
 * A parlor's report divided between its two keepers. What was seen of the
 * broker — the rows of its prizes, each with its sum — goes to
 * p-lens-brokers; everything the parlor itself posts stays, its prizes with
 * what they take and no yen, so no sum is filed with the parlor. The name a
 * report is published under stays with the parlor. A report with no prize is
 * the parlor's whole.
 */
export const divideReport = (submission: Submission): { readonly there: Submission | undefined; readonly here: Submission | undefined } => {
  const observation = submission.observation
  if (observation.kind !== "add" && observation.kind !== "amend") return { there: undefined, here: submission }
  const prizes = observation.attributes["prizes"]
  if (!isRows(prizes) || prizes.length === 0) return { there: undefined, here: submission }
  const kept: Attributes = { ...observation.attributes, prizes: prizes.map(withoutYen) }
  return observation.kind === "add"
    ? {
        here: { ...submission, observation: { ...observation, attributes: kept } },
        there: { provenance: withoutNickname(submission.provenance), observation: { ...observation, attributes: { name: observation.attributes["name"] ?? "", prizes } } },
      }
    : {
        here: { ...submission, observation: { ...observation, attributes: kept } },
        there: { provenance: withoutNickname(submission.provenance), observation: { ...observation, attributes: { prizes } } },
      }
}

/** One prize paid for, as a line of p-lens-brokers' observations: its fields in the order its README gives them. */
const lineOf = (record: SurveyRecord, parlor: string, row: Row): string =>
  JSON.stringify({
    parlor,
    observedOn: record.provenance.observedOn,
    source: record.provenance.source.kind,
    game: cornerCalled(row["corner"])?.game,
    tier: cornerCalled(row["corner"])?.tier,
    prize: row["name"],
    tokens: row["tokens"],
    yen: row["yen"],
    submission: record.id,
    observer: record.provenance.contributor,
  })

/**
 * The broker's part of a report as lines of p-lens-brokers'
 * `observations.jsonl`, a line a prize that was paid for: where, on which
 * day and how it was known, at which corner, what the parlor took for the
 * prize and what the broker paid, under the report's id and the observer's pseudonym. No report is
 * refused for how it was known or for its day: the line says both, and
 * the moment it was taken stands in its id, for whoever reads the lines to
 * choose which to trust. None for a part about a
 * parlor the list does not have yet.
 */
export const observationLines = (record: SurveyRecord): readonly string[] => {
  const observation = record.observation
  if (observation.kind !== "amend") return []
  const prizes = observation.attributes["prizes"]
  const paid = (isRows(prizes) ? prizes : []).filter((row) => cornerCalled(row["corner"]) !== undefined)
  return paid.map((row) => lineOf(record, observation.subject.id, row))
}
