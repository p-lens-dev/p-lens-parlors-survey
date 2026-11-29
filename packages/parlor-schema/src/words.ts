import { japanese, type Words } from "open-location-survey-kit"

/** The survey's words, where a parlor's reports are called by what people tell of a parlor. */
export const parlorWords: Words = {
  ...japanese,
  observations: { ...japanese.observations, correct: "住所や座標の間違い報告", amend: "料金と交換率を知らせる", gone: "閉店を知らせる" },
  goneOn: "閉店日",
  sentences: { ...japanese.sentences, "goneOn:invalid": "閉店日は確認した日までの日付にしてください" },
  parts: { ...japanese.parts, goneOn: "閉店日" },
}
