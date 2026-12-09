# Duas and adhkar data (`public/data/dua/`)

**Source:** [fitrahive/dua-dhikr](https://github.com/fitrahive/dua-dhikr), **MIT licence** (Copyright (c) 2023 Fitrahive),
pinned to commit `326251f2cf995587304bc55facd8322028d209e4`; every file is checked with SHA-256 by
`tools/dua-import.mjs` before it is used. The licence text is published next to the data
(`/data/dua/LICENSE.txt`) and linked from every dua page, as the MIT licence requires.

**What is shown (owner's decision, 2026-12-09):** Arabic, transliteration, English meaning, notes, virtue and the
source reference, exactly as published (spelling included). Nothing is translated or written by us; there is no Hindi
meaning yet.

| Section | Entries |
|---|---|
| Morning adhkar | 19 |
| Evening adhkar | 19 |
| Adhkar after salah | 13 |
| Everyday duas | 38 |
| Selected duas | 8 |

**Rebuild / check:** `node tools/dua-import.mjs` / `node tools/dua-import.mjs --check` (download from GitHub;
`DUA_CACHE=<clone>` reuses a local clone). One gzip file (`dua.json.gz`, 19 KB), sent as JSON with
`Content-Encoding: gzip`. Tests: `tests/dua.test.mjs` (DU1–DU3), browser `tests/e2e/daily.test.mjs` T8.
