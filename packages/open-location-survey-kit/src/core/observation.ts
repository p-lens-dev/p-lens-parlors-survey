import { Err, Ok, type Result } from "./result"
import { isJson, readAttributes, type Attributes, type ObservationKind, type Problem, type SurveySchema } from "./schema"

/**
 * Where a thing is, and how the person found the spot: the device's GPS, or a
 * pin placed on a named basemap. Only basemaps whose terms let what is placed
 * on them be used freely are offered, so the record says which one it was.
 */
export interface Position {
  readonly latitude: number
  readonly longitude: number
  readonly method: "gps" | "pin"
  /** The basemap a pin was placed on; none for GPS. */
  readonly basemap: string | undefined
}

/** Where a report puts what it is about; nothing for one that places nothing. */
export const placedBy = (observation: Observation): Position | undefined => ("position" in observation ? observation.position : undefined)

/** A thing already on the list, as a report names it. */
export interface SubjectRef {
  readonly id: string
  readonly name: string
}

/**
 * What a person reports: a thing missing from the list, where a listed thing
 * is, that the list has a listed thing's position or what it is known by
 * wrong, that a listed thing is gone — and since which day, YYYY-MM-DD, where
 * the person knows — or a correction to the rest of it. A
 * report states a fact about the world; turning it into map data is left to
 * mappers. A `correct` stands against what the list already says, and is a
 * kind of its own so that nothing that takes in a first position takes it in.
 */
export type Observation =
  | { readonly kind: "add"; readonly attributes: Attributes; readonly position: Position | undefined }
  | { readonly kind: "locate"; readonly subject: SubjectRef; readonly position: Position }
  | { readonly kind: "correct"; readonly subject: SubjectRef; readonly position: Position | undefined; readonly attributes: Attributes }
  | { readonly kind: "gone"; readonly subject: SubjectRef; readonly goneOn?: string }
  | { readonly kind: "amend"; readonly subject: SubjectRef; readonly attributes: Attributes }

/**
 * How the person knows. Only first-hand knowledge or what the thing's own
 * operator publishes is taken: never a map service or another database.
 */
export type Source =
  | { readonly kind: "on-site" }
  | { readonly kind: "publication" }
  | { readonly kind: "other" }

/** Where a report comes from: how it was learned, when, and by whom as a pseudonym and, where they wrote one, under a name of their choosing. */
export interface Provenance {
  readonly source: Source
  /** The day the person saw it, YYYY-MM-DD. */
  readonly observedOn: string
  /** A UUID the contributor's device made, for itself or, where the report has a nickname, for that report alone: a pseudonym, never a person. */
  readonly contributor: string
  /** The name the person chose to have the report published under, as they wrote it; anyone may write any, and it tells nobody apart. */
  readonly nickname?: string
}

export interface Submission {
  readonly observation: Observation
  readonly provenance: Provenance
}

/** A submission with what is sent beside it and not kept: the consents, a Turnstile token and what the person has answered. */
export interface Envelope {
  readonly submission: Submission
  readonly turnstile: string | undefined
  /** The ids of the listed things the person has said a new one is not; undefined from a page that cannot ask, opened before the survey did. */
  readonly apartFrom: readonly string[] | undefined
}

/** What the server is told about the survey it judges for, beyond the schema. */
export interface Judging {
  readonly schema: SurveySchema
  /** The basemaps a pin may be placed on, by id. */
  readonly basemaps: readonly string[]
  /** Today, YYYY-MM-DD. */
  readonly today: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const LONGEST_REF = 300
const LONGEST_NICKNAME = 12
const OLDEST_OBSERVATION_DAYS = 366

/**
 * How far past the server's today a day may be. The server's today is the
 * day in UTC, and the person's is the day where they stand: east of
 * Greenwich it is already tomorrow for the hours before UTC catches up, nine
 * of them in Japan. A day one ahead is therefore today for somebody, and only
 * a day further off than that is in the future for everyone.
 */
const DAYS_AHEAD_OF_UTC = 1
const DEGREE_PRECISION = 1e7

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

/** Text on one line with nothing unprintable in it: what is published as it was sent has no line break or control character to end a line, a cell or a title with. */
const isOneLine = (text: string): boolean => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)

const roundedDegrees = (value: number): number => Math.round(value * DEGREE_PRECISION) / DEGREE_PRECISION

const isOnEarth = (latitude: number, longitude: number): boolean => Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180

const positionOf = (value: unknown, basemaps: readonly string[]): Result<Position, Problem> => {
  if (!isJson(value)) return Err({ field: "position", reason: "required" })
  const { latitude, longitude, method } = value
  const basemap = textOf(value["basemap"])
  if (typeof latitude !== "number" || typeof longitude !== "number" || !isOnEarth(latitude, longitude)) return Err({ field: "position", reason: "invalid" })
  if (method === "gps") return Ok({ latitude: roundedDegrees(latitude), longitude: roundedDegrees(longitude), method, basemap: undefined })
  if (method === "pin" && basemaps.includes(basemap)) return Ok({ latitude: roundedDegrees(latitude), longitude: roundedDegrees(longitude), method, basemap })
  return Err({ field: "position", reason: method === "pin" ? "basemap" : "invalid" })
}

const subjectOf = (value: unknown): Result<SubjectRef, Problem> => {
  const given = isJson(value) ? value : {}
  const id = textOf(given["id"])
  const name = textOf(given["name"])
  return id !== "" && name !== "" && id.length <= LONGEST_REF && [...name].length <= LONGEST_REF && isOneLine(id) && isOneLine(name) ? Ok({ id, name }) : Err({ field: "subject", reason: "required" })
}

const sourceOf = (value: unknown): Result<Source, Problem> => {
  if (!isJson(value)) return Err({ field: "source", reason: "required" })
  switch (value["kind"]) {
    case "on-site":
      return Ok({ kind: "on-site" })
    case "publication":
      return Ok({ kind: "publication" })
    case "other":
      return Ok({ kind: "other" })
    default:
      return Err({ field: "source", reason: "required" })
  }
}

const daysBetween = (earlier: string, later: string): number => (Date.parse(later) - Date.parse(earlier)) / 86_400_000

const observedOnOf = (value: unknown, today: string, ahead: number): Result<string, Problem> => {
  const day = textOf(value)
  if (day === "") return Err({ field: "observedOn", reason: "required" })
  const gap = DAY.test(day) && !Number.isNaN(Date.parse(day)) ? daysBetween(day, today) : Number.NaN
  return gap >= -(DAYS_AHEAD_OF_UTC + ahead) && gap <= OLDEST_OBSERVATION_DAYS ? Ok(day) : Err({ field: "observedOn", reason: "invalid" })
}

/** Whether a text is a day there is, YYYY-MM-DD. */
const isDay = (text: string): boolean => DAY.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().slice(0, 10) === text

/** The day a thing has been gone since, where one is given: however long ago. */
const goneOnOf = (value: unknown): Result<string | undefined, Problem> => {
  const day = textOf(value)
  if (day === "") return Ok(undefined)
  return isDay(day) ? Ok(day) : Err({ field: "goneOn", reason: "invalid" })
}

/** What a report says of days that cannot both be: a thing gone later than it was seen gone. */
const daysAgree = (observation: Observation, observedOn: string): Result<void, Problem> =>
  observation.kind === "gone" && observation.goneOn !== undefined && observation.goneOn > observedOn ? Err({ field: "goneOn", reason: "invalid" }) : Ok(undefined)

const contributorOf = (value: unknown): Result<string, Problem> => (UUID.test(textOf(value)) ? Ok(textOf(value)) : Err({ field: "contributor", reason: "invalid" }))

/** The name a report is published under, where one is written. */
const nicknameOf = (value: unknown): Result<string | undefined, Problem> => {
  const nickname = textOf(value)
  if (nickname === "") return Ok(undefined)
  if (!isOneLine(nickname)) return Err({ field: "nickname", reason: "invalid" })
  return [...nickname].length <= LONGEST_NICKNAME ? Ok(nickname) : Err({ field: "nickname", reason: "too-long" })
}

const apartFromOf = (value: unknown): readonly string[] | undefined => (Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : undefined)

const failures = (results: readonly Result<unknown, Problem>[]): readonly Problem[] => results.flatMap((result) => (result.ok ? [] : [result.error]))

const kindOf = (value: unknown, schema: SurveySchema): ObservationKind | undefined =>
  schema.observations.find((kind) => kind === value)

/** Where a new thing is, as its survey asks: given and read, or not given where the survey leaves it to a report of where it is. */
const addPositionOf = (value: unknown, judging: Judging): Result<Position | undefined, Problem> => {
  if (judging.schema.addPosition !== "later") return positionOf(value, judging.basemaps)
  return value === undefined ? Ok(undefined) : Err({ field: "position", reason: "not-allowed" })
}

const observationOf = (value: unknown, judging: Judging): Result<Observation, readonly Problem[]> => {
  const given = isJson(value) ? value : {}
  const kind = kindOf(given["kind"], judging.schema)
  switch (kind) {
    case "add": {
      const attributes = readAttributes(judging.schema, given["attributes"], "add")
      const position = addPositionOf(given["position"], judging)
      if (attributes.ok && position.ok) return Ok({ kind, attributes: attributes.value, position: position.value })
      return Err([...(attributes.ok ? [] : attributes.error), ...failures([position])])
    }
    case "locate": {
      const subject = subjectOf(given["subject"])
      const position = positionOf(given["position"], judging.basemaps)
      return subject.ok && position.ok ? Ok({ kind, subject: subject.value, position: position.value }) : Err(failures([subject, position]))
    }
    case "correct": {
      const subject = subjectOf(given["subject"])
      const position = given["position"] === undefined ? Ok(undefined) : positionOf(given["position"], judging.basemaps)
      const saysNothing = !isJson(given["attributes"]) || Object.keys(given["attributes"]).length === 0
      const attributes: Result<Attributes, readonly Problem[]> = saysNothing && given["position"] !== undefined ? Ok({}) : readAttributes(judging.schema, given["attributes"], "correct")
      if (subject.ok && position.ok && attributes.ok) return Ok({ kind, subject: subject.value, position: position.value, attributes: attributes.value })
      return Err([...failures([subject, position]), ...(attributes.ok ? [] : attributes.error)])
    }
    case "gone": {
      const subject = subjectOf(given["subject"])
      const goneOn = goneOnOf(given["goneOn"])
      return subject.ok && goneOn.ok ? Ok({ kind, subject: subject.value, ...(goneOn.value === undefined ? {} : { goneOn: goneOn.value }) }) : Err(failures([subject, goneOn]))
    }
    case "amend": {
      const subject = subjectOf(given["subject"])
      const attributes = readAttributes(judging.schema, given["attributes"], "amend")
      if (subject.ok && attributes.ok) return Ok({ kind, subject: subject.value, attributes: attributes.value })
      return Err([...failures([subject]), ...(attributes.ok ? [] : attributes.error)])
    }
    case undefined:
      return Err([{ field: "kind", reason: "not-allowed" }])
  }
}

/**
 * A submission as sent, judged whole: every problem, or the submission as the
 * survey takes it. Nothing is taken on trust, and both consents must be given:
 * that the report is CC0, and that it was not copied from a map service or
 * another database.
 */
export const readEnvelope = (body: unknown, judging: Judging): Result<Envelope, readonly Problem[]> => {
  const value = isJson(body) ? body : {}
  const sent = isJson(value["submission"]) ? value["submission"] : {}
  const provenance = isJson(sent["provenance"]) ? sent["provenance"] : {}
  const consent = isJson(value["consent"]) ? value["consent"] : {}
  const observation = observationOf(sent["observation"], judging)
  const source = sourceOf(provenance["source"])
  const observedOn = observedOnOf(provenance["observedOn"], judging.today, judging.schema.observedAhead ?? 0)
  const contributor = contributorOf(provenance["contributor"])
  const nickname = nicknameOf(provenance["nickname"])
  const consented = consent["cc0"] === true && consent["notCopied"] === true
  const days = observation.ok && observedOn.ok ? daysAgree(observation.value, observedOn.value) : Ok(undefined)
  if (observation.ok && source.ok && observedOn.ok && contributor.ok && nickname.ok && consented && days.ok) {
    const turnstile = textOf(value["turnstile"])
    return Ok({
      submission: {
        observation: observation.value,
        provenance: { source: source.value, observedOn: observedOn.value, contributor: contributor.value, ...(nickname.value === undefined ? {} : { nickname: nickname.value }) },
      },
      turnstile: turnstile === "" ? undefined : turnstile,
      apartFrom: apartFromOf(value["apartFrom"]),
    })
  }
  return Err([...(observation.ok ? [] : observation.error), ...failures([source, observedOn, days, contributor, nickname]), ...(consented ? [] : [{ field: "consent", reason: "required" }])])
}
