// The Mushaf reader (public/data/quran/mushaf, built by tools/mushaf-import.mjs): all 604 pages against the surah list and
// our Tanzil text, the search for a page, the places of the words on a line, and the shape of a page being turned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { CHUNK, FONT_SHA256, letters } from '../tools/mushaf-import.mjs';
import { LINES, PAGES, arNum, ayatOf, chunkOf, fit, flowing, juzOf, mark, pageOf, printed } from '../public/js/mushafdata.js';
import { cut, fold, path, roll } from '../public/js/pageturn.js';
import { THEMES, themeOf } from '../public/js/mushaflook.js';

const PUB = new URL('../public/', import.meta.url).pathname, DIR = PUB + 'data/quran/';
const read = f => JSON.parse(f.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(DIR + f)) : fs.readFileSync(DIR + f));
const quran = read('index.json'), mu = read('mushaf/index.json'), text = read('all.json.gz');
const pages = Array.from({ length: Math.ceil(PAGES / CHUNK) }, (_, i) => read(`mushaf/${i + 1}.json.gz`)).flat();
const words = pages.flatMap((p, i) => p.flatMap(l => (Array.isArray(l) ? l.map(([s, v, x, end = 0]) => [s, v, x, end, i + 1]) : [])));

test('MU1: 604 pages of 15 lines hold every ayah once, in order, with the letters of our Quran text', () => {
  assert.equal(pages.length, 604); assert.equal(mu.starts.length, 604); assert.equal(mu.pages, 604);
  pages.forEach((p, i) => assert.equal(p.length, i < 2 ? 8 : LINES, `page ${i + 1}`));
  assert.equal(pages.flat().filter(Array.isArray).length, 8820, 'lines of text');
  const got = new Map(), ends = [];
  for (const [s, v, x, end] of words) {
    const k = `${s}:${v}`, last = [...got.keys()].at(-1); assert.ok(k === last || !got.has(k), `${k} is in one piece`);
    assert.ok(!ends.includes(k), `${k} goes on after its end`); got.set(k, (got.has(k) ? got.get(k) + ' ' : '') + x); if (end) ends.push(k);
    assert.ok(x && x === x.trim() && !/ {2}|\d|[٠-٩]/.test(x), k);
  }
  const all = quran.surahs.flatMap(x => Array.from({ length: x.ayas }, (_, i) => `${x.n ?? quran.surahs.indexOf(x) + 1}:${i + 1}`));
  assert.deepEqual([...got.keys()], all, 'the 6236 ayat in order'); assert.deepEqual(ends, all, 'each has its number');
  const differ = all.filter(k => { const [s, v] = k.split(':').map(Number); return letters(got.get(k)) !== letters(text[s - 1][v - 1]); });
  assert.deepEqual(differ, ['21:88', '72:16'], 'the two known spellings (docs/QURAN_DATA.md)');
});

test('MU2: surah headings and the Bismillah stand where they belong', () => {
  const heads = []; let next = null;
  pages.flat().forEach((l, i, a) => {
    if (l === 0) { assert.ok(typeof a[i - 1] === 'number' && a[i - 1] > 0, 'the Bismillah follows a heading'); return; }
    if (typeof l === 'number') { heads.push(l); next = l; assert.equal(a[i + 1] === 0, ![1, 9].includes(l), `Bismillah of ${l}`); return; }
    if (next) { assert.deepEqual(l[0].slice(0, 2), [next, 1], `surah ${next} begins under its heading`); next = null; }
  });
  assert.deepEqual(heads, Array.from({ length: 114 }, (_, i) => i + 1));
  assert.equal(letters(mu.bismillah), letters(quran.bismillah));
});

test('MU3: pages, juz and numbers are found', () => {
  pages.forEach((p, i) => assert.deepEqual(mu.starts[i], ayatOf(p)[0], `page ${i + 1}`));
  // where the printed Madinah Mushaf has them
  for (const [s, v, p] of [[1, 1, 1], [2, 1, 2], [2, 255, 42], [3, 1, 50], [18, 1, 293], [36, 1, 440], [55, 1, 531], [67, 1, 562], [78, 1, 582], [112, 1, 604], [114, 6, 604]]) assert.equal(pageOf(mu.starts, s, v), p, `${s}:${v}`);
  // an ayah over two pages: the page on which it begins
  const first = new Map(); for (const [s, v, , , p] of words) if (!first.has(`${s}:${v}`)) first.set(`${s}:${v}`, p);
  const wrong = [...first].filter(([k, p]) => pageOf(mu.starts, ...k.split(':').map(Number)) !== p).map(x => x.join(' ')); assert.deepEqual(wrong, []);
  assert.deepEqual(quran.juz.map((x, i) => juzOf(quran.juz, x[0] ?? x.s, x[1] ?? x.v) === i + 1).filter(x => !x), []);
  assert.deepEqual([chunkOf(1), chunkOf(20), chunkOf(21), chunkOf(604)], [1, 1, 2, 31]);
  assert.equal(arNum(286), '٢٨٦'); assert.equal(mark(7), '۝٧');
});

test('MU4: a line fills the page, larger letters keep every word', () => {
  assert.deepEqual(fit(10, 9, 10), { gap: 0, sx: 1, w: 10 });
  for (const [n, g] of [[15, 9], [16, 10], [16.9, 11], [18, 12], [20, 13]]) { const f = fit(n, g, 16.5); assert.ok(Math.abs((n + f.gap * g) * f.sx - 16.5) < 1e-9, `${n}`); assert.ok(f.sx <= 1.1 && f.gap > -0.08, `${n}`); }
  assert.deepEqual(fit(5, 3, 16.5), { gap: 0, sx: 1, w: 5 }, 'a short last line is not pulled apart');
  assert.equal(fit(18, 9, 16.5, true).w, 16.5, 'and a centred one never gets too wide');
  const measure = x => [...x].filter(c => /\p{L}/u.test(c)).length * 0.42 + (x[0] === '۝' ? 0.9 : 0);
  const same = ls => ls.flatMap(l => (l.segs ? l.segs.flatMap(s => s.words.map(w => `${s.s}:${s.v} ${w}`)) : [l.head ? '#' + l.head : 'b']));
  for (const p of [1, 2, 3, 50, 77, 187, 255, 377, 502, 604]) {
    const a = printed(pages[p - 1], measure, 0.22, 16.5, p < 3); assert.equal(a.length, pages[p - 1].length);
    for (const k of [1.15, 1.75, 2.5]) {
      const b = flowing(pages[p - 1], measure, 0.22, 16.5 / k); assert.deepEqual(same(b), same(a), `page ${p}, ${k}`);
      for (const l of b) if (l.segs) { assert.ok(l.w <= 16.5 / k + 1e-9); assert.notEqual(l.segs[0].words[0][0], '۝', 'a number does not stand alone at the start of a line'); }
    }
  }
});

test('MU5: the paper rolls and does not stretch', () => {
  const r = 20; let [x, z] = roll(0, r), len = 0; assert.deepEqual([x, z], [0, 0]);
  for (let d = 0.1; d <= Math.PI * r + 40; d += 0.1) { const [a, b] = roll(d, r); len += Math.hypot(a - x, b - z); x = a; z = b; assert.ok(z >= 0 && z <= 2 * r + 1e-9); }
  assert.ok(Math.abs(len - (Math.PI * r + 40)) < 0.2, 'its length stays');
  const W = 180, H = 290;
  for (const yc of [0, H]) for (let q = 0.02; q < 1; q += 0.02) { const f = fold(W, H, yc, ...path(W, H, yc, q), 24); for (const k of Object.keys(f)) if (typeof f[k] === 'number') assert.ok(Number.isFinite(f[k]), `${k} at ${q}`); }
  const [x0] = path(W, H, H, 0), [x1] = path(W, H, H, 1); assert.ok(Math.abs(x0 - W) < 1e-9 && Math.abs(x1 + W) < 1e-9, 'from one side to the other');
  const area = p => Math.abs(p.reduce((a, [x2, y2], i) => { const [x3, y3] = p[(i + 1) % p.length]; return a + x2 * y3 - x3 * y2; }, 0)) / 2, box = [[0, 0], [10, 0], [10, 10], [0, 10]];
  assert.ok(Math.abs(area(cut(box, 1, 0, 2, 5)) - 30) < 1e-9, 'a strip of the page');
});

test('MU6: ten colours that can be read, the unchanged font and its licence', () => {
  assert.deepEqual(THEMES.map(x => x.id), ['white', 'cream', 'softgreen', 'emerald', 'sky', 'lightblue', 'lavender', 'pink', 'beige', 'black']);
  const lum = c => { const h = c.length === 4 ? c.replace(/[^#]/g, '$&$&') : c, [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const x of THEMES) { const [a, b] = [lum(x.paper), lum(x.ink)]; assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 7, `${x.id}: contrast of the letters`); }
  assert.equal(themeOf('no such').id, 'cream');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(PUB + 'fonts/UthmanicHafs-v3.ttf')).digest('hex'), FONT_SHA256, 'the font is the file of the King Fahd Complex');
  const lic = fs.readFileSync(DIR + 'mushaf/LICENSE.txt', 'utf8'); assert.match(lic, /King Fahd Glorious Quran Printing Complex/); assert.match(lic, /CC BY 4\.0/); assert.match(lic, /The file is unchanged/);
});
