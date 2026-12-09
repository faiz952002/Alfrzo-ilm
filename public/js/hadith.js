// Hadith data (public/data/hadith/, built by tools/hadith-import.mjs from the public-domain hadith-api dataset, pinned
// and checked with SHA-256). ARABIC text and numbers only; book titles as published in the dataset. Loaded on demand,
// one book at a time, and kept for this visit.
export const COLLECTIONS = [
  ['bukhari', 'صحيح البخاري'], ['muslim', 'صحيح مسلم'], ['abudawud', 'سنن أبي داود'], ['tirmidhi', 'جامع الترمذي'],
  ['nasai', 'سنن النسائي'], ['ibnmajah', 'سنن ابن ماجه'], ['nawawi', 'الأربعون النووية'], ['qudsi', 'الأحاديث القدسية'],
];
export const SOURCE = { name: 'hadith-api (fawazahmed0)', url: 'https://github.com/fawazahmed0/hadith-api', licence: 'The Unlicense (public domain)', commit: 'df57907' };
export const isCollection = c => COLLECTIONS.some(([k]) => k === c);

const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadIndex = c => get(`/data/hadith/${c}/index.json`);           // { name, total, books: [{ n, title, first, last, count }] }
export const loadBook = (c, b) => get(`/data/hadith/${c}/${b}.json.gz`);     // [[number, arabic text], ...]

// the book that holds hadith number n (numbers run on through the books)
export const bookOf = (index, n) => index.books.find(b => n >= b.first && n <= b.last) || null;

// hadith of the day: the Forty of an-Nawawi in turn, the same for everyone on the same calendar day
export function dailyIndex(y, m, d, count = 42) { const days = Math.floor(Date.UTC(y, m - 1, d) / 864e5); return ((days % count) + count) % count; }
