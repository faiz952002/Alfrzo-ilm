// Builds public/data/hadith/ from the Arabic editions of fawazahmed0/hadith-api (released into the public domain,
// "The Unlicense"), pinned to one commit and checked with SHA-256, so the text is exactly the published dataset.
// Only the ARABIC text, the hadith numbers and the book (chapter) names are used. No translations (their copyright
// belongs to their publishers) and no grades are taken.
//
//   node tools/hadith-import.mjs            download (pinned commit), verify, write the files
//   node tools/hadith-import.mjs --check    rebuild in memory and compare with the files in the repository
//
// Output per collection: index.json (name, books with their first / last number and count) and one gzip file per book
// (<book>.json.gz = [[number, text], ...]), and all.json.gz with every book ({ book: [[number, text], ...] }) for the
// search; the server sends them as JSON with Content-Encoding: gzip.
import fs from 'node:fs';
import path from 'node:path';
import { withTitles } from './hadith-titles.mjs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const SOURCE = {
  repo: 'https://github.com/fawazahmed0/hadith-api', licence: 'The Unlicense (public domain)',
  commit: 'df57907be35291c91ad6a6691180e22ca9920784',
};
// edition -> SHA-256 of the downloaded file at that commit
export const EDITIONS = {
  bukhari: { file: 'ara-bukhari', sha256: 'e34a3402889ca378871da3c5984b7875c680920e93f1c8738ac7afe502179562' },
  muslim: { file: 'ara-muslim', sha256: '194073b24090c5368e4d14a3f55c9e0ef144c7437bd7e5aa83aa4d2bc54a8ea0' },
  abudawud: { file: 'ara-abudawud', sha256: '216139c5f40a8147e700d62ffa3b5b2fe45d0e034f86941a193c598c10056189' },
  tirmidhi: { file: 'ara-tirmidhi', sha256: '408028cd56329ed78edbe3ad443beb96b58e16c3e5bd49f9bc7b0eac77c8820f' },
  nasai: { file: 'ara-nasai', sha256: 'c705983c19bb089c87cd6531aff609bd94d862183ed0859115b0ff991826a956' },
  ibnmajah: { file: 'ara-ibnmajah', sha256: 'b406e6be81588ab0ec1ddbed32f5fd95bbcdda242c460d88331e82eb5c2bc0aa' },
  nawawi: { file: 'ara-nawawi', sha256: '91f559b90422005b768bb449426d87d2e6fabbb43ac3a31e5c24c50ca77465e6' },
  qudsi: { file: 'ara-qudsi', sha256: '8645482e46b9ab145b3a8b740ffc7dc6902cc1cc0a1845da35b2057ec23bb55a' },
};
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data', 'hadith');

const clean = s => String(s).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

export function build(raw) {   // raw: parsed edition JSON -> { index, books: { n: [[num, text]] }, dropped }
  // A hadith belongs to the book in its reference (reference.book). Some entries carry book 0 there: they go to the book
  // whose number range (metadata.section_details, from the dataset) holds their number. Book 0 is the introduction.
  const m = raw.metadata, books = {}, list = [];
  const ranges = Object.entries(m.section_details || {}).map(([k, v]) => [+k, v.hadithnumber_first, v.hadithnumber_last])
    .filter(([k, a, b]) => Number.isInteger(k) && k >= 0 && b > 0);
  let dropped = 0;
  for (const h of raw.hadiths) {
    const text = clean(h.text || ''); if (!text) continue;   // a few numbers have no Arabic text in the dataset: left out
    const n = h.hadithnumber, ref = h.reference?.book;
    let b = Number.isInteger(ref) && ref >= 1 ? ref : null;
    if (b === null) {   // no book in the entry: the book whose number range holds it
      const r = ranges.find(([, a, z]) => n >= a && n <= z);
      // a number in the one-number gap between two books (the previous ends at n - 1, the next starts at n + 1) is the
      // first hadith of the next book (e.g. al-Bukhari 521, the start of "Times of the Prayers")
      const gap = !r && ranges.some(([, , z]) => z === n - 1) ? ranges.find(([, a]) => a === n + 1) : null;
      b = r ? r[0] : gap ? gap[0] : null;
    }
    if (b === null) { dropped++; continue; }
    (books[b] ||= []).push([n, text]);
  }
  for (const b of Object.keys(books).map(Number).sort((x, y) => x - y)) {
    const rows = books[b].sort((x, y) => x[0] - y[0]);
    list.push({ n: b, title: String(m.sections?.[b] || '').trim() || (b === 0 ? 'Introduction' : ''), first: rows[0][0], last: rows[rows.length - 1][0], count: rows.length });
  }
  return { index: { name: m.name, books: list, total: list.reduce((a, x) => a + x.count, 0) }, books, dropped };
}
const gz = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });

async function main() {
  const check = process.argv.includes('--check'), cache = process.env.HADITH_CACHE || '';
  let bad = 0; const sums = {};
  for (const [id, e] of Object.entries(EDITIONS)) {
    let buf;
    if (cache && fs.existsSync(path.join(cache, e.file + '.json'))) buf = fs.readFileSync(path.join(cache, e.file + '.json'));
    else {
      const r = await fetch(`https://raw.githubusercontent.com/fawazahmed0/hadith-api/${SOURCE.commit}/editions/${e.file}.json`);
      if (!r.ok) throw new Error(`${e.file}: HTTP ${r.status}`);
      buf = Buffer.from(await r.arrayBuffer());
    }
    const sum = crypto.createHash('sha256').update(buf).digest('hex'); sums[id] = sum;
    if (e.sha256 && sum !== e.sha256) throw new Error(`${e.file}: SHA-256 mismatch (${sum}) - refusing to use it`);
    const { index, books, dropped } = build(JSON.parse(buf));
    if (dropped) throw new Error(`${e.file}: ${dropped} hadith could not be placed in a book`);
    const dir = path.join(OUT, id);
    const files = { 'index.json': Buffer.from(JSON.stringify(withTitles(id, index))) };
    for (const [n, rows] of Object.entries(books)) files[`${n}.json.gz`] = gz(rows);
    files['all.json.gz'] = gz(books);   // every book in one file, for the search (one download instead of one per book)
    if (check) {
      for (const [f, b] of Object.entries(files)) { const p = path.join(dir, f); if (!fs.existsSync(p) || !fs.readFileSync(p).equals(b)) { bad++; console.log('differs:', id, f); } }
    } else {
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), b);
    }
    console.log(id, index.name, index.books.length, 'books', index.total, 'hadith', sum);
  }
  if (!check) {
    fs.writeFileSync(path.join(OUT, 'collections.json'), JSON.stringify(Object.keys(EDITIONS)));
  }
  if (Object.values(EDITIONS).some(e => !e.sha256)) console.log('SHA-256 values to pin:', JSON.stringify(sums, null, 1));
  if (bad) { console.log(bad, 'files differ'); process.exit(1); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
