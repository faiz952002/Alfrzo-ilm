// Search in the Quran's verses (used by /quran). Pure functions, no page code.
// search in the verses: the Arabic without its marks (harakat, small letters, tatweel, pause marks) and with the
// alif, ya and ha forms folded; the translation in lower case without accents. Used only for finding; the verses are
// always shown as they are.
const AR_FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ک': 'ك', 'ة': 'ه', 'ہ': 'ه', 'ۀ': 'ه', 'ۃ': 'ه', 'ؤ': 'و', 'ئ': 'ي' };
export const foldAr = x => x.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '').replace(/[أإآٱىیکةہۀۃؤئ]/g, c => AR_FOLD[c]).replace(/\s+/g, ' ');
// foldAr with, for each folded letter, its place in the original text (to mark what was found)
const AR_MARK = /[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/;
export function foldMap(x) {
  let s = ''; const map = [];
  for (let i = 0; i < x.length; i++) {
    const c = x[i];
    if (AR_MARK.test(c)) continue;
    if (/\s/.test(c)) { if (s.endsWith(' ')) continue; s += ' '; map.push(i); continue; }
    s += AR_FOLD[c] || c; map.push(i);
  }
  return { s, map };
}
// the parts of text that hold the words (folded), as [start, end) in the original text, merged and in order
export function findRanges(text, words) {
  const { s, map } = foldMap(text), out = [];
  for (const w of words) for (let at = s.indexOf(w); at >= 0 && w; at = s.indexOf(w, at + w.length)) {
    let end = map[at + w.length - 1] + 1;
    while (end < text.length && AR_MARK.test(text[end])) end++;   // keep a letter's vowel marks with it
    out.push([map[at], end]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of out) { const last = merged.at(-1); if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]); }
  return merged;
}
export const foldTr = x => foldAr(x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
export const MAX_HITS = 200;
// all verses whose Arabic or translation contains the words of q (in any order); { hits: [{ s, v }], more }
export function searchQuran(q, arabic /* { n: [verse] } */, tr /* { n: [text | [text, notes]] } or null */) {
  const words = foldTr(q).trim().split(' ').filter(Boolean);
  if (!words.length) return { hits: [], more: false };
  const hits = [];
  for (let n = 1; n <= 114; n++) {
    const a = arabic[n];
    for (let i = 0; i < a.length; i++) {
      const hay = foldAr(a[i]) + ' \u0000 ' + (tr ? foldTr((Array.isArray(tr[n][i]) ? tr[n][i][0] : tr[n][i])) : '');
      if (words.every(w => hay.includes(w))) { if (hits.length === MAX_HITS) return { hits, more: true }; hits.push({ s: n, v: i + 1 }); }
    }
  }
  return { hits, more: false };
}
