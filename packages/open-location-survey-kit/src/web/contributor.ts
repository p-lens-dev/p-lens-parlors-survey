import { uuidv7 } from "../core/uuidv7"

const KEY = "open-location-survey-kit:contributor"

const stored = (): string | undefined => {
  try {
    return localStorage.getItem(KEY) ?? undefined
  } catch {
    return undefined
  }
}

const keep = (id: string): void => {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    return
  }
}

/**
 * This device's pseudonym as a contributor: a UUID it makes for itself and
 * keeps, so its reports can be told apart without knowing who sent them.
 * Where the browser keeps nothing, each visit is a new pseudonym.
 */
const contributorId = (): string => {
  const known = stored()
  if (known !== undefined) return known
  const made = crypto.randomUUID()
  keep(made)
  return made
}

/**
 * The pseudonym a report is sent under: the device's own, or, where the
 * person wrote a nickname, one made for that report alone. A nickname beside the
 * device's pseudonym would name whoever sent all its other reports, those
 * sent without one too.
 */
export const contributorFor = (nickname: string): string => (nickname.trim() === "" ? contributorId() : uuidv7(Date.now(), crypto.getRandomValues(new Uint8Array(16))))
