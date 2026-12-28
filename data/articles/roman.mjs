// Hindi (Devanagari) -> Roman Hindi, the way people type it: rules for letters and silent vowels, and data/articles/roman.txt
// for the words the rules do not get right (names, English words, usual spellings). Used by pack.mjs for articles without
// their own @ro part.   node data/articles/roman.mjs "नमाज़ पढ़ना"     node data/articles/roman.mjs --words   (every word with its Roman form)
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('./', import.meta.url).pathname, N = s => s.normalize('NFC').replace(/([\u0915-\u0939])\u093c/g, (m, c) => ({ 'क': '\u0958', 'ख': '\u0959', 'ग': '\u095a', 'ज': '\u095b', 'ड': '\u095c', 'ढ': '\u095d', 'फ': '\u095e' })[c] || c);
const C = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'w', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', '\u0958': 'q', '\u0959': 'kh', '\u095a': 'gh', '\u095b': 'z', '\u095c': 'd', '\u095d': 'dh', '\u095e': 'f' };
const M = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
const V = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e' };
export const own = new Map(readFileSync(DIR + 'roman.txt', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#')).map(l => { const [a, ...b] = l.trim().split(/\s+/); return [N(a), b.join(' ')]; }));

export function word(w) {
  w = N(w); if (own.has(w)) return own.get(w);
  // units: { c: consonants, v: vowel ('' none, 'A' the silent-or-not a), n: nasal }
  const u = []; let i = 0;
  while (i < w.length) {
    let c = '', k = 0;
    if (V[w[i]]) { u.push({ c: '', v: V[w[i]], n: '' }); i++; }
    else if (C[w[i]]) {
      for (;;) { const x = C[w[i]]; c += c.endsWith('ch') && x === 'chh' ? 'hh' : c.endsWith(x) && x === 'k' ? 'k' : x; k++; i++; if (w[i] === '्') { i++; if (C[w[i]]) continue; u.push({ c, v: '', n: '', k }); c = null; } break; }
      if (c === null) continue;
      const v = M[w[i]]; if (v) i++; u.push({ c: c.replace(/chhh/, 'chh'), v: v || 'A', n: '', k });
    } else { const x = w[i++]; if ((x === 'ं' || x === 'ँ') && u.length) u.at(-1).n = x; else if (x === 'ः' && u.length) u.at(-1).n = 'h'; else if (x !== '\u200d' && x !== '\u200c') u.push({ c: x, v: '', n: '' }); }
  }
  const last = u.length - 1;
  if (last > 0 && u[last].v === 'A' && !u[last].n && !(u[last].k > 1 && /[yw]$/.test(u[last].c))) u[last].v = '';
  for (let j = last - 1; j > 0; j--) { const a = u[j - 1], b = u[j], d = u[j + 1]; if (b.v === 'A' && !b.n && b.k === 1 && a.v && !a.n && d.v && d.c && d.k === 1 && !(b.c === 'y' && a.v === 'aa')) b.v = ''; }
  let out = '';
  u.forEach((x, j) => {
    const end = j === last, next = u[j + 1], glide = next && !next.c && /^(e|i)$/.test(next.v);
    let v = x.v === 'A' ? 'a' : x.v;
    if (v === 'aa' && ((end && x.c) || (glide && x.c))) v = 'a'; if (v === 'ee' && end) v = 'i'; if (v === 'oo' && end) v = 'u';
    if (!x.c && j && /^(e|i)$/.test(x.v)) { const p = u[j - 1].v; if (x.v === 'e' && /^(A|aa|i|ee)$/.test(p)) v = 'ye'; if (x.v === 'i' && p === 'A') v = 'yi'; }
    if (x.v === 'A' && next?.c?.[0] === 'h' && next.v === '' && j < last - 1) v = 'e';                 // kehna, rehta, pehla
    if (x.n === 'h') v += 'h'; else if (x.n) { if (end && /e$/.test(v)) v = v.slice(0, -1) + 'ein'; else v += /^[pbm]/.test(next?.c || '') ? 'm' : 'n'; }
    out += x.c + v;
  });
  return out;
}
const DEV = /[\u0900-\u0963\u0970-\u097f\u200c\u200d]+/g;
const LETTER = { 'ए': 'A', 'बी': 'B', 'सी': 'C', 'डी': 'D', 'जे': 'J', 'पी': 'P', 'वी': 'V', 'आर': 'R', 'एस': 'S' };
export function roman(s) {
  // initials: ए. पी. जे. -> A. P. J.   (Hindi sentences end with ।, so a full stop after a letter's name is always an initial)
  const r = s.replace(/(^|\s)(ए|बी|सी|डी|जे|पी|वी|आर|एस)(?=\.)/g, (m, a, b) => a + LETTER[b]).replace(DEV, word).replace(/\s*।/g, '.');
  return r.replace(/\b(Abdul|Abul) kalaam( aazaad)?/g, (m, a, b) => `${a} Kalam${b ? ' Azad' : ''}`).replace(/Khan Abdul ghaffaar/g, 'Khan Abdul Ghaffar').replace(/(^|[.?!:]["”']?\s+|^["“'(]+)([a-z])/g, (m, a, b) => (a.startsWith(':') ? m : a + b.toUpperCase()));
}
if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === '--words') {
    const seen = new Map();
    for (const f of readdirSync(DIR).filter(x => x.endsWith('.txt') && !/^(order|roman)\./.test(x))) for (const m of (/^@hi$([\s\S]*?)(?:^@|$(?![\s\S]))/m.exec(readFileSync(DIR + f, 'utf8'))?.[1] || '').matchAll(DEV)) seen.set(m[0], (seen.get(m[0]) || 0) + 1);
    console.log([...seen].map(([w, n]) => `${w} ${word(w)} ${n}`).join('\n'));
  } else console.log(roman(process.argv.slice(2).join(' ')));
}
