// Builds public/data/names/ (the 99 Names of Allah) from wnr-code/asmaul_husna (MIT licence), file v2/asmaul_husna.json,
// pinned to one commit and checked with SHA-256. v2 follows the usual order of the list narrated by at-Tirmidhi
// (ar-Rahman ... as-Sabur, al-Ahad included); v1 of the same repository does not, so it is not used.
// Used: the Arabic name, its transliteration, the English meaning and the Qur'an references. The Indonesian texts
// are left out (not for this app's readers). The MIT licence text is copied next to the data.
//
//   node tools/names-import.mjs            download (pinned commit), verify, write the files
//   node tools/names-import.mjs --check    rebuild in memory and compare with the files in the repository
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const SOURCE = { repo: 'https://github.com/wnr-code/asmaul_husna', licence: 'MIT', commit: '6dad7b4fffe28a08d95f18d238c1bb81742baac7' };
export const FILES = { 'LICENSE': '76c272b8d7ccec0f9ff4cf5f9651bf20d5c5a466931bf9bc69921c854704cc79', 'v2/asmaul_husna.json': '251ecf17d923e82d4d00bbe2e0916af00e2d37d8039e4ce9e05c275c0bdc01b0' };
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data', 'names');

const str = v => String(v ?? '').trim();
export function build(raw) {
  const list = raw.asmaul_husna;
  if (!Array.isArray(list) || list.length !== 99) throw new Error('expected 99 names');
  return list.map((x, i) => {
    if (x.id !== i + 1) throw new Error(`name ${i + 1}: out of order`);
    const n = { n: x.id, arabic: str(x.arabic), latin: str(x.latin), meaning: str(x.en), refs: (x.faedah?.referensi || []).map(str).filter(Boolean) };
    if (!/[؀-ۿ]/.test(n.arabic) || !n.latin || !n.meaning) throw new Error(`name ${x.id}: missing field`);
    return n;
  });
}

async function main() {
  const check = process.argv.includes('--check'), cache = process.env.NAMES_CACHE || '';
  const got = {};
  for (const [f, sha] of Object.entries(FILES)) {
    let buf;
    if (cache && fs.existsSync(path.join(cache, f))) buf = fs.readFileSync(path.join(cache, f));
    else { const r = await fetch(`https://raw.githubusercontent.com/wnr-code/asmaul_husna/${SOURCE.commit}/${f}`); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); buf = Buffer.from(await r.arrayBuffer()); }
    const sum = crypto.createHash('sha256').update(buf).digest('hex');
    if (sum !== sha) throw new Error(`${f}: SHA-256 mismatch (${sum}) - refusing to use it`);
    got[f] = buf;
  }
  const files = {
    'names.json': Buffer.from(JSON.stringify(build(JSON.parse(got['v2/asmaul_husna.json'])))),
    'LICENSE.txt': Buffer.concat([Buffer.from(`The 99 Names data from ${SOURCE.repo} (commit ${SOURCE.commit}), used under this licence:\n\n`), got.LICENSE]),
  };
  let bad = 0;
  if (check) { for (const [f, b] of Object.entries(files)) { const p = path.join(OUT, f); if (!fs.existsSync(p) || !fs.readFileSync(p).equals(b)) { bad++; console.log('differs:', f); } } }
  else { fs.mkdirSync(OUT, { recursive: true }); for (const [f, b] of Object.entries(files)) fs.writeFileSync(path.join(OUT, f), b); }
  console.log(check ? (bad ? 'differs' : 'same') : 'written', Object.keys(files).join(', '));
  if (bad) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
