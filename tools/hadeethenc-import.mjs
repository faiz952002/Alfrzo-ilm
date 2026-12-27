// Builds the HadeethEnc.com parts of public/data/hadith/ from the files that .github/workflows/hadeethenc-fetch.yml
// downloaded through the official API (data/hadeethenc/raw/, each checked here against the SHA-256 in its MANIFEST).
//
//   1  a ninth collection, "hadeethenc": the Arabic text of every hadeeth exactly as HadeethEnc gives it, numbered by its
//      HadeethEnc id, in seven books (HadeethEnc's seven main categories; a hadeeth goes to the main category of its first
//      category)                                                         -> hadeethenc/index.json, <book>.json.gz, all.json.gz
//   2  its Hindi and English translations, exactly as given              -> tr/he-hi/hadeethenc/<book>.json.gz, tr/he-en/...
//   3  the explanation (sharh), the benefits, where it is narrated and its grade, in Arabic, Hindi and English
//                                                                        -> he/<lang>/<book>.json.gz
//   4  the same Hindi and English text under a hadith of Sahih al-Bukhari or Sahih Muslim, ONLY where it is that hadith:
//        - HadeethEnc says it is narrated there (متفق عليه, or the attribution names al-Bukhari / Muslim), and
//        - the Prophet's words that HadeethEnc quotes between « » (at least MIN_WORDS words) stand in that hadith word for
//          word, in order (vowel marks, alif / ya / ha forms and punctuation set aside), and
//        - al-Bukhari: the number is one that HadeethEnc's own reference gives (صحيح البخاري (..) (number)); there a
//          hadith whose text holds at least 95% of the quoted words also counts (the two editions differ in small words);
//          Muslim: HadeethEnc's reference numbers follow another numbering than this edition, so the text alone decides,
//          and only when it points to at most MAX_PLACES hadith, and
//        - the Companion HadeethEnc names is the one who narrates it there (sameCompanion): the same words are often narrated
//          by several Companions, and the translation begins with the name.
//      Everything else stays Arabic only.                                -> tr/he-*/bukhari|muslim/<book>.json.gz, he/map.json
//
// Nothing is translated or reworded here; no text is changed (tests/hadeethenc.test.mjs compares it with the raw files).
// HadeethEnc's terms (https://hadeethenc.com/en/api-docs): no change to the meaning, HadeethEnc.com credited, no unsuitable
// ads, the translations free to read; offline copies are allowed. The reader shows the source and a link with each text.
//
//   node tools/hadeethenc-import.mjs            write the files
//   node tools/hadeethenc-import.mjs --check    build in memory and compare with the files in the repository
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { foldAr } from '../public/js/quransearch.js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const RAW = path.join(ROOT, 'data', 'hadeethenc', 'raw'), OUT = path.join(ROOT, 'public', 'data', 'hadith');
export const MIN_WORDS = 6, MIN_WORDS_TEXT_ONLY = 8, MAX_PLACES = 3, OVERLAP = 0.95;
export const TR = [
  { id: 'he-hi', lang: 'hi', dir: 'ltr', title: 'HadeethEnc.com · हिन्दी', url: 'https://hadeethenc.com/hi/home' },
  { id: 'he-en', lang: 'en', dir: 'ltr', title: 'HadeethEnc.com · English', url: 'https://hadeethenc.com/en/home' },
];
export const MAPPED = ['bukhari', 'muslim'];

const unzip = f => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(RAW, f))));
const gz = obj => zlib.gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 });
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

export function readRaw() {
  const manifest = unzip('MANIFEST.json.gz'), out = { manifest };
  for (const [f, v] of Object.entries(manifest.files)) {
    if (f === 'MANIFEST.json') continue;
    const b = zlib.gunzipSync(fs.readFileSync(path.join(RAW, f + '.gz')));
    if (sha(b) !== v.sha256) throw new Error(`${f}: SHA-256 does not match the MANIFEST`);
    out[f] = JSON.parse(b);
  }
  return out;
}

// for comparing only: no marks, folded letters, Arabic letters and spaces
export const norm = x => foldAr(String(x)).replace(/[^\u0621-\u064A ]/g, ' ').replace(/\s+/g, ' ').trim();
export const quoted = text => [...String(text).matchAll(/«([^»]+)»/g)].map(m => norm(m[1])).filter(s => s.split(' ').length >= 3);
export const namedIn = a => ({ bukhari: /متفق عليه|البخاري/.test(a), muslim: /متفق عليه|مسلم/.test(a) });
// the al-Bukhari numbers of HadeethEnc's reference: "صحيح البخاري (2/ 74) (1258 - 1259)." -> 1258, 1259
export function bukhariRefs(ref) {
  const s = new Set();
  for (const line of String(ref || '').split('\n')) {
    if (!/صحيح البخاري/.test(line)) continue;
    for (const g of line.matchAll(/\(([\d\s\-–،,]+)\)/g)) for (const p of g[1].split(/[،,]/)) {
      const r = p.split(/[-–]/).map(x => parseInt(x, 10)).filter(Number.isInteger);
      if (r.length === 2 && r[1] >= r[0] && r[1] - r[0] < 30) for (let i = r[0]; i <= r[1]; i++) s.add(i); else if (r.length === 1) s.add(r[0]);
    }
  }
  return s;
}

function rowsOf(c) {
  const idx = JSON.parse(fs.readFileSync(path.join(OUT, c, 'index.json'))), rows = [];
  for (const b of idx.books) for (const [n, t] of JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(OUT, c, `${b.n}.json.gz`))))) rows.push({ b: b.n, n, t: ` ${norm(t)} `, raw: t });
  return { idx, rows };
}

// Who narrates it: the same words of the Prophet are often narrated by several Companions, and the translation begins with
// the name ("Abu Hurayrah reported"), so it may stand only under the narration of that Companion.
const oneForm = x => ` ${x} `.replace(/ (ابو|ابا) /g, ' ابي ').replace(/ ابن /g, ' بن ').replace(/ (انس|علي|عمر|جابر|سعد|بلال)ا /g, ' $1 ').trim();
const NISBA = / (الصديق|الصديقه|الاشعري|الخدري|الانصاري|الاسلمي|الساعدي|الكندي|الغفاري|الباهلي|السلمي|الدوسي)$/;
export function companionOf(hadeeth) {
  const m = norm(hadeeth).replace(/ ام المومنين(?= )/g, '').match(/^عن (.{2,70}?) (?:رضي|رضى|رضوان|رحمه|زوج|ان|انه|انها|قال|قالت|قالا|عن|مرفوعا|كان|يبلغ) /);
  return m ? oneForm(m[1]).replace(NISBA, '') : '';
}
// the chain with the first words of the text: up to the first mention of the Prophet (or the first quotation mark)
function chainOf(text) {
  const q = String(text).indexOf('"'), t = ` ${oneForm(norm(q > 0 ? text.slice(0, q) : text))} `, p = t.search(/ (?:ل|ب)?(?:رسول الله|نبي الله|النبي|للنبي) /);
  return p > 0 ? t.slice(0, p + 1) : t;
}
// is the Companion named by HadeethEnc the one who narrates in this text? False when not sure.
export function sameCompanion(hadeeth, text) {
  const name = companionOf(hadeeth), chain = chainOf(text), w = name.split(' ');
  if (!name) return false;
  const has = x => chain.includes(` ${x} `), alone = x => new RegExp(`(?<! بن| ابي| ام) ${x} (?!بن |بنت )`).test(chain);
  if (w.length > 1 && has(name)) return true;
  if (/ و/.test(name)) return false;                                     // two Companions: only when both stand there
  if (/^(ابي|ام) /.test(name)) return has(w.slice(0, 2).join(' '));
  if (/^(عبد الله )?بن مسعود$/.test(name)) return has('بن مسعود') || (alone('عبد الله') && !/ (نافع|سالم) /.test(chain) && !/ بن (عمر|عمرو|عباس|الزبير) /.test(chain));
  if (/^(عبد الله )?بن عمر$/.test(name)) return has('بن عمر') || / سالم (بن عبد الله )?عن ابيه /.test(chain) || has('نافع عن عبد الله');
  if (/^(عبد الله )?بن (عباس|الزبير)$/.test(name)) return has(`بن ${w[w.length - 1]}`);
  if (/^عبد الله بن عمرو /.test(name)) return has('عبد الله بن عمرو');
  if (name === 'انس' && has('انس بن مالك')) return true;
  if (name === 'جابر' && has('جابر بن عبد الله')) return true;
  if (w.length > 1 && w[1] !== 'بن' && w[1] !== 'بنت') return false;
  // "... Sulayman ibn Buraydah, from his father": the father is the last of the chain
  return alone(w[0]) || new RegExp(` بن ${w[0]} (?:عن ابيه|حدثني ابي|قال حدثني ابي) (?!.* (?:عن|حدثنا|حدثني|اخبرنا|اخبرني|سمعت) ).*$`).test(chain.replace(/ عن $/, ' '));
}

// the hadith of collection c that this HadeethEnc hadeeth is (see the top of the file); [] when not sure
export function placesFor(x, c, rows) {
  if (!namedIn(x.attribution)[c]) return [];
  const same = r => sameCompanion(x.hadeeth, r.raw);
  const segs = quoted(x.hadeeth), words = segs.join(' ').split(' ').filter(Boolean);
  if (words.length < MIN_WORDS) return [];
  const exact = rows.filter(r => segs.every(s => r.t.includes(` ${s} `)));
  if (c === 'bukhari') {
    const refs = bukhariRefs(x.reference); if (!refs.size) return [];
    const near = rows.filter(r => refs.has(r.n) && !exact.includes(r)).filter(r => { const w = new Set(r.t.trim().split(' ')); return words.filter(q => w.has(q)).length / words.length >= OVERLAP; });
    const got = [...exact.filter(r => refs.has(r.n)), ...near];
    return got.length <= MAX_PLACES ? got.filter(same) : [];
  }
  if (words.length < MIN_WORDS_TEXT_ONLY) return [];
  return exact.length <= MAX_PLACES ? exact.filter(same) : [];
}

// HadeethEnc names these seven chapters in Arabic, Hindi and English; the Urdu names were written for this site
const UR_TITLE = { 1: 'قرآن کریم اور علومِ قرآن', 2: 'حدیث اور علومِ حدیث', 3: 'عقیدہ', 4: 'فقہ اور اصولِ فقہ', 5: 'فضائل اور آداب', 6: 'دعوت اور امر بالمعروف و نہی عن المنکر', 7: 'سیرت اور تاریخ' };

export function build(raw) {
  const ar = raw['hadeeths-ar.json'], cats = raw['categories-ar.json'], catsEn = raw['categories-en.json'];
  const parent = new Map(cats.map(c => [String(c.id), c.parent_id ? String(c.parent_id) : null]));
  const rootOf = id => { let x = String(id); for (let i = 0; i < 20 && parent.get(x); i++) x = parent.get(x); return x; };
  const enTitle = new Map(catsEn.map(c => [String(c.id), c.title])), hiTitle = new Map(raw['categories-hi.json'].map(c => [String(c.id), c.title])), arTitle = new Map(cats.map(c => [String(c.id), c.title]));
  const files = {}, put = (p, obj) => { files[p] = p.endsWith('.gz') ? gz(obj) : Buffer.from(JSON.stringify(obj)); };

  // 1 the collection
  const book = {}, bookOf = new Map();
  for (const x of [...ar].sort((a, b) => Number(a.id) - Number(b.id))) {
    const first = (x.categories || []).map(String)[0], r = Number(first ? rootOf(first) : NaN);
    if (!Number.isInteger(r) || !x.hadeeth?.trim()) continue;
    (book[r] ||= []).push([Number(x.id), x.hadeeth]); bookOf.set(String(x.id), r);
  }
  const books = Object.keys(book).map(Number).sort((a, b) => a - b).map(n => ({ n, title: enTitle.get(String(n)) || arTitle.get(String(n)) || '', title_hi: hiTitle.get(String(n)) || '', title_ur: UR_TITLE[n] || '', title_ar: arTitle.get(String(n)) || '', first: book[n][0][0], last: book[n][book[n].length - 1][0], count: book[n].length }));
  put('hadeethenc/index.json', { name: 'HadeethEnc.com', books, total: books.reduce((s, b) => s + b.count, 0) });
  for (const b of books) put(`hadeethenc/${b.n}.json.gz`, book[b.n]);
  put('hadeethenc/all.json.gz', Object.fromEntries(books.map(b => [b.n, book[b.n]])));

  // 2 + 3 translations and explanations of the collection
  const byLang = { ar: new Map(ar.map(x => [String(x.id), x])) };
  for (const t of TR) byLang[t.lang] = new Map(raw[`hadeeths-${t.lang}.json`].map(x => [String(x.id), x]));
  for (const t of TR) for (const b of books) put(`tr/${t.id}/hadeethenc/${b.n}.json.gz`, Object.fromEntries(book[b.n].filter(([n]) => byLang[t.lang].has(String(n))).map(([n]) => [n, byLang[t.lang].get(String(n)).hadeeth])));
  for (const l of ['ar', ...TR.map(t => t.lang)]) for (const b of books) put(`he/${l}/${b.n}.json.gz`, Object.fromEntries(book[b.n].filter(([n]) => byLang[l].has(String(n))).map(([n]) => { const x = byLang[l].get(String(n)); return [n, { a: x.attribution || '', g: x.grade || '', e: x.explanation || '', h: Array.isArray(x.hints) ? x.hints : [] }]; })));

  // 4 al-Bukhari and Muslim
  const map = {}, counts = {};
  for (const c of MAPPED) {
    const { idx, rows } = rowsOf(c), at = {};   // number -> HadeethEnc id (the lowest id when two point to one hadith)
    for (const x of ar) for (const r of placesFor(x, c, rows)) if (!(r.n in at) || Number(x.id) < at[r.n]) at[r.n] = Number(x.id);
    map[c] = Object.fromEntries(Object.entries(at).sort((a, b) => a[0] - b[0]));
    const bookOfN = new Map(rows.map(r => [r.n, r.b]));
    counts[c] = { hadith: Object.keys(at).length };
    for (const t of TR) {
      const per = Object.fromEntries(idx.books.map(b => [b.n, {}])); let k = 0;
      for (const [n, id] of Object.entries(at)) { const x = byLang[t.lang].get(String(id)); if (x?.hadeeth) { per[bookOfN.get(Number(n))][n] = x.hadeeth; k++; } }
      for (const b of idx.books) put(`tr/${t.id}/${c}/${b.n}.json.gz`, per[b.n]);
      counts[c][t.lang] = k;
    }
  }
  put('he/map.json', map);

  // the list of translations the reader offers (tr.json): only these, with their source and terms
  const fetched = raw.manifest.fetched_at.slice(0, 10);
  const trList = TR.map(t => ({ ...t, licence: 'HadeethEnc.com terms: free to read, credited, not changed', version: `API ${fetched}`, c: ['hadeethenc', ...MAPPED] }));
  put('tr.json', trList);
  return { files, counts, books, fetched };
}

function main() {
  const check = process.argv.includes('--check'), { files, counts, books, fetched } = build(readRaw());
  let bad = 0;
  for (const [p, b] of Object.entries(files)) {
    const f = path.join(OUT, p);
    if (check) { if (!fs.existsSync(f) || !fs.readFileSync(f).equals(b)) { console.error('differs:', p); bad++; } continue; }
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b);
  }
  console.log(JSON.stringify({ fetched, books: books.map(b => [b.n, b.title, b.count]), mapped: counts, files: Object.keys(files).length }));
  if (bad) process.exit(1);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
