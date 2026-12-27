// Hadith data (public/data/hadith/, built by tools/hadith-import.mjs from the public-domain hadith-api dataset, pinned
// and checked with SHA-256). ARABIC text and numbers only; book titles as published in the dataset. Loaded on demand,
// one book at a time, and kept for this visit.
import { foldAr, foldTr } from './quransearch.js';

export const COLLECTIONS = [
  ['bukhari', 'صحيح البخاري'], ['muslim', 'صحيح مسلم'], ['abudawud', 'سنن أبي داود'], ['tirmidhi', 'جامع الترمذي'],
  ['nasai', 'سنن النسائي'], ['ibnmajah', 'سنن ابن ماجه'], ['nawawi', 'الأربعون النووية'], ['qudsi', 'الأحاديث القدسية'],
  ['hadeethenc', 'موسوعة الأحاديث النبوية'],
];
export const SOURCE = { name: 'hadith-api (fawazahmed0)', url: 'https://github.com/fawazahmed0/hadith-api', licence: 'The Unlicense (public domain)', commit: 'df57907' };
// the ninth collection comes from HadeethEnc.com (tools/hadeethenc-import.mjs): its Arabic text, numbered by HadeethEnc id
export const HE = { name: 'HadeethEnc.com', url: 'https://hadeethenc.com', licence: 'HadeethEnc.com terms: free to read, credited, not changed' };
export const sourceOf = c => (c === 'hadeethenc' ? HE : SOURCE);
export const heLink = (id, lang = 'ar') => `https://hadeethenc.com/${['hi', 'en', 'ur'].includes(lang) ? lang : 'ar'}/browse/hadith/${id}`;
export const isCollection = c => COLLECTIONS.some(([k]) => k === c);

const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadIndex = c => get(`/data/hadith/${c}/index.json`);           // { name, total, books: [{ n, title, first, last, count }] }
export const loadBook = (c, b) => get(`/data/hadith/${c}/${b}.json.gz`);     // [[number, arabic text], ...]
export const loadAll = c => get(`/data/hadith/${c}/all.json.gz`);            // { book: [[number, arabic text], ...] } (for the search)
// translations that may be shown (docs/HADITH_DATA.md): [{ id, lang, dir, title, licence, url, c: [collections] }]; one file per book: { number: text }
export const loadTrList = () => get('/data/hadith/tr.json');
export const loadTr = (id, c, b) => get(`/data/hadith/tr/${id}/${c}/${b}.json.gz`);
// HadeethEnc: explanation (sharh), benefits, where narrated and grade of a hadeeth of the ninth collection, per language
// ({ id: { a, g, e, h: [benefits] } }), and which hadith of al-Bukhari / Muslim carry a HadeethEnc translation ({ c: { n: id } })
export const loadSharh = (lang, b) => get(`/data/hadith/he/${lang}/${b}.json.gz`);
export const loadHeMap = () => get('/data/hadith/he/map.json');

// the name of a chapter in a language of the app (the source has the English ones; data/hadith-titles); find: a word of it
// in any of the languages, or its number
export const bookTitle = (b, lang) => (lang !== 'en' && b['title_' + lang]) || b.title || '';
const plain = s => foldTr(s).replace(/\u093c/g, '');      // Hindi with or without the dots (ज़ / ज)
export const bookMatches = (b, q) => { const x = plain(q).trim(); return !x || String(b.n) === x || [b.title, b.title_hi, b.title_ur, b.title_ar].some(y => y && plain(y).includes(x)); };

// search in a collection's Arabic text (without vowel marks, alif / ya / ha forms folded): the hadith that hold all the
// words of q, in any order, in book order; { hits: [{ b, n, text }], more }
export const MAX_HITS = 200;
const folded = new WeakMap();
export function searchHadith(q, index, all) {
  const words = foldTr(q).trim().split(' ').filter(Boolean);
  if (!words.length) return { hits: [], more: false, words };
  let f = folded.get(all);
  if (!f) { f = {}; for (const bk of index.books) f[bk.n] = (all[bk.n] || []).map(([, text]) => foldAr(text)); folded.set(all, f); }
  const hits = [];
  for (const bk of index.books) {
    const rows = all[bk.n] || [];
    for (let i = 0; i < rows.length; i++) {
      if (!words.every(w => f[bk.n][i].includes(w))) continue;
      if (hits.length === MAX_HITS) return { hits, more: true, words };
      hits.push({ b: bk.n, n: rows[i][0], text: rows[i][1] });
    }
  }
  return { hits, more: false, words };
}

// the books whose number range takes in hadith number n (numbers run on through the books); a few books in
// at-Tirmidhi and Ibn Majah hold a stray far-off number, so their ranges overlap the next books'
export const booksFor = (index, n) => index.books.filter(b => n >= b.first && n <= b.last);
export const bookOf = (index, n) => booksFor(index, n)[0] || null;

// the book that really holds hadith number n: where ranges overlap, look in the books' rows
export async function findBook(c, index, n, load = loadBook) {
  const cands = booksFor(index, n);
  if (cands.length < 2) return cands[0] || null;
  for (const b of cands) if ((await load(c, b.n)).some(([x]) => x === n)) return b;
  return cands[0];
}

// hadith of the day: the Forty of an-Nawawi in turn, the same for everyone on the same calendar day
export function dailyIndex(y, m, d, count = 42) { const days = Math.floor(Date.UTC(y, m - 1, d) / 864e5); return ((days % count) + count) % count; }
