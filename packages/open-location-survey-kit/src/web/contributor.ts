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
 * person wrote a nickname, one made for that report alone. A nickname beside
 * the device's pseudonym would name whoever sent all its other reports, those
 * sent without one too.
 *
 * The one made is a UUIDv7 of the moment, with the SHA-256 of the nickname
 * where its 74 random bits would be. The nickname cannot be read back from
 * it, but a nickname can be held against it; and since the moment is another
 * for each report, reports under one nickname still have each their own.
 */
export const contributorFor = async (nickname: string, now: number): Promise<string> => {
  const name = nickname.trim()
  return name === "" ? contributorId() : uuidv7(now, new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name))))
}
