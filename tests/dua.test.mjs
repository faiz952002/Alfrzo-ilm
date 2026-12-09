// Duas and adhkar data (public/data/dua, built by tools/dua-import.mjs from the MIT-licensed fitrahive/dua-dhikr),
// served compressed, and the search-engine tags of the dua pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { build, FILES, SOURCE, CATEGORIES } from '../tools/dua-import.mjs';
import { seo } from '../server/seo.js';

const DIR = new URL('../public/data/dua/', import.meta.url).pathname;

test('DU1: the import keeps every field as published and refuses entries without Arabic', () => {
  const one = [{ title: ' Before sleeping ', arabic: 'بِاسْمِكَ اللَّهُمَّ أَمُوْتُ وَأَحْيَا', latin: 'bismika allahumma', translation: 'In Your name, O Allah, I die and I live.', notes: null, benefits: 'x', source: 'HR. al-Bukhari' }];
  const byCat = Object.fromEntries(CATEGORIES.map(c => [c, one]));
  assert.deepEqual(build(byCat).categories[0], { slug: 'morning-dhikr', items: [{ title: 'Before sleeping', arabic: one[0].arabic, latin: 'bismika allahumma', meaning: one[0].translation, notes: '', benefits: 'x', source: 'HR. al-Bukhari' }] });
  assert.throws(() => build({ ...byCat, 'daily-dua': [{ title: 'x', arabic: '' }] }), /without title or Arabic/);
});

test('DU2: the committed data: pinned source, the licence next to it, all 97 entries', () => {
  assert.match(SOURCE.commit, /^[0-9a-f]{40}$/); assert.equal(SOURCE.licence, 'MIT');
  for (const s of Object.values(FILES)) assert.match(s, /^[0-9a-f]{64}$/);
  const lic = fs.readFileSync(DIR + 'LICENSE.txt', 'utf8');
  assert.match(lic, /fitrahive\/dua-dhikr \(commit 326251f2/); assert.match(lic, /MIT License/); assert.match(lic, /Copyright \(c\) 2023 Fitrahive/);
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + 'dua.json.gz')));
  assert.deepEqual(d.categories.map(c => [c.slug, c.items.length]), [['morning-dhikr', 19], ['evening-dhikr', 19], ['dhikr-after-salah', 13], ['daily-dua', 38], ['selected-dua', 8]]);
  for (const c of d.categories) for (const x of c.items) { assert.ok(x.title && /[؀-ۿ]/.test(x.arabic)); assert.ok(x.meaning); }
  assert.equal(d.categories[0].items[0].title, 'Ayatul Kursi');
});

test('DU3: search engines: the dua sections are indexed with their names; unknown ones are not', async () => {
  const api = seo({}, null);
  const head = p => api.head('<head><!--seo:start--><!--seo:end--></head>', p, 'https://ilm.example', true);
  assert.match(await head('/dua'), /<title>दुआ और अज़कार · Duas and adhkar/);
  const m = await head('/dua/morning-dhikr'); assert.match(m, /<title>सुबह के अज़कार · Morning adhkar/); assert.ok(!m.includes('noindex'));
  assert.match(await head('/dua/nope'), /noindex/);
  const sm = await api.sitemap('https://ilm.example');
  for (const p of ['/dua', '/dua/evening-dhikr', '/dua/selected-dua']) assert.ok(sm.includes(`${p}</loc>`), p);
});
