import type { ObservationKind } from "./schema"

/**
 * Every word the kit puts in front of people or into an issue. A survey may
 * pass its own; the schema's nouns and field labels fill the blanks. Nothing
 * else in the kit holds a sentence.
 */
export interface Words {
  readonly observations: Readonly<Record<ObservationKind, string>>
  /** Short labels for issue titles and record tables. */
  readonly observationTags: Readonly<Record<ObservationKind, string>>
  readonly sources: { readonly onSite: string; readonly publication: string; readonly other: string }
  readonly sourceHint: string
  readonly position: string
  readonly gps: string
  readonly pin: string
  readonly observedOn: string
  /** The day a thing has been gone since. */
  readonly goneOn: string
  readonly source: string
  /** The name a person may have their report published under. */
  readonly nickname: string
  /** Under it: how long it may be, and that the report is published under a name only where one is written. */
  readonly nicknameHint: string
  readonly subject: string
  readonly consentCc0: string
  readonly consentNotCopied: string
  readonly consentStatement: string
  readonly osmNoteHeading: string
  readonly reasons: Readonly<Record<string, string>>
  /** Whole sentences for a part and reason that read badly put together, keyed `part:reason`. */
  readonly sentences: Readonly<Record<string, string>>
  readonly parts: Readonly<Record<string, string>>
  readonly ui: {
    readonly search: string
    readonly notFound: string
    readonly waiting: string
    readonly noneWaiting: string
    readonly unplaced: string
    readonly back: string
    readonly close: string
    readonly add: string
    readonly toggleList: string
    readonly about: string
    readonly privacy: string
    readonly licenses: string
    readonly operator: string
    readonly mapAndData: string
    readonly software: string
    readonly licenseText: string
    readonly licenseUnstated: string
    readonly creditsLoading: string
    readonly creditsCollected: string
    readonly showOnMap: string
    readonly here: string
    readonly filter: string
    readonly clearFilter: string
    /** Follows the group field's label where no group is chosen yet. */
    readonly chooseGroup: string
    readonly hereFailed: string
    readonly placeTitle: string
    readonly placeGuide: string
    readonly useGps: string
    readonly locating: string
    readonly gpsFailed: string
    readonly placeHere: string
    readonly placeOnMap: string
    readonly placeAgain: string
    readonly howKnown: string
    readonly send: string
    readonly sending: string
    readonly checkInput: string
    readonly turnstileFailed: string
    readonly tooMany: string
    readonly unavailable: string
    readonly offline: string
    readonly listUnconfigured: string
    readonly listUnreachable: string
    readonly listLoading: string
    readonly takenTitle: string
    readonly takenBody: string
    /** Names the link to where the report just taken can be read, beside everyone else's. */
    readonly takenReports: string
    readonly takenId: string
    readonly another: string
    /** On the way from a position just taken to the rest of what can be told of the thing. */
    readonly tellMore: string
    /** Over it, where the person has already typed some of the rest. */
    readonly restUnsent: string
    /** In the report of a position, where the person has typed more than it holds. */
    readonly restLater: string
    /** Over the listed things a new one may be. */
    readonly alike: string
    readonly alikeYes: string
    readonly alikeNo: string
    /** Over what others have already told of a thing, on its panel and at the top of a report that tells more of it. */
    readonly told: string
    /** At its top right, switching what is told to the day each was told. */
    readonly toldDays: string
    /** There once switched, switching back to what is told. */
    readonly toldValues: string
    /** In its place, on the panel of a thing with a position that nobody has told anything of yet. */
    readonly toldNone: string
    /** Beside that, leading to the report that tells it. */
    readonly toldInvite: string
    /** On the way back to the page that sent the person, once their report is taken. */
    readonly returnToCaller: string
    readonly goneGuide: string
    /** Under the day a thing has been gone since: that it may be left empty. */
    readonly goneOnHint: string
    readonly officialPage: string
    readonly noPositionYet: string
    /** Of a thing shown about where it is, in place of `noPositionYet`. */
    readonly approximateOnly: string
    /** Where a position would be placed just where the map went to be about the thing. */
    readonly placeMoveFirst: string
    /** Where a position would be placed just where the map went to show another thing, and has not been moved from. */
    readonly placeElsewhere: string
    /** Before the nickname of whoever reported where a thing is. */
    readonly positionCredit: string
    readonly optional: string
    readonly addRow: string
    readonly removeRow: string
  }
}

export const japanese: Words = {
  observations: { add: "載っていないものを登録", locate: "座標を知らせる", correct: "名前や座標の間違い報告", gone: "なくなったことを知らせる", amend: "内容を直す" },
  observationTags: { add: "新規", locate: "座標", correct: "訂正", gone: "消滅", amend: "修正" },
  sources: { onSite: "現地で確認した", publication: "運営者の公式サイトで確認した", other: "その他の方法で知った" },
  sourceHint: "Google マップなどの地図サービスや、公式を除くほかのサイト・データベースは出典にできません。",
  position: "座標",
  gps: "端末の GPS",
  pin: "地図でピン",
  observedOn: "確認した日",
  goneOn: "なくなった日",
  source: "出典",
  nickname: "ハンドルネーム",
  nicknameHint: "名前を書いた場合のみ名前付きで公開されます（12字まで）",
  subject: "対象",
  consentCc0: "この投稿を CC0 で提供し、公開データや OpenStreetMap に使われることに同意します",
  consentNotCopied: "地図サービスや他のサイトやデータベースから写していないことに同意しています。",
  consentStatement: "投稿者は CC0 で提供することと、地図サービスや他のサイトやデータベースから写していないことに同意しています。",
  osmNoteHeading: "OpenStreetMap のメモ用",
  reasons: {
    required: "を入力してください",
    invalid: "が正しくありません",
    "too-long": "が長すぎます",
    "too-short": "が短すぎます",
    "too-many": "が多すぎます",
    "incomplete-row": "に、必要な項目が空いている行があります",
    "not-joined": "が入っていない行があります",
    unanswered: "の開いた欄が空いています。入力するか、✕ で閉じてください",
    "invalid-row": "に、正しくない値の入った行があります",
    "not-kana": "はひらがなで入力してください",
    "not-a-choice": "を選び直してください",
    "out-of-range": "が範囲の外です",
    unsupported: "はまだ受け付けていません",
    "not-allowed": "は受け付けていません",
    listed: "は一覧にすでにあります。一覧から選んで報告してください",
    "not-listed": "が一覧に見つかりません。一覧から選び直してください",
  },
  sentences: {
    "consent:required": "2つの同意にチェックを入れてください",
    "position:required": "地図で座標を決めてください",
    "position:basemap": "座標は表示されている地図の上で決めてください",
    "attributes:required": "直したい内容を入力してください",
    "nickname:too-long": "ハンドルネームは12文字までにしてください",
    "observedOn:invalid": "確認した日は今日から1年以内の日付にしてください",
    "goneOn:invalid": "なくなった日は確認した日までの日付にしてください",
  },
  parts: {
    kind: "種類",
    subject: "対象",
    attributes: "直す内容",
    position: "座標",
    source: "出典",
    observedOn: "確認した日",
    goneOn: "なくなった日",
    contributor: "端末",
    nickname: "ハンドルネーム",
    consent: "同意",
  },
  ui: {
    search: "名前・よみで探す",
    notFound: "見つかりませんでした。載っていなければ「新規登録」から知らせてください。",
    waiting: "座標が未確認",
    noneWaiting: "座標が未確認のものはありません。",
    unplaced: "座標未確認",
    back: "戻る",
    close: "閉じる",
    add: "新規登録",
    toggleList: "一覧を開閉する",
    about: "このアプリについて",
    privacy: "プライバシーポリシー",
    licenses: "オープンソースライセンス",
    operator: "運営元",
    mapAndData: "地図とデータ",
    software: "ソフトウェア",
    licenseText: "ライセンス全文",
    licenseUnstated: "ライセンスの記載なし",
    creditsLoading: "読み込んでいます…",
    creditsCollected: "収集日",
    showOnMap: "地図で見る",
    here: "現在地を見る",
    filter: "絞り込む",
    clearFilter: "解除",
    chooseGroup: "を選択",
    hereFailed: "現在地がわかりませんでした。位置情報の許可を確かめてください。",
    placeTitle: "座標を決める",
    placeGuide: "地図を動かして、十字を入口に合わせてください。",
    useGps: "現在地を使う",
    locating: "現在地を調べています…",
    gpsFailed: "現在地がわかりませんでした。位置情報の許可を確かめるか、地図を動かして決めてください。",
    placeHere: "ここに決める",
    placeOnMap: "地図で座標を決める",
    placeAgain: "やり直す",
    howKnown: "どうやって知りましたか",
    send: "送信する",
    sending: "送信中…",
    checkInput: "入力を確かめてください",
    turnstileFailed: "確認に失敗しました。もう一度お試しください",
    tooMany: "送信が続いています。少し待ってからお試しください",
    unavailable: "いま受け付けられません。時間をおいてお試しください",
    offline: "通信できませんでした。電波のよいところでお試しください",
    listUnconfigured: "一覧の場所が設定されていません",
    listUnreachable: "一覧を読み込めませんでした",
    listLoading: "一覧を読み込んでいます…",
    takenTitle: "ご協力ありがとうございました",
    takenBody: "報告を受け付けました。数十秒ほどで公開の報告一覧に載り、内容を確かめたうえで店舗データに反映します。",
    takenReports: "報告一覧を見る",
    takenId: "受付番号",
    another: "続けて知らせる",
    tellMore: "ほかの内容も知らせる",
    restUnsent: "入力した内容のうち、座標のほかはまだ送っていません。続けて送ってください。",
    restLater: "この報告で送るのは座標です。入力したほかの内容は、このあと続けて送れます。",
    alike: "近くに、一覧にあるものが見つかりました。これのことですか？",
    alikeYes: "はい、これです",
    alikeNo: "違うものです",
    told: "提供済みの情報",
    toldDays: "提供日を表示",
    toldValues: "内容を表示",
    toldNone: "まだ情報が集まっていません",
    toldInvite: "知っていれば知らせる",
    returnToCaller: "もとのページに戻る",
    goneGuide: "なくなったこと（閉鎖の貼り紙、看板の撤去、別のものになっている など）を確かめたら知らせてください。",
    goneOnHint: "日がわからなければ空のままにしてください。",
    officialPage: "運営者の公式ページ",
    noPositionYet: "まだ地図上の座標がわかっていません。",
    approximateOnly: "地図の位置はおおよそです。正確な位置情報がわかっていません。情報提供をお願いします。",
    placeMoveFirst: "いまの位置はおおよそです。地図を動かして、実際の入口に合わせてください。",
    placeElsewhere: "地図はほかのものを見たときの場所のままです。地図を動かして、十字を入口に合わせてください。",
    positionCredit: "座標情報提供者: ",
    optional: "（任意）",
    addRow: "行を追加",
    removeRow: "この行を削除",
  },
}
