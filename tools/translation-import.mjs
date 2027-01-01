// Builds public/data/quran/tr/ (translations of the meanings of the Qur'an) from QuranEnc.com, the Encyclopedia of
// the Translations of the Meanings of the Noble Qur'an. Each translation is one CSV file of a given version, pinned
// here with its SHA-256; the text and footnotes are kept exactly as they come, and the "Translation Info" block at the
// top of the file is kept, unchanged, in tr/<id>/INFO.txt.
//
// QuranEnc's terms for re-publishing (https://quranenc.com/en/home#terms), and how the app keeps them:
//   1 no change, addition or deletion      the text and footnotes are copied as they are (checked by the tests)
//   2 name the publisher and the source    each translation shows its title and a link to QuranEnc.com
//   3 mention the version number           shown under the translation, and kept in tr/index.json
//   4 keep the translation info            tr/<id>/INFO.txt, linked from the page
//   5 send notes on the translation        to QuranEnc.com (see docs/QURAN_DATA.md)
//   6 keep to the latest version           node tools/translation-import.mjs --updates lists newer versions
//   7 no unsuitable ads with the text      the Quran pages show no ads
//
//   node tools/translation-import.mjs            download (pinned), verify, write the files
//   node tools/translation-import.mjs --check    the same, then compare with the files in the repository
//   node tools/translation-import.mjs --updates  ask QuranEnc.com whether a newer version of any translation exists
//   QURAN_TR_CACHE=<dir>                         use CSV files already downloaded there (same names as the URLs)
//   NODE_USE_ENV_PROXY=1                         needed for the downloads where the network goes through an HTTPS proxy
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

// title and description: as QuranEnc.com's own list gives them (https://quranenc.com/api/v1/translations/list)
export const TRANSLATIONS = [
  {
    id: 'hindi_omari', lang: 'hi', dir: 'ltr', version: '1.1.5', file: 'hindi_omari_v1.1.5-csv.1.csv',
    sha256: '937dcb141be5df1003ea471ef65c17f1f8f2ff3e708402b444637511efc3814e',
    title: 'Hindi Translation - Azizul Haq Al-Omari', description: 'Translated by Azizul Haq Al-Omari',
  },
  {
    id: 'urdu_junagarhi', lang: 'ur', dir: 'rtl', version: '1.1.3', file: 'urdu_junagarhi_v1.1.3-csv.1.csv',
    sha256: '027cd258d87285bdb8afbffa60fd141c450a1d029b14c16501355ab24481fec4',
    title: 'Urdu Translation - Muhammad Junagarhi',
    description: 'Translated by Muhammad Ibrahim Junagarhi, developed under the supervision of the Rowwad Translation Center. The original translation is available for the purpose of expressing opinion, evaluation, and continuous development.',
  },
  {
    id: 'english_rwwad', lang: 'en', dir: 'ltr', version: '1.0.22', file: 'english_rwwad_v1.0.22-csv.1.csv',
    sha256: 'cff28652481cd94f636083b4e6bd8a60baafed6a687ae9bb9d449494f7426f86',
    title: 'English Translation - Rowwad Translation Center',
    description: 'Translated by the team of the Rowwad Translation Center, in cooperation with the Rabwah Dawah Association, the Islamic Content Service Association in Languages, and the IslamHouse.com website.',
  },
  // (QuranEnc.com has no Marathi translation)
  {
    id: 'bengali_rwwad', lang: 'bn', dir: 'ltr', version: '1.1.4', file: 'bengali_rwwad_v1.1.4-csv.1.csv',
    sha256: 'c298065a3f0319839be9afe8a3fa0c75c38bc0c1c7c4a7c5a14d773d71cf9fd2',
    title: 'Bengali Translation - Rowwad Translation Center',
    description: 'Translated by the team of Rowwad Translation Center, in cooperation with the Dawah Association in Rabwah, the Islamic Content Service Association in Languages, and the IslamHouse.com website.',
  },
  {
    id: 'gujarati_omari', lang: 'gu', dir: 'ltr', version: '1.1.4', file: 'gujarati_omari_v1.1.4-csv.1.csv',
    sha256: 'c50a0965b4f0f4a638a83548c155d797de2e8e965a27b8c7c2973ba4a3daf63c',
    title: 'Gujarati Translation - Rabella Al-Omari',
    description: 'Translated by Rabella Al-Omari. Developed under the supervision of the Rowwad Translation Center.',
  },
  {
    id: 'tamil_omar', lang: 'ta', dir: 'ltr', version: '1.0.4', file: 'tamil_omar_v1.0.4-csv.1.csv',
    sha256: '6a07beeeb18ab2cbfaeac4fae5b73f99e856bc10233a0048f37aeacba6889299',
    title: 'Tamil Translation - Omar Sharif',
    description: 'Translated by Shaykh Omar Sharif ibn Abdussalam',
  },
  {
    id: 'telugu_muhammad', lang: 'te', dir: 'ltr', version: '1.0.9', file: 'telugu_muhammad_v1.0.9-csv.1.csv',
    sha256: '3d12fc1a01d59e1cb6d5bf8cba0b3faf32652e7766a8a67bc8ce3e30340907c4',
    title: 'Telugu Translation - Abdurrahim ibn Muhammad',
    description: 'Translated by Abdurrahim ibn Muhammad',
  },
  {
    id: 'malayalam_kunhi', lang: 'ml', dir: 'ltr', version: '1.0.3', file: 'malayalam_kunhi_v1.0.3-csv.1.csv',
    sha256: 'e30ed4eb3df707b9c2e4314358d56bcd50dff3860eb3a8ea2c703ae39dfbbc59',
    title: 'Malayalam Translation - Abdul Hamid Haidar and Kunhi Muhammad',
    description: 'Translated by Abdul Hamid Haidar Al-Madani and Kunhi Muhammad.',
  },
  {
    id: 'kannada_hamza', lang: 'kn', dir: 'ltr', version: '1.0.3', file: 'kannada_hamza_v1.0.3-csv.1.csv',
    sha256: '7bdf479b67ea3b62dbdd283efeac05d346eb734857337703570b62c011a049ac',
    title: 'Kannada Translation - Hamza Butur',
    description: 'Translated by Muhammad Hamza Batur and developed under the supervision of Rowwad Translation Center',
  },
];
export const BROWSE = id => `https://quranenc.com/en/browse/${id}`;
const csvUrl = f => `https://quranenc.com/downloads/csv/${f}`;
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'data');
const OUT = path.join(ROOT, 'quran', 'tr');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// RFC 4180: fields separated by commas, quoted with "", "" inside quotes is one ", line breaks allowed inside quotes
export function parseCsv(txt) {
  const rows = []; let row = [], f = '', q = false, i = 0;
  txt = txt.replace(/^﻿/, '');
  while (i < txt.length) {
    const c = txt[i];
    if (q) {
      if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
      f += c; i++; continue;
    }
    if (c === '"') { if (f !== '') throw new Error('CSV: quote inside a field'); q = true; i++; continue; }
    if (c === ',') { row.push(f); f = ''; i++; continue; }
    if (c === '\r' && txt[i + 1] === '\n') { i++; continue; }
    if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; i++; continue; }
    f += c; i++;
  }
  if (q) throw new Error('CSV: quote not closed');
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// one translation: [info block, surahs { n: [verse, ...] }] where a verse is its text, or [text, footnotes]
export function build(tr, csvText, ayas /* verses per surah, 114 numbers */) {
  const rows = parseCsv(csvText);
  const info = rows[0]?.[0] ?? '';
  if (!info.startsWith('Translation Info:') || !new RegExp(`^# Translation ID: ${tr.id}\r?$`, 'm').test(info) || !info.includes(`(${tr.file.replace(`${tr.id}_`, '').replace(/\.csv$/, '')})`)) throw new Error(`${tr.id}: the Translation Info block is missing or names another translation or version`);
  if (rows[0].slice(1).some(x => x !== '')) throw new Error(`${tr.id}: unexpected first row`);
  if (rows[1]?.join(',') !== 'id,sura,aya,translation,footnotes') throw new Error(`${tr.id}: unexpected column names`);
  const data = rows.slice(2);
  const total = ayas.reduce((a, b) => a + b, 0);
  if (data.length !== total) throw new Error(`${tr.id}: expected ${total} verses, found ${data.length}`);
  const surahs = {}; let k = 0;
  ayas.forEach((count, i) => {
    const n = i + 1, list = [];
    for (let v = 1; v <= count; v++, k++) {
      const r = data[k];
      if (r.length !== 5 || r[0] !== String(k + 1) || r[1] !== String(n) || r[2] !== String(v)) throw new Error(`${tr.id}: row ${k + 1} is not ${n}:${v}`);
      if (!r[3].trim()) throw new Error(`${tr.id}: ${n}:${v} has no translation`);
      list.push(r[4] === '' ? r[3] : [r[3], r[4]]);
    }
    surahs[n] = list;
  });
  return { info, surahs };
}

export const infoText = (tr, info) => [
  `${tr.title} (version ${tr.version})`,
  tr.description,
  `Source: QuranEnc.com - ${BROWSE(tr.id)}`,
  'Shown in this app as it comes from QuranEnc.com, with no change, addition or deletion.',
  '',
  'The translation information that comes with the file:',
  '',
  info,
  '',
].join('\n');

async function fetchBuf(url, name, cache) {
  if (cache && fs.existsSync(path.join(cache, name))) return fs.readFileSync(path.join(cache, name));
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
const gz = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });

async function updates() {
  const r = await fetch('https://quranenc.com/api/v1/translations/list'); if (!r.ok) throw new Error(`QuranEnc list: HTTP ${r.status}`);
  const list = (await r.json()).translations; let old = 0;
  for (const tr of TRANSLATIONS) {
    const now = list.find(x => x.key === tr.id);
    if (!now) { console.log(`${tr.id}: not in QuranEnc's list any more`); old++; continue; }
    if (now.version !== tr.version) { old++; console.log(`${tr.id}: ${tr.version} here, ${now.version} on QuranEnc.com (${now.csv_url})`); }
    else console.log(`${tr.id}: ${tr.version}, the latest`);
  }
  if (old) { console.log('Update: put the new file name and SHA-256 in TRANSLATIONS, run this tool, run the tests.'); process.exit(1); }
}

async function main() {
  if (process.argv.includes('--updates')) return updates();
  const check = process.argv.includes('--check'), cache = process.env.QURAN_TR_CACHE || '';
  const ayas = JSON.parse(fs.readFileSync(path.join(ROOT, 'quran', 'index.json'))).surahs.map(x => x.ayas);
  const files = {}, index = [];
  for (const tr of TRANSLATIONS) {
    const buf = await fetchBuf(csvUrl(tr.file), tr.file, cache);
    if (sha(buf) !== tr.sha256) throw new Error(`${tr.file}: SHA-256 mismatch (${sha(buf)}) - refusing to use it`);
    const { info, surahs } = build(tr, buf.toString('utf8'), ayas);
    files[`${tr.id}/INFO.txt`] = Buffer.from(infoText(tr, info));
    for (const [n, list] of Object.entries(surahs)) files[`${tr.id}/${n}.json.gz`] = gz(list);
    // the text of every verse (no footnotes), all surahs in one file, for the verse search
    files[`${tr.id}/text.json.gz`] = gz(Object.keys(surahs).sort((a, b) => a - b).map(n => surahs[n].map(x => Array.isArray(x) ? x[0] : x)));
    index.push({ id: tr.id, lang: tr.lang, dir: tr.dir, title: tr.title, version: tr.version, url: BROWSE(tr.id) });
    console.log(`${tr.id} ${tr.version}: 6236 verses`);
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
