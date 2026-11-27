# parlor-reading

The model a parlor's name is read into its reading by, so the form fills in
よみ as 店名 is typed: `model.bin`, read by `open-location-survey-kit/reading`.

It is built by the kit's trainer (`open-location-survey-kit/reading/train`)
from the EDRDG's JMdict, JMnedict and KANJIDIC2, JmdictFurigana's alignments
and Japan Post's KEN_ALL, with what is the parlor's own:

- `src/examples.ts`: how much each source counts. A town of KEN_ALL counts
  more than it would for reading words, a parlor being named for the town or
  station it stands by.
- `src/chains.ts`: the chains' words the dictionaries do not have, kept in
  the lexicon whatever it costs, as are the prefectures and municipalities
  of KEN_ALL (`placeWordsOf`).
- `src/config.ts`: the size of the table, the scorer and the model.

```sh
bun run fetch                  # the dictionaries into raw/
# utf_ken_all.zip into raw/ by hand, from Japan Post's 郵便番号データダウンロード
bun run build <list.jsonl>...  # model.bin, measured against the operators' readings in the list
```

From the repository's root, `bun run build:reading` builds it against the
development list in `apps/web/public/list/`. The readings operators give
their branches there measure the model and are never trained on.

## Licence

`model.bin` is derived from the EDRDG's dictionaries and is under CC BY-SA
4.0, as `LICENSE` says; the page credits it on `/licenses`. The code is under
the repository's MIT licence.
