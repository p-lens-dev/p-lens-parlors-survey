import { isOnEarth, jsonOf, type ListedSubject } from "./listed"
import { isJson } from "./schema"

/** Whether a line of where things are about still holds for the thing it is of. */
export type ApproximateStands = (subject: ListedSubject, line: Readonly<Record<string, unknown>>) => boolean

/**
 * Listed things with no position, each with about where it is, from JSONL of
 * `{"id", "lat", "lon", …}`: a line that is not one, or no longer holds for
 * its thing, is passed over. What has a position is left as it is.
 */
export const withApproximate = (subjects: readonly ListedSubject[], text: string, stands: ApproximateStands): readonly ListedSubject[] => {
  const lines = new Map(
    text.split(/\r?\n/).flatMap((line) => {
      const value = line.trim() === "" ? undefined : jsonOf(line)
      return isJson(value) && typeof value["id"] === "string" ? [[value["id"], value] as const] : []
    }),
  )
  return subjects.map((subject) => {
    const line = subject.position === undefined ? lines.get(subject.id) : undefined
    if (line === undefined || !isOnEarth(line["lat"], line["lon"]) || !stands(subject, line)) return subject
    return { ...subject, approximate: { latitude: line["lat"], longitude: Number(line["lon"]) } }
  })
}
