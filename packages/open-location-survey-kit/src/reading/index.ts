import { Ok, type Result } from "../core/result"
import { decodeModel } from "./format"
import { readerOf, type Read } from "./read"

export type { Read } from "./read"

/** A reader from a model's bytes, or what is wrong with them. */
export const readerFrom = (bytes: Uint8Array): Result<Read, string> => {
  const model = decodeModel(bytes)
  return model.ok ? Ok(readerOf(model.value)) : model
}
