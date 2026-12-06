import { japanese, type Words } from "open-location-survey-kit"

/** The survey's words, where a parlor's reports are called by what people tell of a parlor. */
export const parlorWords: Words = {
  ...japanese,
  observations: { ...japanese.observations, correct: "住所や座標の間違い報告", amend: "料金と交換率を知らせる", gone: "閉店を知らせる" },
  goneOn: "閉店日",
  ui: {
    ...japanese.ui,
    approximateOnly: "地図の位置は、住所から割り出したおおよそのものです。正確な位置情報がわかっていません。情報提供をお願いします。",
    tellMore: "料金や通称も知らせる",
    restUnsent: "入力した料金や通称などは、まだ送っていません。続けて送ってください。",
    restLater: "この報告で送るのは座標です。入力した料金や通称などは、このあと続けて送れます。",
    alike: "近くに、一覧にある店舗があります。この店ですか？",
    alikeYes: "はい、この店です",
    alikeNo: "違う店です",
    told: "料金と交換率",
    toldDays: "情報提供日を表示",
    toldValues: "料金・交換率を表示",
  },
  sentences: { ...japanese.sentences, "goneOn:invalid": "閉店日は確認した日までの日付にしてください" },
  parts: { ...japanese.parts, goneOn: "閉店日" },
}
