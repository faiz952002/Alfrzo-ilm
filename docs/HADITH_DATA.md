# Hadith data (`public/data/hadith/`)

**Source:** [fawazahmed0/hadith-api](https://github.com/fawazahmed0/hadith-api), released into the public domain
(The Unlicense), pinned to commit `df57907be35291c91ad6a6691180e22ca9920784`. Each file is checked with SHA-256
(`tools/hadith-import.mjs`) before it is used, so the text is exactly the published dataset.

**What is used:** only the **Arabic** editions (`ara-*`): the text, the hadith numbers and the book (chapter) titles.

**Chapter names in Hindi, Urdu and Arabic** (`title_hi`, `title_ur`, `title_ar` in each `index.json`) are not in the source, which has English
headings only. They were written for this site and are kept in `data/hadith-titles/<collection>.txt` (`number|Hindi|Urdu|Arabic`, the Arabic
ones are the usual names of the chapters); `node tools/hadith-titles.mjs` puts them into the index, `--check` compares. They are headings, not hadith text. HadeethEnc's
own Hindi part names are used for its collection. Not yet reviewed by a scholar.
**Not used:** translations (English / Urdu translations belong to their publishers) and grades. A translation will be
added only from a source whose licence allows it (owner's decision, 2026-12-09).

| Collection | Books | Hadith with text |
|---|---|---|
| Sahih al-Bukhari | 97 | 7,580 |
| Sahih Muslim | 57 | 7,360 |
| Sunan Abu Dawud | 43 | 5,272 |
| Jami at-Tirmidhi | 49 | 3,924 |
| Sunan an-Nasai | 51 | 5,679 |
| Sunan Ibn Majah | 38 | 4,338 |
| Forty Hadith of an-Nawawi | 1 | 42 |
| Forty Hadith Qudsi | 1 | 40 |

Notes on the dataset, kept as published:
- Entries without Arabic text are left out (the dataset has some numbers with an empty text).
- Each hadith goes to the book in its reference. Entries with book 0 there go to the book whose number range
  (the dataset's `section_details`) holds them; a number in a one-number gap between two books opens the next book
  (al-Bukhari 521, 2384, 2516, 2711, 3156, 4978). Book 0 is the introduction (Muslim, Ibn Majah).
- Some numbers share one text in the dataset (for example al-Bukhari 521 and 522); both are shown, as published.

**Rebuild / check:** `node tools/hadith-import.mjs` (writes the files) or `node tools/hadith-import.mjs --check`
(compares). Both download from GitHub; `HADITH_CACHE=<folder>` reuses files already downloaded there.
Each book is one gzip file (`<book>.json.gz`); the server sends it as JSON with `Content-Encoding: gzip` (plain JSON to
a browser that does not accept gzip). `all.json.gz` holds every book of the collection in one file (the same text) for
the search, so a search is one download instead of one per book (6.1 MB for all nine collections; al-Bukhari 1.4 MB).

**Search** (`/hadith/<collection>?q=...`): in the Arabic text, without vowel marks and with the alif / ya / ha forms
folded, words in any order; at most 200 results, 40 shown at a time; the found words are marked in the text, which is
always shown exactly as published. `/hadith?q=...&in=all` searches all nine collections one after the other (6.1 MB, only when
"All 9" is chosen) and shows up to 5 results per collection with a link to all of them. Tests: `tests/hadith.test.mjs` (H1–H6), `tests/quransearch.test.mjs` QS3, browser
`tests/e2e/daily.test.mjs` T7 and T15.

## The book (`/hadith/<collection>/<book>`)

A chapter opens as a book made like the Quran reader: `public/js/openbook.js` turns the pages for both,
`public/js/hadithpages.js` lays the hadith on pages for the size chosen, `public/js/hadithbook.js` is the reader. The
words are the ones of the data, in their order; only invisible direction marks are left out, and a `<br>` in the data (an
Nawawi, Qudsi) is a new line. The list of cards is still there (More → Read as a list). The Arabic letters of the book are
Amiri 6.0 (`public/fonts/Amiri-6.0-*.woff2`, SIL Open Font License, `public/fonts/Amiri-OFL.txt`), kept with the site.
Tests: `tests/hadithpages.test.mjs`, browser T7 and T15.

## HadeethEnc.com: the ninth collection and the translations (added 2026-12-27, owner's decision)

**Source:** [HadeethEnc.com](https://hadeethenc.com), the Encyclopedia of Translated Prophetic Hadiths, through its official
API `https://hadeethenc.com/api/v1`. `.github/workflows/hadeethenc-fetch.yml` runs `tools/hadeethenc-fetch.mjs`, which saves
every hadeeth object exactly as the API returns it, in Arabic, Hindi and English, to `data/hadeethenc/raw/` (gzipped), with
`MANIFEST.json`: API, time of download (2026-12-27), all 3,574 ids, counts, ids missing in a language, and the SHA-256 of
every file. The API gives no version number; the date of the download is shown as the version ("API 2026-12-27").

**Terms** (https://hadeethenc.com/en/api-docs) and how they are kept: the text is not changed (tests HE2-HE5 compare every
text with the raw files); HadeethEnc.com is named with every translation, explanation and on the collection pages, with a
link to the hadeeth on HadeethEnc.com; no ads beside the text; the translations are free to read (never behind Premium).

| | Arabic | Hindi | English |
|---|---|---|---|
| Hadeeths | 3,574 | 2,314 | 2,328 |

`node tools/hadeethenc-import.mjs` builds, from the raw files only (`--check` compares):

1. **The ninth collection `hadeethenc`** (`/hadith/hadeethenc`): the Arabic text of each hadeeth as given, numbered by its
   HadeethEnc id, in seven books = HadeethEnc's seven main categories (a hadeeth goes to the main category of its first
   category): Qur'an 170, Hadith sciences 16, Creed 691, Jurisprudence 1,583, Virtues and manners 809, Da'wah 95, Seerah 210.
2. **Its Hindi and English translations** (`tr/he-hi/hadeethenc/`, `tr/he-en/hadeethenc/`), and **the explanation (sharh),
   the lessons, where it is narrated and its grade** in Arabic, Hindi and English (`he/<lang>/<book>.json.gz`). The reader
   shows the explanation under the book in the language of the translation chosen (Arabic with "Arabic only").
3. **Under Sahih al-Bukhari and Sahih Muslim**, the same Hindi / English text, only where it is that hadith
   (`he/map.json`: number -> HadeethEnc id):
   - HadeethEnc says it is narrated there (متفق عليه, or the attribution names al-Bukhari / Muslim);
   - the Prophet's words that HadeethEnc quotes between « » (6 words or more) stand in that hadith word for word, in
     order (vowel marks, letter forms and punctuation set aside);
   - al-Bukhari: the number must be one HadeethEnc's own reference gives ("صحيح البخاري (2/ 74) (1258 - 1259)"); there
     a hadith holding 95% of the quoted words also counts. Muslim: HadeethEnc's reference numbers follow another numbering
     than this edition, so the text alone decides, with 8 words or more and at most 3 places.
   - the Companion HadeethEnc names ("Abu Hurayrah reported ...") is the one who narrates that hadith (`sameCompanion`):
     the same words are often narrated by several Companions, and the translation begins with the name. 59 places were
     left out for this, about twenty of them another Companion's narration, the rest names the rule cannot be sure of.
   - Result: al-Bukhari 477 hadith (Hindi 236, English 242), Muslim 528 (Hindi 399, English 402). Every other hadith of
     these and of the other six collections stays Arabic only. Nothing is translated by machine.
   Under such a translation the reader says whose text it is (HadeethEnc #id), that the chain (isnad) is not translated and
   that the narration in the collection may be longer.

Bookmarks of the ninth collection stay on the device (the account's bookmark check, migration 026, knows the eight).

## Translations under the Arabic

The reader has the setting "Arabic only" or Arabic with a translation right under each hadith. It offers exactly what is
listed in `public/data/hadith/tr.json`: since 2026-12-27 the Hindi and English of HadeethEnc.com (above). Before that the list was empty, because no Hindi or English text of the six books with a licence that allows
showing it here was found (looked at on 2026-12-26: the common English texts belong to their publishers; the datasets that
carry them state no right to pass them on; no free Hindi text of the six books). Nothing is translated by machine.

To add one, once a source allows it:

1. one file per book, `public/data/hadith/tr/<id>/<collection>/<book>.json.gz` = `{ "<hadith number>": "<text>", ... }`
   (a new line in the text is a new line on the page; a hadith without an entry stands without a translation);
2. an entry in `tr.json`: `{ "id": "hi-...", "lang": "hi", "dir": "ltr", "title": "<source>", "licence": "<licence>",
   "url": "https://...", "c": ["bukhari", ...] }`. The source and its licence are shown to the reader.

The numbers must be the ones of the Arabic data above. `tests/hadithpages.test.mjs` checks that every book named is there.
