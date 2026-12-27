// Hadith data (public/data/hadith, built by tools/hadith-import.mjs), the browser helpers (public/js/hadith.js),
// the server sending the pre-compressed books, and the search-engine tags of the hadith pages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { build, EDITIONS, SOURCE } from '../tools/hadith-import.mjs';
import { COLLECTIONS, bookOf, findBook, dailyIndex, searchHadith, MAX_HITS } from '../public/js/hadith.js';
import { foldAr } from '../public/js/quransearch.js';
import { createServer } from '../server/server.js';
import { loadConfig } from '../server/config.js';
import { seo } from '../server/seo.js';

const DATA = new URL('../public/data/hadith/', import.meta.url).pathname;
const index = c => JSON.parse(fs.readFileSync(path.join(DATA, c, 'index.json'), 'utf8'));
// hadith with Arabic text in each pinned edition (entries without text are left out by the import)
const TOTALS = { bukhari: 7580, muslim: 7360, abudawud: 5272, tirmidhi: 3924, nasai: 5679, ibnmajah: 4338, nawawi: 42, qudsi: 40, hadeethenc: 3574 };
const book = (c, n) => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, c, `${n}.json.gz`))));

test('H1: the import keeps the Arabic text and numbers, drops empty entries and groups by book', () => {
  const raw = { metadata: { name: 'Test', sections: { 0: '', 1: 'Faith', 2: 'Prayer', 3: 'Empty' } }, hadiths: [
    { hadithnumber: 1, text: '  إِنَّمَا   الْأَعْمَالُ\r\n بِالنِّيَّاتِ ', reference: { book: 1, hadith: 1 } },
    { hadithnumber: 2, text: '', reference: { book: 1, hadith: 2 } },
    { hadithnumber: 3, text: 'نص', reference: { book: 2, hadith: 1 } }, { hadithnumber: 3.5, text: 'نص آخر', reference: { book: 2, hadith: 2 } },
    { hadithnumber: 4, text: 'بلا كتاب', reference: { book: 0, hadith: 0 } }, { hadithnumber: 6, text: 'في الفجوة', reference: { book: 0, hadith: 0 } }] };
  raw.metadata.section_details = { 0: { hadithnumber_first: 0, hadithnumber_last: 0 }, 1: { hadithnumber_first: 1, hadithnumber_last: 2 },
    2: { hadithnumber_first: 3, hadithnumber_last: 5 }, 3: { hadithnumber_first: 7, hadithnumber_last: 9 } };
  const { index: ix, books, dropped } = build(raw);
  assert.equal(dropped, 0);
  assert.deepEqual(ix, { name: 'Test', total: 5, books: [{ n: 1, title: 'Faith', first: 1, last: 1, count: 1 }, { n: 2, title: 'Prayer', first: 3, last: 4, count: 3 },
    { n: 3, title: 'Empty', first: 6, last: 6, count: 1 }] }, 'book 0 in the entry: placed by the number ranges; a one-number gap opens the next book');
  assert.deepEqual(books[1], [[1, 'إِنَّمَا الْأَعْمَالُ\nبِالنِّيَّاتِ']]);
});

test('H2: the committed data: pinned source, every collection complete and consistent, no translation inside', () => {
  assert.match(SOURCE.commit, /^[0-9a-f]{40}$/);
  for (const e of Object.values(EDITIONS)) { assert.match(e.sha256, /^[0-9a-f]{64}$/); assert.match(e.file, /^ara-/, 'Arabic editions only'); }
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(DATA, 'collections.json'))), COLLECTIONS.map(([k]) => k));
  const totals = {};
  for (const [c] of COLLECTIONS) {
    const ix = index(c); let n = 0;
    for (const b of ix.books) {
      const rows = book(c, b.n); n += rows.length;
      assert.equal(rows.length, b.count, `${c} ${b.n}`); assert.equal(rows[0][0], b.first); assert.equal(rows.at(-1)[0], b.last);
      for (const [num, text] of rows) { assert.ok(Number.isFinite(num) && text.length > 0); assert.doesNotMatch(text, /[a-zA-Z]{4,}/, `${c} ${num}: no Latin text`); }
    }
    assert.equal(n, ix.total); totals[c] = n;
    const all = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, c, 'all.json.gz'))));
    assert.deepEqual(Object.keys(all).map(Number), ix.books.map(b => b.n), `${c}: all.json.gz has every book`);
    for (const b of ix.books) assert.deepEqual(all[b.n], book(c, b.n), `${c} ${b.n}: all.json.gz is the same as the book file`);
  }
  assert.deepEqual(totals, TOTALS, 'the numbers of hadith with Arabic text, as published');
  // the first hadith of al-Bukhari (compared without vowel marks, so the check does not depend on their order)
  const bare = s => s.normalize('NFC').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
  const b1 = book('bukhari', 1)[0];
  assert.equal(b1[0], 1); assert.match(bare(b1[1]), /^حدثنا الحميدي عبد الله بن الزبير/); assert.match(bare(b1[1]), /إنما الأعمال بالنيات/);
  assert.equal(book('nawawi', 1).length, 42);
});

test('H3b: go to number finds the real book where book ranges overlap (every number of every collection)', async () => {
  for (const [c] of COLLECTIONS) {
    const ix = index(c), load = (_, b) => book(c, b);
    for (const bk of ix.books) for (const [n] of book(c, bk.n)) assert.equal((await findBook(c, ix, n, load)).n, bk.n, `${c} ${n}`);
  }
  assert.equal(await findBook('bukhari', index('bukhari'), 999999, () => { throw new Error('no load'); }), null);
});

test('H3: number lookup and the hadith of the day', () => {
  const ix = index('bukhari');
  assert.equal(bookOf(ix, 1).n, 1); assert.equal(bookOf(ix, 521).n, 9, 'al-Bukhari 521 opens "Times of the Prayers"'); assert.equal(bookOf(ix, 4978).n, 66);
  assert.equal(bookOf(ix, 999999), null);
  const all = new Set(); for (let d = 1; d <= 42; d++) all.add(dailyIndex(2026, 1, d));
  assert.equal(all.size, 42, 'every one of the 42 in turn');
  assert.equal(dailyIndex(2026, 12, 9), dailyIndex(2026, 12, 9)); assert.notEqual(dailyIndex(2026, 12, 9), dailyIndex(2026, 12, 10));
});

test('H6: search in a collection: Arabic without vowel marks, words in any order, the limit', () => {
  const all = c => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, c, 'all.json.gz'))));
  const bk = all('bukhari'), ix = index('bukhari');
  const r = searchHadith('إنما الأعمال بالنيات', ix, bk);
  assert.equal(r.more, false); assert.deepEqual(r.hits[0], { b: 1, n: 1, text: book('bukhari', 1)[0][1] }, 'al-Bukhari 1 first, in book order');
  assert.deepEqual(searchHadith('بالنيات الاعمال انما', ix, bk).hits.map(x => x.n), r.hits.map(x => x.n), 'order of words does not matter');
  for (const x of r.hits) { const f = foldAr(x.text); assert.ok(['انما', 'الاعمال', 'بالنيات'].every(w => f.includes(w)), String(x.n)); assert.equal(bookOf(ix, x.n).n, x.b); }
  const many = searchHadith('قال', ix, bk); assert.equal(many.hits.length, MAX_HITS); assert.equal(many.more, true);
  assert.equal(searchHadith('   ', ix, bk).hits.length, 0); assert.equal(searchHadith('zzqq', ix, bk).hits.length, 0);
  const nw = searchHadith('الدين النصيحة', index('nawawi'), all('nawawi'));
  assert.deepEqual(nw.hits.map(x => x.n), [7], 'an-Nawawi 7: "religion is sincere advice"');
});

let app, base;
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const get = (p, headers = {}) => new Promise((res, rej) => http.get(base + p, { headers }, r => { const c = []; r.on('data', d => c.push(d)); r.on('end', () => res({ r, body: Buffer.concat(c) })); }).on('error', rej));
before(async () => { app = createServer(loadConfig({}), { error() {}, warn() {}, log() {} }); base = 'http://127.0.0.1:' + await listen(app); });
after(() => { app?.close(); app?.closeAllConnections?.(); });

test('H4: the server sends a book compressed when the browser accepts gzip, and plain JSON otherwise', async () => {
  const want = book('nawawi', 1);
  const a = await get('/data/hadith/nawawi/1.json.gz', { 'Accept-Encoding': 'gzip, br' });
  assert.equal(a.r.statusCode, 200); assert.equal(a.r.headers['content-encoding'], 'gzip'); assert.match(a.r.headers['content-type'], /application\/json/);
  assert.match(a.r.headers.vary, /Accept-Encoding/);
  assert.deepEqual(JSON.parse(zlib.gunzipSync(a.body)), want);
  const p = await get('/data/hadith/nawawi/1.json.gz', { 'Accept-Encoding': 'identity' });
  assert.equal(p.r.headers['content-encoding'], undefined); assert.equal(+p.r.headers['content-length'], p.body.length);
  assert.deepEqual(JSON.parse(p.body), want);
  assert.equal((await get('/data/hadith/nawawi/99.json.gz')).r.statusCode, 404);
  assert.equal((await get('/hadith/bukhari/1')).r.statusCode, 200, 'the page itself is an app route');
});

test('H5: search engines: collections and real books are indexed with their names; unknown ones are not', async () => {
  const api = seo({}, null);
  const head = async p => (await api.head('<head><!--seo:start--><!--seo:end--></head>', p, 'https://ilm.example', true));
  assert.match(await head('/hadith'), /<title>हदीस की किताबें · Hadith collections/);
  assert.match(await head('/hadith/bukhari'), /<title>सहीह बुख़ारी · Sahih al-Bukhari/);
  const b = await head('/hadith/bukhari/1'); assert.match(b, /<title>Revelation · Sahih al-Bukhari 1/); assert.ok(!b.includes('noindex'));
  assert.match(await head('/hadith/muslim/0'), /<title>Introduction · Sahih Muslim 0/);
  for (const p of ['/hadith/xyz', '/hadith/bukhari/999', '/hadith/bukhari/0', '/hadith/bukhari/01', '/hadith/bukhari/abc']) assert.match(await head(p), /noindex/, p);
  const sm = await api.sitemap('https://ilm.example');
  for (const p of ['/hadith', '/hadith/bukhari', '/hadith/qudsi']) assert.ok(sm.includes(`${p}</loc>`), p);
});
