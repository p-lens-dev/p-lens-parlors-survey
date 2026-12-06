import type { ObservationKind } from "../core/schema"
import type { Told } from "../core/told"
import { fileText } from "./list"

/** A file published beside the list, or by another dataset, that says more of the things the list holds. */
export interface ToldFile {
  /** Where the file is published, ending in a slash. */
  readonly base: string | undefined
  readonly file: string
}

/**
 * What others have already told of things, shown at the top of a report
 * that tells more of one, so a person sees what is known before typing it
 * again. The survey reads its own files into it: the kit only fetches them
 * and shows what comes back.
 */
export interface ToldSource {
  readonly files: readonly ToldFile[]
  /** The kinds of report it is shown at the top of. */
  readonly kinds: readonly ObservationKind[]
  /** What the files say of each thing, by its id, on the day given: a file that cannot be read comes as empty text. */
  readonly read: (texts: readonly string[], today: string) => ReadonlyMap<string, Told>
}

/** What a source says, read once. Nothing where there is no source, and a file that cannot be read says nothing. */
export const readTold = async (source: ToldSource | undefined, today: string): Promise<ReadonlyMap<string, Told>> => {
  if (source === undefined) return new Map()
  const texts = await Promise.all(source.files.map(async (file) => (file.base === undefined || file.base.trim() === "" ? "" : ((read) => (read.ok ? read.value : ""))(await fileText(file.base, file.file)))))
  return source.read(texts, today)
}
