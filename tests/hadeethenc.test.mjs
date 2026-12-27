// HadeethEnc.com data (tools/hadeethenc-import.mjs, docs/HADITH_DATA.md): the files on the site are the raw API files,
// unchanged; a translation stands under a hadith of al-Bukhari or Muslim only where the rules of the import found it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MAPPED, TR, build, bukhariRefs, companionOf, namedIn, norm, placesFor, quoted, readRaw, sameCompanion } from '../tools/hadeethenc-import.mjs';

const DATA = new URL('../public/data/hadith/', import.meta.url).pathname;
const J = p => { const b = fs.readFileSync(path.join(DATA, p)); return JSON.parse(p.endsWith('.gz') ? zlib.gunzipSync(b) : b); };
const raw = readRaw();   // throws when a raw file does not match the SHA-256 in its MANIFEST

test('HE1: the raw files are the ones of the MANIFEST (official API, SHA-256), in Arabic, Hindi and English', () => {
  const m = raw.manifest;
  assert.equal(m.api, 'https://hadeethenc.com/api/v1'); assert.deepEqual(m.languages, ['ar', 'hi', 'en']); assert.match(m.fetched_at, /^\d{4}-\d\d-\d\dT/);
  assert.equal(m.ids.length, 3574); assert.equal(raw['hadeeths-ar.json'].length, m.counts.ar);
  for (const f of Object.keys(m.files)) assert.match(m.files[f].sha256, /^[0-9a-f]{64}$/);
  for (const l of ['hi', 'en']) for (const x of raw[`hadeeths-${l}.json`]) assert.ok(m.ids.includes(String(x.id)));
});

test('HE2: the files on the site are exactly what the import builds from the raw files', () => {
  const { files } = build(raw);
  for (const [p, b] of Object.entries(files)) assert.ok(fs.readFileSync(path.join(DATA, p)).equals(b), p);
});

test('HE3: the ninth collection holds every hadeeth once, with its Arabic text unchanged', () => {
  const ix = J('hadeethenc/index.json'), ar = new Map(raw['hadeeths-ar.json'].map(x => [Number(x.id), x.hadeeth])), seen = new Set();
  assert.equal(ix.total, ar.size);
  for (const b of ix.books) for (const [n, text] of J(`hadeethenc/${b.n}.json.gz`)) { assert.ok(!seen.has(n), `${n} once`); seen.add(n); assert.equal(text, ar.get(n), `${n}: the Arabic as given`); }
  assert.equal(seen.size, ar.size);
});

test('HE4: translations and explanations are HadeethEnc\'s own text, only where HadeethEnc has that language', () => {
  const ix = J('hadeethenc/index.json');
  for (const t of TR) {
    const own = new Map(raw[`hadeeths-${t.lang}.json`].map(x => [Number(x.id), x]));
    let k = 0;
    for (const b of ix.books) {
      for (const [n, x] of Object.entries(J(`tr/${t.id}/hadeethenc/${b.n}.json.gz`))) { assert.equal(x, own.get(Number(n))?.hadeeth, `${t.id} ${n}`); k++; }
      for (const [n, y] of Object.entries(J(`he/${t.lang}/${b.n}.json.gz`))) assert.equal(y.e, own.get(Number(n)).explanation || '', `sharh ${t.lang} ${n}`);
    }
    assert.equal(k, own.size, `${t.id}: every translated hadeeth, no other`);
  }
});

test('HE5: under al-Bukhari and Muslim a translation stands only at a mapped hadith that exists, and it is that hadeeth\'s text', () => {
  const map = J('he/map.json');
  for (const c of MAPPED) {
    const ix = J(`${c}/index.json`), nums = new Set(ix.books.flatMap(b => J(`${c}/${b.n}.json.gz`).map(([n]) => n)));
    assert.ok(Object.keys(map[c]).length > 100, `${c}: some hadith are mapped`);
    for (const n of Object.keys(map[c])) assert.ok(nums.has(Number(n)), `${c} ${n} exists`);
    for (const t of TR) {
      const own = new Map(raw[`hadeeths-${t.lang}.json`].map(x => [Number(x.id), x.hadeeth]));
      for (const b of ix.books) for (const [n, x] of Object.entries(J(`tr/${t.id}/${c}/${b.n}.json.gz`))) { assert.ok(n in map[c], `${c} ${n} mapped`); assert.equal(x, own.get(map[c][n]), `${t.id} ${c} ${n}`); }
    }
  }
  for (const c of ['abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'nawawi', 'qudsi']) assert.ok(!fs.existsSync(path.join(DATA, 'tr/he-hi', c)), `${c}: no translation`);
});

test('HE6: the translations offered name HadeethEnc, its terms, a link and the version', () => {
  const list = J('tr.json');
  assert.deepEqual(list.map(x => x.id), ['he-hi', 'he-en']);
  for (const x of list) { assert.match(x.title, /HadeethEnc\.com/); assert.match(x.licence, /HadeethEnc/); assert.match(x.url, /^https:\/\/hadeethenc\.com\//); assert.match(x.version, /^API \d{4}-\d\d-\d\d$/); assert.deepEqual(x.c, ['hadeethenc', 'bukhari', 'muslim']); }
});

test('HE7: the matching rules', () => {
  assert.deepEqual([...bukhariRefs('صحيح البخاري (2/ 74) (1258 - 1259).\nصحيح مسلم (2/ 646) (939).')], [1258, 1259]);
  assert.deepEqual([...bukhariRefs('صحيح مسلم (1/ 1) (5).')], []);
  assert.deepEqual(namedIn('متفق عليه'), { bukhari: true, muslim: true }); assert.deepEqual(namedIn('رواه مسلم'), { bukhari: false, muslim: true });
  assert.deepEqual(quoted('قال: «إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ» و«لا»'), ['انما الاعمال بالنيات']);
  const row = (n, raw) => ({ b: 1, n, raw, t: ` ${norm(raw)} ` });
  const rows = [row(1, 'حدثنا الحميدي سمعت عمر بن الخطاب قال سمعت رسول الله صلى الله عليه وسلم يقول "إنما الأعمال بالنيات وإنما لكل امرئ ما نوى"'), row(2, 'كلام آخر تماما')];
  const x = { attribution: 'متفق عليه', hadeeth: 'عن عمر بن الخطاب رضي الله عنه قال: «إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى»', reference: 'صحيح البخاري (1/ 6) (1).' };
  assert.deepEqual(placesFor(x, 'bukhari', rows).map(r => r.n), [1], 'text and the referenced number');
  assert.deepEqual(placesFor({ ...x, reference: 'صحيح البخاري (1/ 6) (2).' }, 'bukhari', rows).map(r => r.n), [], 'a referenced number whose text differs: nothing');
  assert.deepEqual(placesFor({ ...x, reference: '' }, 'bukhari', rows), [], 'al-Bukhari without a reference number: nothing');
  assert.deepEqual(placesFor({ ...x, attribution: 'رواه أبو داود' }, 'bukhari', rows), [], 'not said to be in al-Bukhari: nothing');
  assert.deepEqual(placesFor(x, 'muslim', rows).map(r => r.n), [1], 'Muslim: the text decides');
  assert.deepEqual(placesFor({ ...x, hadeeth: 'قال: «إنما الأعمال بالنيات»' }, 'muslim', rows), [], 'too short to be sure');
  const many = [1, 2, 3, 4].map(n => row(n, rows[0].raw));
  assert.deepEqual(placesFor(x, 'muslim', many), [], 'more than three places: not sure, nothing');
  const other = [row(1, rows[0].raw.replace('عمر بن الخطاب', 'أبا هريرة'))];
  assert.deepEqual([...placesFor(x, 'muslim', other), ...placesFor(x, 'bukhari', other)], [], 'the same words narrated by another Companion: nothing');
});

test('HE8: a translation names the Companion who narrates the hadith above it', () => {
  const map = J('he/map.json'), ar = new Map(raw['hadeeths-ar.json'].map(x => [Number(x.id), x.hadeeth]));
  for (const c of MAPPED) {
    const text = new Map(J(`${c}/index.json`).books.flatMap(b => J(`${c}/${b.n}.json.gz`)));
    for (const [n, id] of Object.entries(map[c])) assert.ok(sameCompanion(ar.get(id), text.get(Number(n))), `${c} ${n}: HadeethEnc ${id} is from ${companionOf(ar.get(id))}`);
  }
  // Muslim: the same words from another Companion (Abu Hurayrah, not 'A'ishah; 'Urwah al-Bariqi, not Ibn 'Umar; Sahl, not Abu Sa'id)
  for (const [n, id] of [[1186, 5379], [1335, 10947], [4849, 3583], [5279, 5450], [5425, 2986], [7138, 8350]]) assert.notEqual(map.muslim[n], id, `Muslim ${n}`);
  const says = (he, chain) => sameCompanion(`عن ${he} رضي الله عنه قال: قال رسول الله`, `حدثنا قتيبة ${chain} أن رسول الله صلى الله عليه وسلم قال "`);
  assert.ok(says('أبي هريرة', 'سمعت أبا هريرة') && says('عبد الله بن عمر', 'عن نافع عن ابن عمر') && says('ابن عمر', 'عن سالم عن أبيه') && says('أنس', 'عن أنس بن مالك') && says('بريدة', 'عن سليمان بن بريدة عن أبيه'));
  assert.ok(says('عبد الله بن مسعود', 'عن أبي وائل عن عبد الله') && !says('عبد الله بن مسعود', 'عن نافع عن عبد الله'), 'plain "Abdullah" depends on who narrates from him');
  assert.ok(!says('عمر بن الخطاب', 'عن نافع عن ابن عمر') && !says('سعد بن أبي وقاص', 'حدثنا إبراهيم بن سعد عن أبيه عن عروة عن عائشة') && !says('عائشة', 'عن أبي هريرة'));
});
