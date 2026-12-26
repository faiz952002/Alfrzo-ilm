// Builds public/data/quran/mushaf/ (the 604 pages of the Madinah Mushaf, line by line) and public/fonts/ (its font).
//
// Text, page breaks and line breaks: the King Fahd Glorious Quran Printing Complex's own release "UthmanicHafs v3.0"
// (Hafs, Uthmani spelling), as published word by word by quran.ws in the npm package @quran.ws/text (CC BY 4.0; it records
// the SHA-256 of the Complex's file). The font is the Complex's "KFGQPC HAFS Uthmanic Script" 3.0, unchanged: its licence
// allows free use, copying and distribution, and forbids selling or changing it - so it stays a .ttf, as it was released.
// Nothing in the text is written, corrected or generated here.
//
// Every run checks, and stops at the first difference:
//   1. letters: each of the 6236 ayat against our Tanzil text (public/data/quran/all.json.gz), letter by letter, after the
//      usual differences between the two spellings are set aside
//   2. pages and lines: the word on which each of the 8820 text lines and 604 pages starts, against two independent
//      layouts of the same printed edition (1441 AH): quran-madina-html and quran-qcf4
// In LINE_FIX the Word file of the release breaks a line one word later than the printed page; both layouts agree on the
// printed break, so that is used (the words and their order stay the same).
//
//   node tools/mushaf-import.mjs            download (pinned), verify, write the files
//   node tools/mushaf-import.mjs --check    the same, then compare with the files in the repository instead of writing
//   MUSHAF_CACHE=<dir>                      use files already downloaded there (quran-text.tgz, qmh.tgz, qcf4.tgz)
//   NODE_USE_ENV_PROXY=1                    needed for the downloads where the network goes through an HTTPS proxy
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
export const OUT = path.join(ROOT, 'data', 'quran', 'mushaf'), FONT = path.join(ROOT, 'fonts', 'UthmanicHafs-v3.ttf');
export const CHUNK = 20;   // pages in one file
export const PACK = {
  'quran-text': { url: 'https://registry.npmjs.org/@quran.ws/text/-/text-0.1.0.tgz', sha256: '1253ca645d602d93dc2a1aaf02cfdca362c434cc580f647b3d8206e4709650f0' },
  qmh: { url: 'https://registry.npmjs.org/quran-madina-html/-/quran-madina-html-2.2.2.tgz', sha256: 'a3cb8369387c460bf2ad7c2666704574d99869870dde264956a9bf71a9edb198' },
  qcf4: { url: 'https://registry.npmjs.org/quran-qcf4/-/quran-qcf4-1.1.0.tgz', sha256: '59ebe0b551f4948d4143970d88abd1dc05339a766ce76ea669455196efdd1207' },
};
export const FONT_SHA256 = '5c47602425fb4190327ab9e1a2e8ed2f53dceaf595d8ccc29ac32b8b209ad398';
const LINE_FIX = [[23, 50, 1], [74, 53, 2]];   // surah, ayah, words of the ayah that stay on the line before
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const gz = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });

function untar(tgz, want) {
  const tar = zlib.gunzipSync(tgz), out = {};
  for (let o = 0; o + 512 <= tar.length;) {
    const n = tar.subarray(o, o + 100).toString().replace(/\0.*$/s, ''); if (!n) break;
    const size = parseInt(tar.subarray(o + 124, o + 136).toString().replace(/\0.*$/s, '').trim() || '0', 8);
    if (want.includes(n)) out[n] = tar.subarray(o + 512, o + 512 + size);
    o += 512 + Math.ceil(size / 512) * 512;
  }
  for (const n of want) if (!out[n]) throw new Error(`${n} not in the package`);
  return out;
}
async function pack(name, files) {
  const c = process.env.MUSHAF_CACHE && path.join(process.env.MUSHAF_CACHE, name + '.tgz');
  const buf = c && fs.existsSync(c) ? fs.readFileSync(c) : Buffer.from(await (async r => { if (!r.ok) throw new Error(`${PACK[name].url}: HTTP ${r.status}`); return r.arrayBuffer(); })(await fetch(PACK[name].url)));
  if (sha(buf) !== PACK[name].sha256) throw new Error(`${name}: SHA-256 mismatch (${sha(buf)}) - refusing to use it`);
  return untar(buf, files.map(f => 'package/' + f));
}

// letters only, without vowels, small letters and the alif / hamza / ya / waw differences between the two spellings
const FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ص': 'س' };
export const letters = t => t.replace(/./gu, c => FOLD[c] || c).replace(/[^ء-غف-ي]/g, '').replace(/[اءيو]/g, '').replace(/ل+/g, 'ل');

export function build(d) {
  const W = d.words, A = d.ayah_starts, P = d.page_starts;
  if (W.length !== 77432 || A.length !== 6236 || P.length !== 604 || d.surahs.length !== 114) throw new Error('unexpected size of the text');
  const ayahAt = new Map(), endAt = new Set(), headAt = new Map(), refs = [];
  for (const su of d.surahs) for (let v = 1; v <= su.ayah_count; v++) {
    const i = A[su.first_ayah + v - 1]; ayahAt.set(i, [su.number, v]); if (i) endAt.add(i - 1); if (v === 1) headAt.set(i, su.number);
  }
  endAt.add(W.length - 1);
  let r = null; for (let i = 0; i < W.length; i++) { r = ayahAt.get(i) || r; refs.push(r); }
  const before = {}, after = {};
  for (const [i, k] of d.marks) { const m = d.mark_types[k]; if (m.side === 'before') before[i] = (before[i] || '') + m.sign + ' '; else after[i] = (after[i] || '') + m.sign; }
  const breaks = new Set(d.line_starts);
  for (const [s, v, n] of LINE_FIX) {
    const i = A[d.surahs[s - 1].first_ayah + v - 1]; let w = i + 1; while (!breaks.has(w)) w++;
    if (w !== i + n + 1) throw new Error(`${s}:${v}: the line break moved, look at LINE_FIX again`);
    breaks.delete(w); breaks.add(i + n);
  }
  const lines = [...breaks].sort((a, b) => a - b); if (lines.length !== 8820) throw new Error('expected 8820 lines');
  let x = 0;
  const pages = P.map((from, p) => {
    const to = P[p + 1] ?? W.length, out = [];
    while (x < lines.length && lines[x] < to) {
      const a = lines[x], b = lines[++x] ?? W.length, line = [];
      if (headAt.has(a)) { out.push(headAt.get(a)); if (![1, 9].includes(headAt.get(a))) out.push(0); }   // surah heading, Bismillah
      for (let i = a; i < b; i++) {
        const [s, v] = refs[i], w = (before[i] || '') + W[i] + (after[i] || ''), last = line.at(-1);
        if (last && last[0] === s && last[1] === v) last[2] += ' ' + w; else line.push([s, v, w]);
        if (endAt.has(i)) line.at(-1)[3] = 1;   // the ayah ends here: its number follows
      }
      out.push(line);
    }
    if (lines[x] !== undefined && lines[x] < to) throw new Error('page ' + (p + 1));
    if (refs[from][1] !== ayahAt.get(from)?.[1]) throw new Error(`page ${p + 1} does not start with an ayah`);
    if (out.length !== (p < 2 ? 8 : 15)) throw new Error(`page ${p + 1} has ${out.length} lines`);
    return out;
  });
  return { pages, starts: P.map(i => refs[i]), bismillah: W.slice(0, 4).join(' ') };
}

export function checkLetters(pages, all) {
  const mine = {}; for (const pg of pages) for (const l of pg) if (Array.isArray(l)) for (const [s, v, t] of l) mine[`${s}:${v}`] = (mine[`${s}:${v}`] || '') + t;
  const bad = []; all.forEach((su, i) => su.forEach((t, j) => { if (letters(mine[`${i + 1}:${j + 1}`] || '') !== letters(t)) bad.push(`${i + 1}:${j + 1}`); }));
  return bad;
}
// line -> words of each ayah on it, to compare with the other layouts
const shape = pages => { const m = new Map(); pages.forEach((pg, p) => pg.forEach((l, i) => { if (Array.isArray(l)) m.set(`${p + 1}/${i + 1}`, l.map(([s, v, t]) => `${s}:${v}x${t.split(' ').filter(w => w !== '۞').length}`).join(' ')); })); return m; };
export function checkLayouts(pages, qmh, qcf4) {
  const mine = shape(pages), a = new Map(), bad = [];
  qmh.lines.forEach((pg, p) => { const k = pg.map(l => l.k[0]).join(''), m = pages[p].map(l => (Array.isArray(l) ? 't' : l ? 's' : 'b')).join(''); if (k !== m) bad.push(`page ${p + 1}: ${k} / ${m}`); });
  qmh.suras.forEach((su, i) => { const off = su.ayas.length - pages.flat().filter(l => Array.isArray(l)).flat().reduce((n, [s, v]) => (s === i + 1 && v > n ? v : n), 0);
    su.ayas.forEach((ay, j) => { if (j < off) return; for (const r of ay.r) { const n = r.t.split(/\s+/).filter(w => !w.includes('۝') && w.replace(/[۞۩]/g, '')).length; if (n) { const key = `${r.p ?? ay.p}/${r.l}`; a.set(key, (a.has(key) ? a.get(key) + ' ' : '') + `${i + 1}:${j - off + 1}x${n}`); } } }); });
  for (const [k, v] of mine) if (a.get(k) !== v) bad.push(`line ${k}: ${v} / ${a.get(k)}`);
  if (a.size !== mine.size) bad.push(`${a.size} lines`);
  // quran-qcf4: on which page and line each ayah starts and ends
  const at = {}; for (const k of mine.keys()) for (const w of mine.get(k).split(' ')) { const key = w.split('x')[0]; (at[key] ||= []).push(k); }
  for (const [key, v] of Object.entries(qcf4)) { const l = v.lines.map(x => `${x.page ?? v.page}/${x.line}`); if (l.join() !== at[key].join()) bad.push(`${key}: ${at[key]} / ${l}`); }
  return bad;
}
// the one line where the other layout counts words differently (it writes لَّوۡ مَا as two words): same letters, same break
// the two ayat that every Uthmani text spells differently from the simple one (see docs/QURAN_DATA.md, "Cross-check")
export const KNOWN_LETTERS = ['21:88', '72:16'];
export const KNOWN = ['line 262/8: 15:6x3 15:7x5 / 15:6x3 15:7x6'];

async function main() {
  const src = await pack('quran-text', ['data/hafs.json', 'data/UthmanicHafs-v-3.0.ttf', 'LICENSE']), d = JSON.parse(src['package/data/hafs.json']), font = src['package/data/UthmanicHafs-v-3.0.ttf'];
  if (sha(font) !== FONT_SHA256) throw new Error('the font is not the released one');
  const { pages, starts, bismillah } = build(d);
  const l = checkLetters(pages, JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'quran', 'all.json.gz')))));
  if (l.join() !== KNOWN_LETTERS.join()) throw new Error('letters differ from the Tanzil text: ' + l.join(', '));
  console.log('letters: all 6236 ayat agree with the Tanzil text, apart from the two known spellings', KNOWN_LETTERS.join(', '));
  const qmh = JSON.parse((await pack('qmh', ['assets/db/v2/Madina-1441H.json']))['package/assets/db/v2/Madina-1441H.json']), qcf4 = JSON.parse((await pack('qcf4', ['verses.json']))['package/verses.json']);
  const bad = checkLayouts(pages, qmh, qcf4); if (bad.join('\n') !== KNOWN.join('\n')) throw new Error('layout differs:\n' + bad.join('\n'));
  console.log('layout: 604 pages and 8820 lines agree with both layouts of the printed edition');
  const files = { 'index.json': Buffer.from(JSON.stringify({ edition: 'KFGQPC Hafs v3.0 (1441 AH layout)', pages: 604, chunk: CHUNK, bismillah, starts })) };
  for (let i = 0; i * CHUNK < 604; i++) files[`${i + 1}.json.gz`] = gz(pages.slice(i * CHUNK, (i + 1) * CHUNK));
  files['LICENSE.txt'] = Buffer.from([
    "Qur'an text, page and line layout: King Fahd Glorious Quran Printing Complex (KFGQPC), Al-Madinah Al-Munawwarah - UthmanicHafs v3.0, riwayah of Hafs.",
    `Word-by-word edition: quran-text by quran.ws (npm @quran.ws/text 0.1.0), CC BY 4.0 - https://creativecommons.org/licenses/by/4.0/`,
    'The text is shown unchanged. The lines of two ayat (23:50, 74:53) are broken as on the printed page.', '',
    'Font: KFGQPC HAFS Uthmanic Script 3.0 (public/fonts/UthmanicHafs-v3.ttf), Copyright (c) 2010 King Fahd Glorious Quran Printing Complex, All Rights Reserved.',
    'Its licence: "Permission is hereby granted, Free of Cost, to any person obtaining a copy of this Font accompanying this license, the rights to Use, Copy, Distribute",',
    'on condition that it is not sold, modified, altered, translated, reverse engineered, decompiled or disassembled. The file is unchanged. https://fonts.qurancomplex.gov.sa/', ''].join('\n'));
  const check = process.argv.includes('--check'), all = [...Object.entries(files).map(([f, b]) => [path.join(OUT, f), b]), [FONT, font]]; let diff = 0;
  if (check) { for (const [f, b] of all) if (!fs.existsSync(f) || !fs.readFileSync(f).equals(b)) { diff++; console.log('differs:', path.basename(f)); } }
  else { fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.dirname(FONT), { recursive: true }); for (const [f, b] of all) fs.writeFileSync(f, b); }
  console.log(check ? (diff ? `${diff} files differ` : 'same') : 'written', all.length, 'files', Math.round(all.reduce((n, [, b]) => n + b.length, 0) / 1024), 'KB');
  if (diff) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
