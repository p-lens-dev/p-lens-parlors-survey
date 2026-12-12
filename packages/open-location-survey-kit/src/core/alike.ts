import { metresBetween } from "./distance"
import type { ListedSubject } from "./listed"
import type { Observation } from "./observation"
import type { SurveySchema } from "./schema"

/**
 * The listed things a new one may be, the nearest first and those with no
 * position last, or, of a new one told with no position, as the list has them: those that stand within the distance its schema gives, and
 * those the schema says are in one place by what is written of them. None
 * for a report of anything else, or in a survey whose schema does not say.
 * Two things may stand in one place, so a report is never refused for this:
 * the person is asked.
 */
export const alikeOf = (observation: Observation, schema: SurveySchema, listed: readonly ListedSubject[]): readonly ListedSubject[] => {
  const alike = schema.alike
  if (alike === undefined || observation.kind !== "add") return []
  const added = observation.position
  const metresTo = (subject: ListedSubject): number => (added === undefined || subject.position === undefined ? Number.POSITIVE_INFINITY : metresBetween(added, subject.position))
  return listed
    .map((subject) => ({ subject, metres: metresTo(subject) }))
    .filter(({ subject, metres }) => metres <= alike.withinMetres || alike.samePlace?.(observation.attributes, subject.attributes) === true)
    .toSorted((left, right) => (left.metres === right.metres ? 0 : left.metres - right.metres))
    .map(({ subject }) => subject)
}
