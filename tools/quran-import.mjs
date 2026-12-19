// Builds public/data/quran/ (the Arabic text of the Qur'an, no translation) from the Tanzil Quran Text (Simple,
// Version 1.1), downloaded from tanzil.net itself and checked with SHA-256 (of the verse lines; the copyright block
// below them carries the current year). Surah names, revelation place, juz starts and sajdas come from
// fawazahmed0/quran-api's info.json (The Unlicense), pinned to one commit and checked with SHA-256.
//
// The text is the Tanzil Project's (CC BY 3.0: verbatim copies only, source shown with a link to tanzil.net; their
// copyright block is copied, unchanged, into public/data/quran/LICENSE.txt). The only thing done: the Bismillah that the
// text puts in front of verse 1 of every surah except al-Fatiha and at-Tawba is kept separately (as Tanzil's own XML
// does) and shown above the surah, not as part of verse 1. In 95 and 97 Tanzil spells it with a shadda on the first
// letter (بِّسْمِ); that spelling is kept and shown for those two surahs (index.json: surahs[].bism).
//
// Cross-check: the text is compared, letter by letter, with an independent copy of Tanzil's Uthmani text (the SQLite
// file in the npm package quran@0.0.9, checked with SHA-256). After the usual differences between the simple and the
// Uthmani spelling are set aside (alif and hamza forms, small letters, diacritics), all 6236 verses must agree, except
// the two listed in KNOWN, whose differences are spelling only (checked by hand, see docs/QURAN_DATA.md).
//
//   node tools/quran-import.mjs            download (pinned), verify, cross-check, write the files
//   node tools/quran-import.mjs --check    the same, then compare with the files in the repository instead of writing
//   QURAN_CACHE=<dir>                      use files already downloaded there (same names as below)
//   NODE_USE_ENV_PROXY=1                   needed for the downloads where the network goes through an HTTPS proxy
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

export const SOURCE = { repo: 'https://github.com/fawazahmed0/quran-api', licence: 'The Unlicense (public domain)', commit: '93e6f64925ae76273520d636fcaaf061129f2316' };
export const TANZIL = {
  url: 'https://tanzil.net/pub/download/index.php?marks=true&sajdah=true&rub=false&tatweel=true&quranType=simple&outType=txt-2&agree=true',
  cacheName: 'quran-simple.txt', name: 'Tanzil Quran Text (Simple, Version 1.1)',
  versesSha256: '350d4c8df7214b761775a5e0fb5dace67fc4f4c52cb26d632d712549524b31b9',      // SHA-256 of the 6236 "sura|aya|text" lines joined with \n
};
export const FILES = {
  'info.json': '99c654caeea7c63bf9634703167ea0f806d90c55f98d23e2e82d3e3d1b74075c',
  'LICENSE': '6b0382b16279f26ff69014300541967a356a666eb0b91b422f6862f6b7dad17e',
};
export const CROSS = { url: 'https://registry.npmjs.org/quran/-/quran-0.0.9.tgz', sha256: '5af3d2d8c3c03cc9e426ea6b7755dfde3798814b231dd38bda8756a253f5a6eb', member: 'package/data/qurandb', memberSha256: '57155f79fa14a1ca7f02a30ecce7796e72ce408cfda92fcc169629ce62b043e1' };
export const KNOWN = ['21:88', '72:16'];
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data', 'quran');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// "sura|aya|text" lines and the copyright block (lines starting with #) of Tanzil's text download
export function parseTanzil(txt) {
  const lines = txt.replace(/^\uFEFF/, '').split(/\r?\n/), verses = [], notice = [];
  for (const l of lines) {
    if (l.startsWith('#')) { notice.push(l); continue; }
    if (!l.trim()) continue;
    const m = /^(\d{1,3})\|(\d{1,3})\|(.+)$/.exec(l);
    if (!m) throw new Error('unexpected line in the Tanzil text: ' + l.slice(0, 40));
    verses.push({ chapter: +m[1], verse: +m[2], text: m[3] });
  }
  if (!notice.some(l => l.includes('Tanzil Quran Text')) || !notice.some(l => /CHANGING IT IS NOT ALLOWED/.test(l))) throw new Error('the Tanzil copyright block is missing');
  return { quran: verses, notice: notice.join('\n'), versesSha256: sha(lines.filter(l => /^\d/.test(l)).join('\n')) };
}

export function build(edition, info) {
  const q = edition.quran, chapters = info.chapters;
  if (!Array.isArray(q) || q.length !== 6236) throw new Error('expected 6236 verses');
  if (!Array.isArray(chapters) || chapters.length !== 114) throw new Error('expected 114 surahs');
  const bismillah = q[0].text, bism = {};
  const surahs = {}; let i = 0;
  for (const ch of chapters) {
    const ayat = [];
    for (let v = 1; v <= ch.verses.length; v++, i++) {
      const x = q[i];
      if (!x || x.chapter !== ch.chapter || x.verse !== v) throw new Error(`${ch.chapter}:${v} out of order`);
      let text = x.text;
      if (v === 1 && ch.chapter !== 1 && ch.chapter !== 9) {
        // Tanzil writes the Bismillah of 95 and 97 with a shadda on the first letter (بِّسْمِ); that spelling is kept as-is
        const own = text.split(' ').slice(0, bismillah.split(' ').length).join(' ');
        if (own.replace(/\u0651/g, '') !== bismillah.replace(/\u0651/g, '') || own.split('\u0651').length - bismillah.split('\u0651').length > 1 || !text.startsWith(own + ' ')) throw new Error(`${ch.chapter}:1 has no Bismillah in front`);
        if (own !== bismillah) bism[ch.chapter] = own;
        text = text.slice(own.length + 1);
      }
      if (!/[ء-ي]/.test(text) || /[^؀-ۿݐ-ݿࢠ-ࣿ ]/.test(text)) throw new Error(`${ch.chapter}:${v}: unexpected characters`);
      ayat.push(text);
    }
    surahs[ch.chapter] = ayat;
  }
  if (i !== q.length) throw new Error('verses left over');
  if (q.find(x => x.chapter === 9 && x.verse === 1).text.startsWith(bismillah)) throw new Error('9:1 must not start with the Bismillah');
  const index = {
    total: 6236, bismillah,
    surahs: chapters.map(ch => ({ n: ch.chapter, ar: ch.arabicname, name: ch.name, en: ch.englishname, rev: ch.revelation === 'Mecca' ? 'makki' : 'madani', ayas: ch.verses.length, ...(bism[ch.chapter] ? { bism: bism[ch.chapter] } : {}) })),
    juz: info.juzs.references.map(j => [j.start.chapter, j.start.verse]),
    sajda: info.sajdas.references.map(s => [s.chapter, s.verse, s.obligatory ? 1 : 0]),
  };
  if (index.juz.length !== 30 || index.sajda.length !== 15) throw new Error('expected 30 juz and 15 sajdas');
  return { index, surahs };
}

// letters only, with the spelling differences between Tanzil's simple and Uthmani texts set aside
const FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ۦ': 'ي', 'ۥ': 'و', 'ص': 'س' };
export const skeleton = t => t.replace(/./gu, c => FOLD[c] || c).replace(/[^ء-غف-ي]/g, '').replace(/[اءيو]/g, '').replace(/ل+/g, 'ل');

export function crossCheck(surahs, rows /* [[chapter, verse, text]] from the Uthmani copy */) {
  if (rows.length !== 6236) throw new Error('cross-check: the Uthmani copy does not have 6236 verses');
  const bis = skeleton(rows.find(([c, v]) => c === 1 && v === 1)[2]), differ = [];
  for (const [c, v, text] of rows) {
    let u = skeleton(text);
    if (v === 1 && c !== 1 && c !== 9 && u.startsWith(bis)) u = u.slice(bis.length);
    const mine = surahs[c]?.[v - 1];
    if (mine === undefined || skeleton(mine) !== u) differ.push(`${c}:${v}`);
  }
  if (differ.join() !== KNOWN.join()) throw new Error(`cross-check: verses that differ from the Uthmani copy: ${differ.join(', ')} (expected ${KNOWN.join(', ')})`);
  return differ;
}

// one file out of an npm tarball (.tgz)
function untar(tgz, name) {
  const tar = zlib.gunzipSync(tgz);
  for (let o = 0; o + 512 <= tar.length;) {
    const n = tar.subarray(o, o + 100).toString().replace(/\0.*$/s, '');
    if (!n) break;
    const size = parseInt(tar.subarray(o + 124, o + 136).toString().replace(/\0.*$/s, '').trim() || '0', 8);
    if (n === name) return tar.subarray(o + 512, o + 512 + size);
    o += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error(`${name} not in the package`);
}

async function fetchBuf(url, cacheName, cache) {
  if (cache && fs.existsSync(path.join(cache, cacheName))) return fs.readFileSync(path.join(cache, cacheName));
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// LICENSE.txt with the same content: Tanzil's copyright line carries the current year ("2007-2026"), so a new year
// alone is not a change of the licence or the text (--check compares without it)
export const sameLicence = (a, b) => { const y = x => x.replace(/(Copyright \(C\) \d{4})-\d{4}/g, '$1-YYYY'); return y(a) === y(b); };
export const licenceText = notice => [
  `Qur'an text: ${TANZIL.name}, Tanzil Project - https://tanzil.net (downloaded from tanzil.net).`,
  'This app shows the text unchanged. The Bismillah in front of verse 1 is shown above each surah (not inside verse 1).',
  'The Tanzil copyright notice, as it comes with the text:',
  '',
  notice,
  '',
  `Surah names, Makki / Madani, juz and sajda data: ${SOURCE.repo} (info.json, commit ${SOURCE.commit}),`,
  'released under this licence:',
  '', '',
].join('\n');

const gz = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });

async function main() {
  const check = process.argv.includes('--check'), cache = process.env.QURAN_CACHE || '';
  const got = {};
  for (const [f, sum] of Object.entries(FILES)) {
    const buf = await fetchBuf(`https://raw.githubusercontent.com/fawazahmed0/quran-api/${SOURCE.commit}/${f}`, path.basename(f), cache);
    if (sha(buf) !== sum) throw new Error(`${f}: SHA-256 mismatch (${sha(buf)}) - refusing to use it`);
    got[f] = buf;
  }
  const tz = parseTanzil((await fetchBuf(TANZIL.url, TANZIL.cacheName, cache)).toString('utf8'));
  if (tz.versesSha256 !== TANZIL.versesSha256) throw new Error(`Tanzil text: SHA-256 of the verses is ${tz.versesSha256}, expected ${TANZIL.versesSha256} - refusing to use it (if Tanzil published a correction, check it and pin the new value)`);
  const { index, surahs } = build(tz, JSON.parse(got['info.json']));

  const tgz = await fetchBuf(CROSS.url, path.basename(CROSS.url), cache);
  if (sha(tgz) !== CROSS.sha256) throw new Error(`cross-check package: SHA-256 mismatch (${sha(tgz)})`);
  const db = untar(tgz, CROSS.member);
  if (sha(db) !== CROSS.memberSha256) throw new Error('cross-check database: SHA-256 mismatch');
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'quran-')), 'qurandb');
  fs.writeFileSync(tmp, db);
  const { DatabaseSync } = await import('node:sqlite');
  const conn = new DatabaseSync(tmp, { readOnly: true });
  const rows = conn.prepare('select chapter, verse, ar from ar order by chapter, verse').all().map(r => [r.chapter, r.verse, r.ar]);
  conn.close(); fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  crossCheck(surahs, rows);
  console.log('cross-check: all 6236 verses agree with the Uthmani copy, apart from the known spelling differences', KNOWN.join(', '));

  const files = { 'index.json': Buffer.from(JSON.stringify(index)), 'LICENSE.txt': Buffer.concat([Buffer.from(licenceText(tz.notice)), got.LICENSE]) };
  for (const [n, ayat] of Object.entries(surahs)) files[`${n}.json.gz`] = gz(ayat);
  // all 114 surahs in one file, for the verse search (one download instead of 114)
  files['all.json.gz'] = gz(Object.keys(surahs).sort((a, b) => a - b).map(n => surahs[n]));
  let bad = 0;
  if (check) {
    for (const [f, b] of Object.entries(files)) {
      const p = path.join(OUT, f), have = fs.existsSync(p) ? fs.readFileSync(p) : null;
      if (!have || !(f === 'LICENSE.txt' ? sameLicence(have.toString(), b.toString()) : have.equals(b))) { bad++; console.log('differs:', f); }
    }
  }
  else {
    // only this tool's own files: public/data/quran/tr (the translations) belongs to tools/translation-import.mjs
    fs.mkdirSync(OUT, { recursive: true });
    for (const f of fs.readdirSync(OUT)) if (/^(\d+\.json\.gz|all\.json\.gz|index\.json|LICENSE\.txt)$/.test(f)) fs.rmSync(path.join(OUT, f));
    for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), b);
  }
  console.log(check ? (bad ? `${bad} files differ` : 'same') : 'written', Object.keys(files).length, 'files');
  if (bad) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
