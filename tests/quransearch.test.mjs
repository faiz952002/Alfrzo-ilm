// Search in the Quran (public/js/quransearch.js) on the real data: Arabic with and without marks, the translations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { foldAr, foldTr, foldMap, findRanges, searchQuran, MAX_HITS } from '../public/js/quransearch.js';

const DIR = new URL('../public/data/quran/', import.meta.url).pathname;
const g = p => JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + p)));
const arabic = {}, tr = { hindi_omari: {}, urdu_junagarhi: {}, english_rwwad: {} };
for (let n = 1; n <= 114; n++) { arabic[n] = g(`${n}.json.gz`); for (const id of Object.keys(tr)) tr[id][n] = g(`tr/${id}/${n}.json.gz`); }
const refs = r => r.hits.map(x => `${x.s}:${x.v}`);

test('QS1: folding: marks, tatweel and letter forms are set aside, only for finding', () => {
  assert.equal(foldAr('الرَّحْمَـٰنِ'), 'الرحمن');
  assert.equal(foldAr('ٱلْعَٰلَمِينَ'), 'العلمين');
  assert.equal(foldAr('إِلَىٰ'), 'الي');
  assert.equal(foldTr('Ar-Raḥmān  MERCY'), 'ar-rahman mercy');
  assert.equal(foldTr('رحمۃ کی'), foldTr('رحمة كي'), 'Urdu letter forms');
});

test('QS2: search: Arabic without marks, words in any order, each translation, the limit', () => {
  const bism = searchQuran('الرحمن الرحيم', arabic, null);
  assert.ok(refs(bism).includes('1:1') && refs(bism).includes('1:3') && refs(bism).includes('27:30'), refs(bism).join(' '));
  assert.deepEqual(refs(searchQuran('الرحيم الرحمن', arabic, null)), refs(bism), 'order does not matter');
  assert.ok(refs(searchQuran('patience', arabic, tr.english_rwwad)).includes('2:153'));
  assert.ok(refs(searchQuran('धैर्य', arabic, tr.hindi_omari)).includes('2:153'));
  assert.ok(refs(searchQuran('صبر', arabic, tr.urdu_junagarhi)).includes('2:153'));
  assert.equal(searchQuran('patience', arabic, null).hits.length, 0, 'without a translation only the Arabic is searched');
  const all = searchQuran('ab', arabic, tr.english_rwwad);
  assert.equal(all.hits.length, MAX_HITS); assert.equal(all.more, true);
  assert.deepEqual(searchQuran('   ', arabic, tr.english_rwwad), { hits: [], more: false });
  assert.deepEqual(refs(searchQuran('zzqqxx', arabic, tr.english_rwwad)), []);
  // every hit really contains the words
  for (const { s, v } of searchQuran('mercy forgiving', arabic, tr.english_rwwad).hits) {
    const x = tr.english_rwwad[s][v - 1], t = foldTr(Array.isArray(x) ? x[0] : x);
    assert.ok(t.includes('mercy') && t.includes('forgiving'), `${s}:${v}`);
  }
});

test('QS3: the found words are marked in the original text, with their vowel marks', () => {
  const samples = ['إِنَّمَا   الْأَعْمَالُ\nبِالنِّيَّاتِ', 'ـ ٱلرَّحْمَٰنِ  ة', ...Object.values(arabic).flat().slice(0, 300)];
  for (const x of samples) assert.equal(foldMap(x).s, foldAr(x), 'the same folding as the search');
  const x = 'إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ';
  const r = findRanges(x, ['انما', 'بالنيات']);
  assert.deepEqual(r.map(([a, b]) => x.slice(a, b)), ['إِنَّمَا', 'بِالنِّيَّاتِ', 'إِنَّمَا']);
  assert.deepEqual(findRanges(x, ['الا', 'اعمال']).map(([a, b]) => x.slice(a, b)), ['الْأَعْمَالُ'], 'overlapping finds are one mark');
  assert.deepEqual(findRanges(x, ['zz']), []);
});
