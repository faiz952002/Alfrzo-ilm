// Builds public/data/quran/tafsir/ (explanations of the Qur'an, verse by verse) from QuranEnc.com's API. QuranEnc has
// no versioned files for these, so the import asks for the 114 surahs, checks each one against the Arabic text's verse
// counts and compares the SHA-256 of everything read with the one pinned here. The text is kept exactly as it comes.
//
//   hindi_mokhtasar   Al-Mukhtasar in Interpreting the Noble Quran, in Hindi   one text per verse
//   urdu_saadi        Tafsir As-Saadi, in Urdu                                 rows for a verse, a passage or the surah
//   arabic_saadi      Tafsir As-Saadi, the Arabic original                     the same
// QuranEnc has no English tafsir (checked 2026-12-23): the page says so instead of offering something else.
//
// QuranEnc's terms for re-publishing (https://quranenc.com/en/home#terms) are kept as for the translations
// (tools/translation-import.mjs): no change to the text, publisher, source and version shown, no ads.
//
//   node tools/tafsir-import.mjs            download, verify, write the files
//   node tools/tafsir-import.mjs --check    the same, then compare with the files in the repository
//   QURAN_TAFSIR_CACHE=<dir>                use answers already downloaded there (<id>-<surah>.json)
//   NODE_USE_ENV_PROXY=1                    needed for the downloads where the network goes through an HTTPS proxy
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

export const BROWSE = id => `https://quranenc.com/en/browse/${id}`;
// title and author: as on the tafsir's page on QuranEnc.com
export const TAFSIRS = [
  { id: 'hindi_mokhtasar', lang: 'hi', dir: 'ltr', version: '1.0.0', kind: 'translation', sha256: '38f3b728c6459cf39768ef98551566048c8533ebd91db5957c47e09bdec0c167',
    title: 'Hindi Translation of Al-Mukhtasar in Interpreting the Noble Quran', by: 'Tafsir Center for Quranic Studies' },
  { id: 'urdu_saadi', lang: 'ur', dir: 'rtl', version: '1.0.0', kind: 'tafsir', sha256: '93ea9c81b3bb77d23772cb0d66335579e2fdb883cf48f505852551298350a4b9',
    title: 'الترجمة الأردية - تفسير السعدي', by: 'عبد الرحمن بن ناصر السعدي' },
  { id: 'arabic_saadi', lang: 'ar', dir: 'rtl', version: '1.0.0', kind: 'tafsir', sha256: 'd7ef8871dad9d69632bfe615bde69ecdccac656af32685424b14a6f6b991a9e2',
    title: 'تفسير السعدي - تيسير الكريم الرحمن في تفسير كلام المنان', by: 'عبد الرحمن بن ناصر السعدي' },
];
// what a row of As-Saadi's tafsir is. The page shows "a" (the explanation of verses) with the "b" rows before it and the
// "c" rows after it; "p" is the passage itself (the verses, already on the page), "x" headings, stars and volume notes
export const TYPES = {
  'تفسير آية': 'a', 'تكملة تفسير الآية': 'a',
  'تمهيد للآيات': 'b', 'تمهيد للمقطع': 'b', 'تفسير البسملة': 'b',
  'خاتمة السورة': 'c', 'خاتمة للآيات السابقة': 'c', 'فوائد للآيات': 'c', 'فوائد للسورة': 'c', 'فصل': 'c', 'اقتباس': 'c',
  'المقطع': 'p', 'اسم السورة': 'x', 'مكان نزول السورة': 'x', 'البسملة': 'x', 'نجوم': 'x', 'مقدمة المجلد': 'x', 'خاتمة المجلد': 'x',
};

// one surah of Al-Mukhtasar: [text of verse 1, ...]
export function buildVerses(id, n, ayas, answer) {
  const rows = answer?.result;
  if (!Array.isArray(rows) || rows.length !== ayas) throw new Error(`${id} ${n}: expected ${ayas} verses, found ${rows?.length}`);
  return rows.map((r, i) => {
    if (Number(r.sura) !== n || Number(r.aya) !== i + 1) throw new Error(`${id}: row ${i + 1} is not ${n}:${i + 1}`);
    if (typeof r.translation !== 'string' || !r.translation.trim()) throw new Error(`${id}: ${n}:${i + 1} has no text`);
    if (r.footnotes) throw new Error(`${id}: ${n}:${i + 1} has footnotes, which this import does not keep`);
    return r.translation;
  });
}
// one surah of As-Saadi: [[from, to, type letter, text], ...] in the book's order; rows about the surah have from 0
export function buildRows(id, n, ayas, answer) {
  const rows = answer?.result;
  if (!Array.isArray(rows) || !rows.length) throw new Error(`${id} ${n}: no rows`);
  const seen = new Set();
  const out = rows.map(r => {
    const a = Number(r.from_aya), b = Number(r.to_aya), k = TYPES[r.type];
    if (Number(r.sura) !== n || !Number.isInteger(a) || !Number.isInteger(b) || b < a || b > ayas) throw new Error(`${id}: unexpected row ${r.id} in surah ${n}`);
    if (!k) throw new Error(`${id}: unknown kind of row "${r.type}" in surah ${n}`);
    if (typeof r.text !== 'string') throw new Error(`${id}: row ${r.id} has no text`);
    if (a > 0) for (let v = a; v <= b; v++) seen.add(v);
    return [a, b, k, r.text];
  });
  for (let v = 1; v <= ayas; v++) if (!seen.has(v)) throw new Error(`${id}: ${n}:${v} is missing`);
  return out;
}
export const infoText = x => [
  `${x.title} (version ${x.version})`, x.by, `Source: QuranEnc.com - ${BROWSE(x.id)}`,
  'Shown in this app as it comes from QuranEnc.com, with no change, addition or deletion.', '',
].join('\n');

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data', 'quran');
const OUT = path.join(ROOT, 'tafsir');
const gz = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });
export const digest = surahs => crypto.createHash('sha256').update(JSON.stringify(surahs)).digest('hex');

async function answerOf(x, n, cache) {
  const f = cache && path.join(cache, `${x.id}-${n}.json`);
  if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f));
  const url = `https://quranenc.com/api/v1/${x.kind}/sura/${x.id}/${n}`, r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}
async function main() {
  const check = process.argv.includes('--check'), cache = process.env.QURAN_TAFSIR_CACHE || '';
  const ayas = JSON.parse(fs.readFileSync(path.join(ROOT, 'index.json'))).surahs.map(s => s.ayas);
  const files = {}, index = [];
  for (const x of TAFSIRS) {
    const surahs = [];
    for (let n = 1; n <= 114; n++) surahs.push((x.kind === 'translation' ? buildVerses : buildRows)(x.id, n, ayas[n - 1], await answerOf(x, n, cache)));
    const d = digest(surahs);
    if (d !== x.sha256) throw new Error(`${x.id}: SHA-256 mismatch (${d}) - QuranEnc.com changed the text, look at it before pinning it`);
    surahs.forEach((s, i) => { files[`${x.id}/${i + 1}.json.gz`] = gz(s); });
    files[`${x.id}/INFO.txt`] = Buffer.from(infoText(x));
    index.push({ id: x.id, lang: x.lang, dir: x.dir, title: x.title, by: x.by, version: x.version, url: BROWSE(x.id), rows: x.kind === 'tafsir' });
    console.log(`${x.id} ${x.version}: 114 surahs`);
  }
  files['index.json'] = Buffer.from(JSON.stringify(index));
  let bad = 0;
  if (check) { for (const [f, b] of Object.entries(files)) { const p = path.join(OUT, f); if (!fs.existsSync(p) || !fs.readFileSync(p).equals(b)) { bad++; console.log('differs:', f); } } }
  else {
    fs.rmSync(OUT, { recursive: true, force: true });
    for (const [f, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), b); }
  }
  console.log(check ? (bad ? `${bad} files differ` : 'same') : 'written', Object.keys(files).length, 'files');
  if (bad) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch(e => { console.error(e.message); process.exit(1); });
