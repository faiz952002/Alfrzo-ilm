// Builds public/data/dua/ from fitrahive/dua-dhikr (MIT licence), pinned to one commit and checked with SHA-256, so the
// text is exactly the published dataset: Arabic, transliteration, English meaning, notes, benefits and the source
// reference of each dua / dhikr. The MIT licence text is copied next to the data (public/data/dua/LICENSE.txt).
//
//   node tools/dua-import.mjs            download (pinned commit), verify, write the files
//   node tools/dua-import.mjs --check    rebuild in memory and compare with the files in the repository
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const SOURCE = { repo: 'https://github.com/fitrahive/dua-dhikr', licence: 'MIT', commit: '326251f2cf995587304bc55facd8322028d209e4' };
// published file -> SHA-256 at that commit
export const FILES = {
  'LICENSE': '6b75662c1fc76c9613b34e999ac790022124cd60868d9923bb80335155f765ec',
  'data/dua-dhikr/morning-dhikr/en.json': 'f7a7ff6feec4bcc40c1702489588f203c975eed5a650021e955a54cd47ef69e4',
  'data/dua-dhikr/evening-dhikr/en.json': '5ed94dce020fcc67fb0f5549b5781b9a0a89cd19a57c944809e88295f72a52a3',
  'data/dua-dhikr/dhikr-after-salah/en.json': '2a1b54c699a9b12771301abea169ec34e06c62773bc687b611f1c376f3ae95e5',
  'data/dua-dhikr/daily-dua/en.json': 'ecd0daf95b903df345347855c053a7eea94f70ad5882ac09e2af93d3a32b142c',
  'data/dua-dhikr/selected-dua/en.json': '23a3ca5cc31102dfb42a1641863d290b200eb3076b000f2ef8f10d7819b0659c',
};
export const CATEGORIES = ['morning-dhikr', 'evening-dhikr', 'dhikr-after-salah', 'daily-dua', 'selected-dua'];
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data', 'dua');

const str = v => (v === null || v === undefined ? '' : String(v).replace(/\r\n?/g, '\n').trim());
export function build(byCat) {   // { slug: [raw items] } -> { categories: [{ slug, items: [{ title, arabic, latin, meaning, notes, benefits, source }] }] }
  return { categories: CATEGORIES.map(slug => ({ slug, items: byCat[slug].map(x => {
    const it = { title: str(x.title), arabic: str(x.arabic), latin: str(x.latin), meaning: str(x.translation), notes: str(x.notes), benefits: str(x.benefits), source: str(x.source) };
    if (!it.title || !it.arabic) throw new Error(`${slug}: an entry without title or Arabic text`);
    return it;
  }) })) };
}

async function main() {
  const check = process.argv.includes('--check'), cache = process.env.DUA_CACHE || '';
  const got = {}, sums = {};
  for (const [f, sha] of Object.entries(FILES)) {
    let buf;
    if (cache && fs.existsSync(path.join(cache, f))) buf = fs.readFileSync(path.join(cache, f));
    else { const r = await fetch(`https://raw.githubusercontent.com/fitrahive/dua-dhikr/${SOURCE.commit}/${f}`); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); buf = Buffer.from(await r.arrayBuffer()); }
    const sum = crypto.createHash('sha256').update(buf).digest('hex'); sums[f] = sum;
    if (sha && sum !== sha) throw new Error(`${f}: SHA-256 mismatch (${sum}) - refusing to use it`);
    got[f] = buf;
  }
  const data = build(Object.fromEntries(CATEGORIES.map(c => [c, JSON.parse(got[`data/dua-dhikr/${c}/en.json`])])));
  const files = {
    'dua.json.gz': zlib.gzipSync(Buffer.from(JSON.stringify(data)), { level: 9, mtime: 0 }),
    'LICENSE.txt': Buffer.concat([Buffer.from(`Dua and dhikr data from ${SOURCE.repo} (commit ${SOURCE.commit}), used under this licence:\n\n`), got.LICENSE]),
  };
  let bad = 0;
  if (check) { for (const [f, b] of Object.entries(files)) { const p = path.join(OUT, f); if (!fs.existsSync(p) || !fs.readFileSync(p).equals(b)) { bad++; console.log('differs:', f); } } }
  else { fs.mkdirSync(OUT, { recursive: true }); for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), b); }
  for (const c of data.categories) console.log(c.slug, c.items.length);
  if (Object.values(FILES).some(s => !s)) console.log('SHA-256 values to pin:', JSON.stringify(sums, null, 1));
  if (bad) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
