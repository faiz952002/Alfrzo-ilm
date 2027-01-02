# Quran data

## Source

- **Text:** Tanzil Quran Text (Simple, Version 1.1), from the Tanzil Project, downloaded from https://tanzil.net itself
  (options: pause marks, sajdah sign, tatweel; no rub-el-hizb sign).
  - Licence: CC BY 3.0. Only verbatim copies are allowed, and the source must be shown with a link to tanzil.net.
  - Tanzil's copyright block is copied unchanged into `public/data/quran/LICENSE.txt`.
  - The page credits Tanzil and links to that file.
  - Pinned: SHA-256 of the 6236 verse lines, `350d4c8df7214b761775a5e0fb5dace67fc4f4c52cb26d632d712549524b31b9`.
    The copyright block is not part of the hash, because it carries the current year.
- **Surah data:** surah names, Makki/Madani, juz starts and sajdas come from `info.json` in
  [fawazahmed0/quran-api](https://github.com/fawazahmed0/quran-api) (The Unlicense), commit
  `93e6f64925ae76273520d636fcaaf061129f2316`, checked with SHA-256.

### Earlier source (replaced)

The first version took the text from quran-api's `ara-quransimple` edition, because tanzil.net could not be reached
from the build environment then. Once it could, the two were compared: only 2038 of 6236 verses matched Tanzil's
current Simple 1.1 text exactly. The letters were the same; the differences were diacritics and tatweel
(for example `لِّلْمُتَّقِينَ` against `لِلْمُتَّقِينَ`). The app now uses Tanzil's own text, and the import checks
that every verse (with its Bismillah put back) is the same as in the download.

## Cross-check

The import compares the text with the Tanzil **Uthmani** text stored in the npm package `quran@0.0.9` (`data/qurandb`). Both the package and the database file are checked with SHA-256.

Before comparing, the spelling differences between the two scripts are set aside: alif and hamza forms, small letters, diacritics and pause marks.

**Result:** all 6236 verses agree letter by letter, except two. Both are spelling only:

| Verse | Simple text | Uthmani text |
|---|---|---|
| 21:88 | `نُنْجِي` | `نُۨجِى` |
| 72:16 | `وَأَنْ لَوِ` | `وَأَلَّوِ` |

If any other verse differs, the import stops.

## What is changed

Nothing in the text. Only the place of the Bismillah: the text puts it in front of verse 1 of every surah except
al-Fatiha and at-Tawba. The app shows it above the surah instead, the way Tanzil's own XML keeps it separate.

- In al-Fatiha, the Bismillah is verse 1.
- At-Tawba has no Bismillah.
- In 95 and 97 Tanzil spells it `بِّسْمِ` (a shadda on the first letter). That spelling is kept and shown for those
  two surahs (`bism` in `index.json`).
- The Bismillah inside 27:30 stays where it is.

The translations are separate files (next section); the Arabic text is never mixed with them.

## The Mushaf (604 pages)

The reader at the top of `/quran` shows the 604 pages of the Madinah Mushaf, line by line as printed (1441 AH layout,
15 lines a page). `tools/mushaf-import.mjs` builds the files; nothing in the text is written, corrected or generated.

| What | Source | Licence |
|---|---|---|
| Text (Uthmani spelling, Hafs), page and line breaks | King Fahd Glorious Quran Printing Complex, "UthmanicHafs v3.0", word by word in [`@quran.ws/text` 0.1.0](https://www.npmjs.com/package/@quran.ws/text) by quran.ws | CC BY 4.0, source named |
| Font `public/fonts/UthmanicHafs-v3.ttf` | the Complex, "KFGQPC HAFS Uthmanic Script" 3.0 | free to use, copy and distribute; must not be sold, changed or converted. So it stays a `.ttf`, is not cut down, and only the transfer is compressed |

Each run checks the packages, the font and the result, and stops at the first difference:

1. **Letters.** All 6236 ayat against our Tanzil text, letter by letter, after the usual differences between the two
   spellings are set aside. Result: all agree, except the two known spellings 21:88 and 72:16 (table under "Cross-check").
2. **Pages and lines.** The word on which each of the 604 pages and 8820 text lines starts, against two independent layouts
   of the same printed edition (`quran-madina-html` 2.2.2 and `quran-qcf4` 1.1.0). Result: all agree. In 23:50 and 74:53
   the Word file of the release breaks the line one word later than the printed page; the printed break is used.

`tests/mushaf.test.mjs` checks the committed files again on every run of the tests: every ayah once and in order, its
number at its end, its letters, the headings, the Bismillah, and the start of each page.

How it is shown:

- Words, order, page breaks and line breaks are those of the print. To fill a line, first the gaps between the words
  change, then the letters are drawn a little narrower or wider (at most 10 % wider).
- With larger letters (A+) a page keeps its words but not its lines; it scrolls. "Original page" brings the printed lines back.
- The frame, the paper and the surah headings are drawn by the app. They are not pictures of the printed Mushaf.
- The number of the ayah stands in the font's own end-of-ayah sign (U+06DD).
- Colours, size, page bookmarks, favourites, progress and history stay on the device (`alfrzo.quran.*` in localStorage).

```
node tools/mushaf-import.mjs            # download (pinned, SHA-256), check, write the files
node tools/mushaf-import.mjs --check    # the same, then compare with the committed files
```

## Translations

Nine translations of the meanings, from [QuranEnc.com](https://quranenc.com) (the Encyclopedia of the Translations of
the Meanings of the Noble Qur'an). They are built by `tools/translation-import.mjs` into `public/data/quran/tr/`.

| Language | QuranEnc id | Version | Title (as QuranEnc gives it) |
|---|---|---|---|
| Hindi | `hindi_omari` | 1.1.5 | Hindi Translation - Azizul Haq Al-Omari |
| Urdu | `urdu_junagarhi` | 1.1.3 | Urdu Translation - Muhammad Junagarhi |
| English | `english_rwwad` | 1.0.22 | English Translation - Rowwad Translation Center |
| Bengali | `bengali_rwwad` | 1.1.4 | Bengali Translation - Rowwad Translation Center |
| Gujarati | `gujarati_omari` | 1.1.4 | Gujarati Translation - Rabella Al-Omari |
| Tamil | `tamil_omar` | 1.0.4 | Tamil Translation - Omar Sharif |
| Telugu | `telugu_muhammad` | 1.0.9 | Telugu Translation - Abdurrahim ibn Muhammad |
| Malayalam | `malayalam_kunhi` | 1.0.3 | Malayalam Translation - Abdul Hamid Haidar and Kunhi Muhammad |
| Kannada | `kannada_hamza` | 1.0.3 | Kannada Translation - Hamza Butur |

There is no Marathi and no Odia translation on QuranEnc.com (nor on Tanzil.net): these pages show the Hindi one until a
reliable source with fitting terms is found.

- Each comes from QuranEnc's versioned CSV file (`https://quranenc.com/downloads/csv/<id>_v<version>-csv.1.csv`),
  pinned with SHA-256.
- The surah page shows the translation in the app's language by default (Arabic pages: none). The others and "Arabic
  only" can be chosen; the choice is kept on the device.
- Copy and share include the translation's title and "QuranEnc.com" when a translation is shown.

### QuranEnc's terms, and how the app keeps them

| Term | How |
|---|---|
| 1. No change, addition or deletion | Text and footnotes are copied exactly; the tests compare the page with the files. |
| 2. Name the publisher and the source | The title and a link to the translation on QuranEnc.com are shown under every surah. |
| 3. Mention the version | "version x.y.z" is shown with the title. |
| 4. Keep the translation info | The "Translation Info" block is kept unchanged in `tr/<id>/INFO.txt`, linked from the page. |
| 5. Send notes to QuranEnc.com | Any mistake found in a translation is reported to QuranEnc.com, not fixed here. |
| 6. Keep to the latest version | Run `node tools/translation-import.mjs --updates` from time to time (see below). |
| 7. No unsuitable ads | The Quran pages show no ads. |

### Updating a translation

```
NODE_USE_ENV_PROXY=1 node tools/translation-import.mjs --updates   # lists translations with a newer version
```

For a newer version: put its file name, version and SHA-256 in `TRANSLATIONS`, run the tool, check the changes, and
run the tests. `--check` downloads the pinned files again and compares them with the committed ones.
`QURAN_TR_CACHE=<dir>` reuses downloaded CSV files.

## Tafsir

`public/data/quran/tafsir/` holds three explanations from [QuranEnc.com](https://quranenc.com), read through its API and
kept without any change to the text:

| Id | Language | Work | Rows |
| --- | --- | --- | --- |
| `hindi_mokhtasar` | Hindi | Al-Mukhtasar in Interpreting the Noble Quran (Tafsir Center for Quranic Studies) | one text per verse |
| `urdu_saadi` | Urdu | Tafsir As-Saadi | `[from, to, kind, text]`, for a verse, a passage or the surah |
| `arabic_saadi` | Arabic | Tafsir As-Saadi (the original) | the same |

- QuranEnc has no English tafsir (checked 2026-12-23). The English page says so; nothing else is offered in its place.
- As-Saadi explains some verses together with the one next to them (18 to 19 verses, for example 1:3). For those the page
  shows that neighbour's explanation and says which verses it belongs to.
- QuranEnc's terms are the ones listed under "Translations": no change, publisher, source and version shown, no ads
  beside the text. Mistakes found in the text are reported to QuranEnc, not corrected here.
- Rebuild: `node tools/tafsir-import.mjs` (`--check` only compares). The SHA-256 of each work is pinned in that file, so an
  update at QuranEnc stops the import until the new version has been looked at and the pin is changed.

## Recitation (audio)

The recordings are not part of this repository. The page streams one file per verse from
[Al Quran Cloud](https://alquran.cloud)'s CDN: `https://cdn.islamic.network/quran/audio/<kbps>/<reciter>/<1..6236>.mp3`. No key is
needed. The reciters are listed in `public/js/quranaudio.js`; `media-src` in `server/security.js` allows this one host.

- Recordings of a translation (the reader's "translation voice"), each always named as what it is and never in place of the
  recitation: Urdu `ur.khan` (Shamshad Ali Khan) and English `en.walk` (Ibrahim Walk) from the same address. Their wording can
  differ a little from the text on the page, and the page says so. No recording of a Hindi translation was found there or at
  QuranEnc (checked 2026-12-26): in Hindi the device's own voice reads the text of `hindi_omari`, and the page says so. If the
  device has no Hindi voice, the choice says that too.
- Terms (read 2026-12-23, last updated 13 November 2026): "You may stream, embed and download the recitations for
  personal and educational use. If you put them in a commercial product, the reciters may ask you to remove them."
- So: **recitation stays free for everybody and is never part of Premium**, the reciter is always named, and a reciter who asks
  for it is taken off the list.
- "Download" on the page saves the text, one translation and one tafsir. It does not save recordings.

## Pictures of the page

`public/img/quran/` (hero, banner, lantern, niche, skyline, and the reader's `mq-lantern` and `mq-plant`) is cut from the design picture the owner of the site supplied,
and enlarged. `banner.webp` is the sky and the mosque without the open Quran: it stands behind page titles and signs. The writing on the open book and in the niche was not real Qur'an text, so it was blurred out. All text on the
page is real text from the data described above.

## Files

Total size: 896 KB for the Arabic, 648 KB for the Mushaf and its font (font 125 KB on the way), 4448 KB for the translations, about 6 MB for the tafsirs.

| File | Contents |
|---|---|
| `public/data/quran/index.json` | 114 surahs (number, Arabic name, name, English meaning, Makki/Madani, verses, own Bismillah if different), 30 juz starts, 15 sajdas, the Bismillah |
| `public/data/quran/<n>.json.gz` | the verses of surah *n*, as a list of strings |
| `public/data/quran/all.json.gz` | the same verses, all 114 surahs in one file (for the verse search) |
| `public/data/quran/tr/index.json` | the translations: id, language, direction, title, version, link |
| `public/data/quran/tr/<id>/<n>.json.gz` | surah *n*: per verse, the text, or `[text, footnotes]` |
| `public/data/quran/tr/<id>/text.json.gz` | the translation's text of every verse, all surahs in one file, without footnotes (for the verse search) |
| `public/data/quran/tr/<id>/INFO.txt` | title, version, source, and QuranEnc's Translation Info block, unchanged |
| `public/data/quran/tafsir/index.json` | the tafsirs: id, language, direction, title, author, version, link |
| `public/data/quran/tafsir/<id>/<n>.json.gz` | surah *n* of a tafsir, as described under "Tafsir" |
| `public/data/quran/tafsir/<id>/INFO.txt` | title, version and source of a tafsir |
| `public/data/quran/mushaf/index.json` | the edition, the Bismillah and the first ayah of each of the 604 pages |
| `public/data/quran/mushaf/<1..31>.json.gz` | 20 pages each; a page is a list of lines: the number of a surah (its heading), `0` (Bismillah) or `[[surah, ayah, words, 1 if the ayah ends here], ...]` |
| `public/data/quran/mushaf/LICENSE.txt` | source and licence of the Mushaf text and of its font |
| `public/data/quran/LICENSE.txt` | Tanzil's copyright block (unchanged) and the quran-api licence |

## Rebuild

```
node tools/quran-import.mjs          # download (pinned, SHA-256), cross-check, write the files
node tools/quran-import.mjs --check  # the same, then compare with the committed files
```

`QURAN_CACHE=<dir>` reuses downloaded files. Behind an HTTPS proxy, add `NODE_USE_ENV_PROXY=1`.
The copyright block carries the year, so after a new year `--check` reports `LICENSE.txt` as changed; rebuild then. The cross-check needs Node 22 or later, for `node:sqlite`.
