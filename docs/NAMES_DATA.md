# Asma-ul-Husna (99 Names) data

- Source: [wnr-code/asmaul_husna](https://github.com/wnr-code/asmaul_husna), commit `6dad7b4fffe28a08d95f18d238c1bb81742baac7`, file `v2/asmaul_husna.json`.
- Licence: MIT — copied to `public/data/names/LICENSE.txt` and credited on the page.
- `v2` is used because `v1` has a different list (it lacks al-Ahad and includes "Allah").
- Kept: number, Arabic, transliteration, English meaning, Quran references. The Indonesian text is not used.
- Arabic is shown as published (some names use Uthmani spelling, e.g. name 84 مَـٰلِكُ ٱلْمُلْكِ).

## Rebuild

```
node tools/names-import.mjs          # download (pinned commit, SHA-256 checked) and write public/data/names/
node tools/names-import.mjs --check  # verify the committed files match the source
```

`NAMES_CACHE=<dir>` reuses already-downloaded source files. The build stops unless there are exactly 99 names in order.
