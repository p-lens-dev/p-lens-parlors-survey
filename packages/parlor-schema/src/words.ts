import { japanese, type Words } from "open-location-survey-kit"

/** The survey's words, where a parlor's reports are called by what people tell of a parlor. */
export const parlorWords: Words = {
  ...japanese,
  observations: { ...japanese.observations, amend: "料金と交換率を知らせる", gone: "閉店を知らせる" },
}
