# Hadith data (`public/data/hadith/`)

**Source:** [fawazahmed0/hadith-api](https://github.com/fawazahmed0/hadith-api), released into the public domain
(The Unlicense), pinned to commit `df57907be35291c91ad6a6691180e22ca9920784`. Each file is checked with SHA-256
(`tools/hadith-import.mjs`) before it is used, so the text is exactly the published dataset.

**What is used:** only the **Arabic** editions (`ara-*`): the text, the hadith numbers and the book (chapter) titles.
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
the search, so a search is one download instead of one per book (5.3 MB for all eight collections; al-Bukhari 1.4 MB).

**Search** (`/hadith/<collection>?q=...`): in the Arabic text, without vowel marks and with the alif / ya / ha forms
folded, words in any order; at most 200 results, 40 shown at a time; the found words are marked in the text, which is
always shown exactly as published. `/hadith?q=...&in=all` searches all eight collections one after the other (5.3 MB, only when
"All 8" is chosen) and shows up to 5 results per collection with a link to all of them. Tests: `tests/hadith.test.mjs` (H1–H6), `tests/quransearch.test.mjs` QS3, browser
`tests/e2e/daily.test.mjs` T7 and T15.
