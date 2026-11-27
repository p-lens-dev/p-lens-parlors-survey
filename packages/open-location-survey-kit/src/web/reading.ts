import { Err, type Result } from "../core/result"
import { readerFrom, type Read } from "../reading"

/** The readers loaded, by where their model is: each model is fetched once, the first time a reading is asked of it. */
const loading = new Map<string, Promise<Result<Read, string>>>()

/** A reader of the model at a URL, fetched the first time it is asked for; one that could not be fetched is fetched again when next asked. */
export const loadReader = (url: string): Promise<Result<Read, string>> => {
  const held = loading.get(url)
  if (held !== undefined) return held
  const started = fetch(url)
    .then((response) => (response.ok ? response.arrayBuffer().then((buffer) => readerFrom(new Uint8Array(buffer))) : Err(`the reading model at ${url} answered ${String(response.status)}`)))
    .catch((error: unknown) => Err(`the reading model at ${url} could not be fetched: ${String(error)}`))
    .then((result) => {
      if (!result.ok) loading.delete(url)
      return result
    })
  loading.set(url, started)
  return started
}
