// Builds public/data/quran/ (the Arabic text of the Qur'an, no translation) from the Tanzil "Simple" text as published in
// fawazahmed0/quran-api (edition ara-quransimple, The Unlicense), pinned to one commit and checked with SHA-256, with
// the surah names, revelation place, juz starts and sajdas from the same repository's info.json.
//
// The text is the Tanzil Project's (tanzil.net, CC BY 3.0: verbatim copies only, source shown with a link to tanzil.net).
// The only thing done to it: the Bismillah that the source puts in front of verse 1 of every surah except al-Fatiha and
// at-Tawba is kept separately (as Tanzil's own XML does) and shown above the surah, not as part of verse 1.
//
// Cross-check: the text is compared, letter by letter, with an independent copy of Tanzil's Uthmani text (the SQLite
// file in the npm package quran@0.0.9, checked with SHA-256). After the usual differences between the simple and the
// Uthmani spelling are set aside (alif and hamza forms, small letters, diacritics), all 6236 verses must agree, except
// the two listed in KNOWN, whose differences are spelling only (checked by hand, see docs/QURAN_DATA.md).
//
//   node tools/quran-import.mjs            download (pinned), verify, cross-check, write the files
//   node tools/quran-import.mjs --check    the same, then compare with the files in the repository instead of writing
//   QURAN_CACHE=<dir>                      use files already downloaded there (same names as below)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

export const SOURCE = { repo: 'https://github.com/fawazahmed0/quran-api', licence: 'The Unlicense (public domain)', commit: '93e6f64925ae76273520d636fcaaf061129f2316' };
export const FILES = {
  'editions/ara-quransimple.json': 'e430798cdda553f703b54f5601835bbbd8e9a81dce3db42c7e6f09314a4ec3cb',
  'info.json': '99c654caeea7c63bf9634703167ea0f806d90c55f98d23e2e82d3e3d1b74075c',
  'LICENSE': '6b0382b16279f26ff69014300541967a356a666eb0b91b422f6862f6b7dad17e',
};
export const CROSS = { url: 'https://registry.npmjs.org/quran/-/quran-0.0.9.tgz', sha256: '5af3d2d8c3c03cc9e426ea6b7755dfde3798814b231dd38bda8756a253f5a6eb', member: 'package/data/qurandb', memberSha256: '57155f79fa14a1ca7f02a30ecce7796e72ce408cfda92fcc169629ce62b043e1' };
export const KNOWN = ['21:88', '72:16'];
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data', 'quran');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

export function build(edition, info) {
  const q = edition.quran, chapters = info.chapters;
  if (!Array.isArray(q) || q.length !== 6236) throw new Error('expected 6236 verses');
  if (!Array.isArray(chapters) || chapters.length !== 114) throw new Error('expected 114 surahs');
  const bismillah = q[0].text, prefix = bismillah + ' ';
  const surahs = {}; let i = 0;
  for (const ch of chapters) {
    const ayat = [];
    for (let v = 1; v <= ch.verses.length; v++, i++) {
      const x = q[i];
      if (!x || x.chapter !== ch.chapter || x.verse !== v) throw new Error(`${ch.chapter}:${v} out of order`);
      let text = x.text;
      if (v === 1 && ch.chapter !== 1 && ch.chapter !== 9) {
        if (!text.startsWith(prefix)) throw new Error(`${ch.chapter}:1 has no Bismillah in front`);
        text = text.slice(prefix.length);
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
    surahs: chapters.map(ch => ({ n: ch.chapter, ar: ch.arabicname, name: ch.name, en: ch.englishname, rev: ch.revelation === 'Mecca' ? 'makki' : 'madani', ayas: ch.verses.length })),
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

export const licenceText = () => [
  'Qur\'an text: Tanzil Quran Text (Simple), Tanzil Project - https://tanzil.net',
  'Licence: Creative Commons Attribution 3.0. Verbatim copies only - changing the text is not allowed; the source',
  '(Tanzil Project) must be shown, with a link to tanzil.net so readers can follow corrections.',
  'This app shows the text unchanged. The Bismillah in front of verse 1 is shown above each surah (not inside verse 1).',
  '',
  `Taken from ${SOURCE.repo} (edition ara-quransimple, commit ${SOURCE.commit}), with the surah names, juz and sajda`,
  'data from the same repository (info.json). That repository is released under this licence:',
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
  const { index, surahs } = build(JSON.parse(got['editions/ara-quransimple.json']), JSON.parse(got['info.json']));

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

  const files = { 'index.json': Buffer.from(JSON.stringify(index)), 'LICENSE.txt': Buffer.concat([Buffer.from(licenceText()), got.LICENSE]) };
  for (const [n, ayat] of Object.entries(surahs)) files[`${n}.json.gz`] = gz(ayat);
  let bad = 0;
  if (check) { for (const [f, b] of Object.entries(files)) { const p = path.join(OUT, f); if (!fs.existsSync(p) || !fs.readFileSync(p).equals(b)) { bad++; console.log('differs:', f); } } }
  else { fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true }); for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), b); }
  console.log(check ? (bad ? `${bad} files differ` : 'same') : 'written', Object.keys(files).length, 'files');
  if (bad) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
