// The 99 Names of Allah data (public/data/names, built by tools/names-import.mjs from the MIT-licensed
// wnr-code/asmaul_husna, v2) and the search-engine tags of the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, FILES, SOURCE } from '../tools/names-import.mjs';
import { seo } from '../server/seo.js';

const DIR = new URL('../public/data/names/', import.meta.url).pathname;
const bare = s => s.normalize('NFC').replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[ٱأإآ]/g, 'ا');

test('AN1: the import needs all 99 in order, with Arabic, transliteration and meaning', () => {
  const ok = Array.from({ length: 99 }, (_, i) => ({ id: i + 1, arabic: 'ٱلرَّحْمَـٰنُ', latin: 'x', en: 'y', faedah: { referensi: ['QS. Al-Fatihah: 3'] } }));
  assert.deepEqual(build({ asmaul_husna: ok })[0], { n: 1, arabic: 'ٱلرَّحْمَـٰنُ', latin: 'x', meaning: 'y', refs: ['QS. Al-Fatihah: 3'] });
  assert.throws(() => build({ asmaul_husna: ok.slice(1) }), /99 names/);
  assert.throws(() => build({ asmaul_husna: [ok[1], ok[0], ...ok.slice(2)] }), /out of order/);
  assert.throws(() => build({ asmaul_husna: [{ ...ok[0], en: '' }, ...ok.slice(1)] }), /missing field/);
});

test('AN2: the committed data: pinned, licensed, the usual order (ar-Rahman first, al-Ahad 67, as-Sabur last)', () => {
  assert.match(SOURCE.commit, /^[0-9a-f]{40}$/); for (const s of Object.values(FILES)) assert.match(s, /^[0-9a-f]{64}$/);
  assert.match(fs.readFileSync(DIR + 'LICENSE.txt', 'utf8'), /MIT License[\s\S]*WNR Code/);
  const d = JSON.parse(fs.readFileSync(DIR + 'names.json'));
  assert.equal(d.length, 99); assert.deepEqual(d.map(x => x.n), Array.from({ length: 99 }, (_, i) => i + 1));
  assert.equal(new Set(d.map(x => bare(x.arabic))).size, 99, 'no name twice');
  // compared without vowel marks (the Uthmani small alif of Malik-ul-Mulk too)
  for (const [n, ar] of [[1, 'الرحمن'], [2, 'الرحيم'], [3, 'الملك'], [67, 'الاحد'], [84, 'ملك الملك'], [99, 'الصبور']]) assert.equal(bare(d[n - 1].arabic), ar, String(n));
  assert.ok(!d.some(x => bare(x.arabic) === 'الله'), '"Allah" itself is not counted among the 99 here');
});

test('AN3: search engines index the page', async () => {
  const api = seo({}, null);
  assert.match(await api.head('<head><!--seo:start--><!--seo:end--></head>', '/asma-ul-husna', 'https://ilm.example', true), /<title>अस्मा-उल-हुस्ना · 99 Names of Allah/);
  assert.ok((await api.sitemap('https://ilm.example')).includes('/asma-ul-husna</loc>'));
});
