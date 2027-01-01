// The Quran translations (public/data/quran/tr, built by tools/translation-import.mjs from QuranEnc.com's CSV files):
// the CSV reader, the import's checks, and the committed files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseCsv, build, infoText, TRANSLATIONS, BROWSE } from '../tools/translation-import.mjs';

const DIR = new URL('../public/data/quran/', import.meta.url).pathname;
const quran = JSON.parse(fs.readFileSync(DIR + 'index.json'));
const AYAS = quran.surahs.map(x => x.ayas);
const tr = (id, n) => JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + `tr/${id}/${n}.json.gz`)));

// a made-up file shaped like QuranEnc's: the info block (with \r\n, as theirs), the column names, one row per verse
function fake(id = 'hindi_omari', file = 'hindi_omari_v1.1.5-csv.1.csv') {
  const ver = file.replace(`${id}_`, '').replace(/\.csv$/, '');
  const info = ['Translation Info:', '#---', `# Translation ID: ${id}`, `# Last update: 2025-08-05 (${ver})`, '#---'].join('\r\n');
  const rows = [`"${info}",,,,`, 'id,sura,aya,translation,footnotes'];
  let k = 0;
  AYAS.forEach((c, i) => { for (let v = 1; v <= c; v++) rows.push(`${++k},${i + 1},${v},"text ${i + 1}:${v}, ""quoted""[1]","${v === 2 ? '[1] a note\nsecond line' : ''}"`); });
  return { tr: { id, file }, csv: rows.join('\r\n') + '\r\n', info, rows };
}

test('TR1: the CSV reader: quotes, "" inside quotes, line breaks inside quotes, \\r\\n', () => {
  assert.deepEqual(parseCsv('a,"b, c","d ""e"""\r\n"f\ng",,h\n'), [['a', 'b, c', 'd "e"'], ['f\ng', '', 'h']]);
  assert.deepEqual(parseCsv('﻿x,y'), [['x', 'y']]);
  assert.throws(() => parseCsv('a,"b'), /not closed/);
  assert.throws(() => parseCsv('a,b"c"'), /quote inside/);
});

test('TR2: the import keeps text and footnotes as they are and refuses anything unexpected', () => {
  const { tr: t, csv, info, rows } = fake();
  const r = build(t, csv, AYAS);
  assert.equal(r.info, info, 'the info block is kept as it is');
  assert.equal(r.surahs[1][0], 'text 1:1, "quoted"[1]', 'a verse without footnotes is its text');
  assert.deepEqual(r.surahs[2][1], ['text 2:2, "quoted"[1]', '[1] a note\nsecond line'], 'with footnotes: [text, footnotes]');
  assert.equal(Object.values(r.surahs).flat().length, 6236);
  assert.throws(() => build({ id: 'urdu_junagarhi', file: 'urdu_junagarhi_v1.1.3-csv.1.csv' }, csv, AYAS), /Translation Info/, 'another translation');
  assert.throws(() => build({ id: 'hindi_omari', file: 'hindi_omari_v1.1.6-csv.1.csv' }, csv, AYAS), /Translation Info/, 'another version');
  const without = i => rows.filter((_, j) => j !== i).join('\r\n');
  assert.throws(() => build(t, without(rows.length - 1), AYAS), /expected 6236 verses/, 'a verse missing');
  const swapped = [...rows]; [swapped[5], swapped[6]] = [swapped[6], swapped[5]];
  assert.throws(() => build(t, swapped.join('\r\n'), AYAS), /row 4 is not 1:4/, 'out of order');
  assert.throws(() => build(t, csv.replace('id,sura,aya,translation,footnotes', 'id,sura,aya,text,notes'), AYAS), /column names/);
  assert.throws(() => build(t, csv.replace('"text 3:5, ""quoted""[1]"', '" "'), AYAS), /3:5 has no translation/);
});

// how many verses have footnotes in the files of QuranEnc.com (the Gujarati and the Tamil translation have only a few)
const NOTES = { bengali_rwwad: 1219, gujarati_omari: 30, tamil_omar: 13, telugu_muhammad: 2638, malayalam_kunhi: 1305, kannada_hamza: 469 };
test('TR3: the committed translations: pinned, credited, 6236 verses each, the same shape as the Arabic', () => {
  const index = JSON.parse(fs.readFileSync(DIR + 'tr/index.json'));
  assert.deepEqual(index.map(x => x.id), TRANSLATIONS.map(x => x.id));
  assert.deepEqual(index.map(x => x.lang), ['hi', 'ur', 'en', 'bn', 'gu', 'ta', 'te', 'ml', 'kn']);
  for (const t of TRANSLATIONS) {
    assert.match(t.sha256, /^[0-9a-f]{64}$/); assert.match(t.version, /^\d+\.\d+\.\d+$/);
    assert.equal(t.file, `${t.id}_v${t.version}-csv.1.csv`, 'the file name carries the version');
    const x = index.find(y => y.id === t.id);
    assert.deepEqual(x, { id: t.id, lang: t.lang, dir: t.dir, title: t.title, version: t.version, url: BROWSE(t.id) });
    const info = fs.readFileSync(DIR + `tr/${t.id}/INFO.txt`, 'utf8');
    assert.ok(info.startsWith(`${t.title} (version ${t.version})\n${t.description}\nSource: QuranEnc.com - https://quranenc.com/en/browse/${t.id}\n`));
    assert.match(info, new RegExp(`# Translation ID: ${t.id}\\r?\\n[\\s\\S]*\\(v${t.version.replace(/\./g, '\\.')}-csv\\.1\\)[\\s\\S]*PLEASE DON'T REMOVE THIS IMPORTANT INFORMATION!`));
    assert.equal(info, infoText(t, info.slice(info.indexOf('Translation Info:'), -1)));
    let total = 0, notes = 0;
    for (const s of quran.surahs) {
      const a = tr(t.id, s.n); total += a.length;
      assert.equal(a.length, s.ayas, `${t.id} ${s.n}`);
      for (const v of a) {
        if (Array.isArray(v)) { notes++; assert.equal(v.length, 2); assert.ok(v[1].length > 0); assert.ok(v[0].trim()); } else assert.ok(typeof v === 'string' && v.trim());
      }
    }
    assert.equal(total, 6236); const n = NOTES[t.id]; assert.ok(n ? notes === n : notes > 1000, `${t.id}: ${notes} footnotes kept`);
    // the one-file text for the verse search: the same text, verse by verse (the footnotes stay in the surah files)
    assert.deepEqual(JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + `tr/${t.id}/text.json.gz`))), quran.surahs.map(s => tr(t.id, s.n).map(x => Array.isArray(x) ? x[0] : x)));
  }
  // a few verses, as QuranEnc.com has them
  assert.equal(tr('hindi_omari', 1)[0], 'अल्लाह के नाम से, जो अत्यंत दयावान्, असीम दया वाला है।');
  assert.equal(tr('english_rwwad', 1)[0], 'In the name of Allah, the Most Compassionate, the Most Merciful.');
  assert.match(tr('urdu_junagarhi', 1)[0][0], /^شروع کرتا ہوں اللہ تعالیٰ کے نام سے/);
});
