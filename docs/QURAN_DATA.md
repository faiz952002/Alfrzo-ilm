# Quran data

## Source

- **Text:** Tanzil Quran Text (Simple), from the Tanzil Project (https://tanzil.net).
  - Licence: CC BY 3.0. Only verbatim copies are allowed, and the source must be shown with a link to tanzil.net.
  - The page credits Tanzil and links to `public/data/quran/LICENSE.txt`.
- **Taken from:** [fawazahmed0/quran-api](https://github.com/fawazahmed0/quran-api) (The Unlicense).
  - Edition `ara-quransimple`, commit `93e6f64925ae76273520d636fcaaf061129f2316`.
  - The surah names, Makki/Madani, juz starts and sajdas come from `info.json` in the same repository.
- **Why not tanzil.net directly?** That host is not allowed in this build environment.
  - The text is instead cross-checked with an independent copy of Tanzil's text (next section).
  - When tanzil.net can be reached, the text can be compared with it as well.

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

Only the place of the Bismillah. The source puts it in front of verse 1 of every surah except al-Fatiha and at-Tawba. The app shows it above the surah instead, the way Tanzil's own XML keeps it separate.

- In al-Fatiha, the Bismillah is verse 1.
- At-Tawba has no Bismillah.
- The Bismillah inside 27:30 stays where it is.

Everything else is shown unchanged. There is no translation yet; one will be added only from a licensed source.

## Files

Total size: 636 KB.

| File | Contents |
|---|---|
| `public/data/quran/index.json` | 114 surahs (number, Arabic name, name, English meaning, Makki/Madani, verses), 30 juz starts, 15 sajdas, the Bismillah |
| `public/data/quran/<n>.json.gz` | the verses of surah *n*, as a list of strings |
| `public/data/quran/LICENSE.txt` | Tanzil terms and the quran-api licence |

## Rebuild

```
node tools/quran-import.mjs          # download (pinned, SHA-256), cross-check, write the files
node tools/quran-import.mjs --check  # the same, then compare with the committed files
```

`QURAN_CACHE=<dir>` reuses downloaded files. The cross-check needs Node 22 or later, for `node:sqlite`.
