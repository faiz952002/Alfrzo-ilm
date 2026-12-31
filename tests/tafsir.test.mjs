// The tafsirs (public/data/quran/tafsir, built by tools/tafsir-import.mjs from QuranEnc.com's API), what the page shows
// for a verse, the recitation's verse numbers and addresses, and the list of files kept for offline reading.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { TAFSIRS, TYPES, BROWSE, buildVerses, buildRows, digest, infoText } from '../tools/tafsir-import.mjs';
import { securityHeaders } from '../server/security.js';

const DIR = new URL('../public/data/quran/', import.meta.url).pathname;
const quran = JSON.parse(fs.readFileSync(DIR + 'index.json'));
const tf = (id, n) => JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + `tafsir/${id}/${n}.json.gz`)));
// the page's modules need a few browser names to load
globalThis.document ??= { documentElement: {}, addEventListener() {} }; globalThis.window ??= globalThis; globalThis.location ??= { origin: 'https://example.org' };
const { tafsirOf } = await import('../public/js/qurantafsir.js');
const { RECITERS, verseNo, audioUrl } = await import('../public/js/quranaudio.js');
const { MB } = await import('../public/js/quranoffline.js');
const { ALL, ARABIC, SURAHS, trFiles, tfFiles, jobsFor } = await import('../public/js/quranfiles.js');
const { packs } = await import('../tools/quran-pack.mjs');

test('TF1: the import keeps the text as it is and refuses anything unexpected', () => {
  const v = n => ({ result: Array.from({ length: n }, (_, i) => ({ sura: '3', aya: String(i + 1), translation: ` text ${i + 1} `, footnotes: null })) });
  assert.deepEqual(buildVerses('x', 3, 2, v(2)), [' text 1 ', ' text 2 ']);
  assert.throws(() => buildVerses('x', 3, 3, v(2)), /expected 3 verses, found 2/);
  assert.throws(() => buildVerses('x', 4, 2, v(2)), /not 4:1/);
  const e = v(2); e.result[1].translation = ' '; assert.throws(() => buildVerses('x', 3, 2, e), /3:2 has no text/);
  const f = v(2); f.result[0].footnotes = 'a note'; assert.throws(() => buildVerses('x', 3, 2, f), /footnotes/);
  const row = (a, b, type, text) => ({ id: 1, sura: 3, from_aya: a, to_aya: b, type, text });
  assert.deepEqual(buildRows('x', 3, 3, { result: [row(0, 0, 'اسم السورة', 'N'), row(1, 3, 'المقطع', 'P'), row(1, 2, 'تفسير آية', ' A ')] }), [[0, 0, 'x', 'N'], [1, 3, 'p', 'P'], [1, 2, 'a', ' A ']]);
  assert.throws(() => buildRows('x', 3, 3, { result: [row(1, 2, 'تفسير آية', 'A')] }), /3:3 is missing/);
  assert.throws(() => buildRows('x', 3, 3, { result: [row(1, 4, 'تفسير آية', 'A')] }), /unexpected row/);
  assert.throws(() => buildRows('x', 3, 3, { result: [row(1, 3, 'شيء', 'A')] }), /unknown kind of row/);
});

test('TF2: the committed tafsirs: pinned, credited, complete, and every verse has an explanation to show', () => {
  const index = JSON.parse(fs.readFileSync(DIR + 'tafsir/index.json'));
  assert.deepEqual(index.map(x => [x.id, x.lang]), [['hindi_mokhtasar', 'hi'], ['urdu_saadi', 'ur'], ['arabic_saadi', 'ar']]);
  for (const t of TAFSIRS) {
    const x = index.find(y => y.id === t.id), all = quran.surahs.map(s => tf(t.id, s.n));
    assert.deepEqual(x, { id: t.id, lang: t.lang, dir: t.dir, title: t.title, by: t.by, version: t.version, url: BROWSE(t.id), rows: t.kind === 'tafsir' });
    assert.equal(digest(all), t.sha256, `${t.id}: as pinned`);
    assert.equal(fs.readFileSync(DIR + `tafsir/${t.id}/INFO.txt`, 'utf8'), infoText(t));
    let near = 0;
    quran.surahs.forEach((s, i) => {
      const used = new Set();
      for (let v = 1; v <= s.ayas; v++) {
        const r = tafsirOf(x, all[i], v);
        assert.ok(r && r.parts.length && r.parts.every(p => p.trim()), `${t.id} ${s.n}:${v}`);
        if (r.near) near++; else assert.ok(r.from <= v && v <= r.to, `${t.id} ${s.n}:${v}`);
        r.parts.forEach(p => used.add(p));
      }
      // nothing the book says about verses is left out (headings, stars and the passage itself are not shown;
      // surah 87 has one row before its first explanation: the Bismillah alone)
      if (x.rows) for (const [k, r] of all[i].entries()) if ('ac'.includes(r[2]) && r[3].trim() && !(s.n === 87 && k === 2 && r[0] === 0)) assert.ok(used.has(r[3]), `${t.id} ${s.n}: ${r[3].slice(0, 40)}`);
    });
    assert.ok(near <= 19, `${t.id}: ${near} verses are explained only with the verse next to them`);
  }
  assert.deepEqual([...new Set(Object.values(TYPES))].sort(), ['a', 'b', 'c', 'p', 'x']);
});

test('TF3: which rows are shown for a verse', () => {
  const x = { rows: true }, d = [[0, 0, 'x', 'name'], [1, 4, 'p', 'verses'], [0, 0, 'b', 'before'], [1, 1, 'a', 'one'], [2, 3, 'a', 'two and three'], [0, 0, 'c', 'lessons'], [0, 0, 'x', '* * *']];
  assert.deepEqual(tafsirOf(x, d, 1), { from: 1, to: 1, near: false, parts: ['before', 'one'] });
  assert.deepEqual(tafsirOf(x, d, 3), { from: 2, to: 3, near: false, parts: ['two and three', 'lessons'] });
  assert.deepEqual(tafsirOf(x, d, 4), { from: 2, to: 3, near: true, parts: ['two and three', 'lessons'] });
  assert.deepEqual(tafsirOf({ rows: false }, ['A', 'B'], 2), { from: 2, to: 2, near: false, parts: ['B'] });
});

test('TF4: the recitation: the CDN\'s verse numbers, sound allowed from that one host only', () => {
  assert.equal(verseNo(quran.surahs, 1, 1), 1); assert.equal(verseNo(quran.surahs, 2, 255), 262); assert.equal(verseNo(quran.surahs, 114, 6), 6236);
  assert.equal(audioUrl(RECITERS[0], 262, 128), 'https://cdn.islamic.network/quran/audio/128/ar.alafasy/262.mp3');
  assert.equal(new Set(RECITERS.map(r => r.id)).size, RECITERS.length);
  const csp = securityHeaders({ supabaseUrl: '', trustProxy: false }, { headers: {}, socket: {} })['Content-Security-Policy'];
  assert.match(csp, /media-src 'self' blob: https:\/\/cdn\.islamic\.network;/); assert.equal(csp.split('cdn.islamic.network').length, 2, 'not for scripts, pictures or data');
});

test('TF5: "download": every file on the list exists, and the sizes shown are right', () => {
  const index = JSON.parse(fs.readFileSync(DIR + 'pack/index.json')), size = l => jobsFor(l, index).reduce((n, j) => n + j.size[0], 0) / 1e6;
  const near = (id, l) => { assert.ok(Math.abs(size(l) - MB[id]) <= 0.05, `${id}: ${size(l).toFixed(2)} MB, shown as ${MB[id]}`); for (const f of l) assert.ok(fs.existsSync(new URL('../public' + f, import.meta.url)), f); };
  near('arabic', ARABIC);
  for (const x of JSON.parse(fs.readFileSync(DIR + 'tr/index.json'))) near(x.id, trFiles(x.id));
  for (const x of JSON.parse(fs.readFileSync(DIR + 'tafsir/index.json'))) near(x.id, tfFiles(x.id));
  const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /const READ = 'alfrzo-read-v1'/, 'the cache the page writes to is the one the service worker reads');
  const kept = new RegExp(sw.match(/const READ_FILES = \/(.+)\/;/)[1]); for (const f of ARABIC) assert.match(f, kept);
  assert.ok(!kept.test('/data/quran/pack/mushaf-1.json.gz') && !kept.test('/data/quran/pack/index.json'), 'a pack is not kept a second time');
});

test('TF6: the packs of the download hold exactly the files, and the phone can take them apart', () => {
  const pub = f => fs.readFileSync(new URL('../public' + f, import.meta.url)), un = f => zlib.gunzipSync(pub(f)).toString('utf8');
  const index = JSON.parse(pub('/data/quran/pack/index.json')), ids = d => JSON.parse(pub(`/data/quran/${d}/index.json`)).map(x => x.id);
  const all = [...ARABIC, ...ids('tr').flatMap(trFiles), ...ids('tafsir').flatMap(tfFiles)], jobs = jobsFor(all, index);
  assert.deepEqual(jobs.flatMap(j => j.gives).sort(), [...all].sort(), 'every file comes once'); assert.ok(jobsFor([...ARABIC, ...trFiles('hindi_omari'), ...tfFiles('hindi_mokhtasar')], index).length <= 26, 'few trips to the server');
  for (const j of jobs) {
    const body = pub(j.u), text = j.u.endsWith('.gz') ? un(j.u) : null;
    assert.equal(text == null ? body.length : Buffer.byteLength(text), j.size[1], j.u); if (!j.u.endsWith('.ttf')) assert.equal(body.length, j.size[0], j.u);
    if (!j.pack) continue;
    const l = text.split('\n'); assert.equal(l[0], '{'); assert.equal(l.length, j.gives.length + 3); JSON.parse(text);
    j.gives.forEach((f, i) => assert.equal(l[i + 1].replace(/,$/, ''), `${JSON.stringify(f)}:${un(f)}`, f));
  }
  JSON.parse(un(ALL)).forEach((s, i) => assert.equal(JSON.stringify(s), un(SURAHS[i]), `surah ${i + 1} from the file with all of them`));
  // built from the files as they are now (tools/quran-pack.mjs)
  for (const [u, b] of packs()) if (u.endsWith('.gz')) assert.equal(un(u), zlib.gunzipSync(b).toString('utf8'), `${u}: run node tools/quran-pack.mjs`); else assert.deepEqual(index.packs, JSON.parse(b).packs);
});
