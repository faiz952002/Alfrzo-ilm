// Search in the Quran's verses (used by /quran). Pure functions, no page code.
// search in the verses: the Arabic without its marks (harakat, small letters, tatweel, pause marks) and with the
// alif, ya and ha forms folded; the translation in lower case without accents. Used only for finding; the verses are
// always shown as they are.
const AR_FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ک': 'ك', 'ة': 'ه', 'ہ': 'ه', 'ۀ': 'ه', 'ۃ': 'ه', 'ؤ': 'و', 'ئ': 'ي' };
export const foldAr = x => x.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '').replace(/[أإآٱىیکةہۀۃؤئ]/g, c => AR_FOLD[c]).replace(/\s+/g, ' ');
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
