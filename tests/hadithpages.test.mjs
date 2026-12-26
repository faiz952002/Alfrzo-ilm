// The hadith on the pages of the book (public/js/hadithpages.js): with real chapters, at several sizes, every word of every
// hadith stands on a page once and in its order, no line is wider than the page and no page is overfull.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { arNum, firstOn, hadithPages, numWidth, pageOfHadith, paragraphs } from '../public/js/hadithpages.js';

const dir = new URL('../public/data/hadith/', import.meta.url);
const rows = (c, b) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`${c}/${b}.json.gz`, dir))));
const measure = x => [...x].filter(c => !/[\u064b-\u065f\u0670]/.test(c)).length * 0.42;    // a letter is about 0.42 em wide, a vowel sign has no width
const small = { fs: 10, measure: x => x.length * 0.6, space: 0.28 };
const lay = (r, o = {}) => hadithPages({ rows: r, title: 'Test title', width: 160, height: 250, fs: 11, space: 0.29, measure, small, ...o });
const words = text => paragraphs(text).flat();

test('every word of a hadith is on the pages once, in its order', () => {
  for (const [c, b] of [['bukhari', 1], ['muslim', 1], ['abudawud', 2], ['nawawi', 1], ['qudsi', 1], ['ibnmajah', 0], ['tirmidhi', 49]]) for (const fs_ of [11, 24]) {
    const r = rows(c, b), pages = lay(r, { fs: fs_ }), got = new Map();
    for (const p of pages) for (const l of p) if (l.k === 'ar') got.set(l.n, [...(got.get(l.n) || []), ...l.words]);
    for (const [n, text] of r) assert.deepEqual(got.get(n), words(text), `${c} ${b}: ${n}`);
    for (const [i, p] of pages.entries()) {
      assert.ok(p.length, 'no empty page'); let y = 0;
      for (const l of p) { assert.ok(l.y >= y - 1e-6, 'lines do not overlap'); y = l.y + l.h; if (l.k === 'ar') { assert.ok(l.len <= 160 / fs_ + 1e-6, `${c} ${b}: line too wide on page ${i}`); assert.ok(l.sx > 0.2 && l.sx <= 1.06 + 1e-9 && l.gap >= 0); } }
      assert.ok(y <= 250 + 0.02, `${c} ${b}: page ${i} is overfull (${y})`);
    }
    assert.equal(pages[0][0].k, 'head'); for (const [n] of [r[0], r[Math.floor(r.length / 2)], r.at(-1)]) assert.ok(pages[pageOfHadith(pages, n)].some(l => l.n === n && l.first), 'the page a hadith begins on');
    for (const p of pages) assert.ok(r.some(([n]) => n === firstOn(p)));
  }
});

test('the text is what the data says: only direction marks are left out, "<br>" is a new line', () => {
  assert.deepEqual(paragraphs('\u200fابجد هوز<br>حطي\u200e كلمن<br/> سعفص\n'), [['ابجد', 'هوز'], ['حطي', 'كلمن'], ['سعفص']]);
  assert.equal(arNum(1907.2), '١٩٠٧٫٢'); assert.ok(numWidth(1907, measure) > numWidth(8, measure));
  const l = lay([[1, 'ابجد هوز<br>حطي كلمن']], { title: '' })[0].filter(x => x.k === 'ar'); assert.deepEqual(l.map(x => [x.first, x.words.join(' ')]), [[true, 'ابجد هوز'], [false, 'حطي كلمن']]);
});

test('with a translation each hadith is followed by its own; a hadith without one stands alone', () => {
  const r = rows('nawawi', 1).slice(0, 6), tr = { rows: { 1: 'one two three '.repeat(20).trim(), 3: 'three\nnew line' }, fs: 9, line: 1.5, measure: x => x.length * 0.5, space: 0.28 }, pages = lay(r, { tr }), flat = pages.flat().filter(l => l.n !== undefined);
  assert.equal(flat.filter(l => l.k === 'tr' && l.n === 1).map(l => l.text).join(' '), tr.rows[1]); assert.deepEqual(flat.filter(l => l.k === 'tr' && l.n === 3).map(l => l.text), ['three', 'new line']); assert.ok(!flat.some(l => l.k === 'tr' && l.n === 2));
  for (const n of [1, 3]) { const i = flat.findIndex(l => l.k === 'tr' && l.n === n), last = flat.findLastIndex(l => l.k === 'ar' && l.n === n); assert.equal(i, last + 1, 'right under its hadith'); }
  for (const p of pages) for (const l of p) assert.ok(l.y + l.h <= 250.02);
});

test('translations offered on the site are complete in what they name (docs/HADITH_DATA.md)', () => {
  const list = JSON.parse(fs.readFileSync(new URL('tr.json', dir)));
  assert.ok(Array.isArray(list));
  for (const x of list) {
    for (const k of ['id', 'lang', 'dir', 'title', 'licence', 'url']) assert.equal(typeof x[k], 'string', k); assert.match(x.url, /^https:\/\//); assert.ok(x.licence.length > 3);
    for (const c of x.c) { const idx = JSON.parse(fs.readFileSync(new URL(`${c}/index.json`, dir))); for (const b of idx.books) assert.ok(fs.existsSync(new URL(`tr/${x.id}/${c}/${b.n}.json.gz`, dir)), `${x.id} ${c} ${b.n}`); }
  }
});
