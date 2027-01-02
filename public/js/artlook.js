// How an article looks on its card and at the top of its page: glass in a tint of its own, two colours of its own, and
// the words that matter on glossy pills. The colours themselves are tokens in css/app.css (gl-*, a-*, c-*).
// The articles of the library have a hand-picked look and hand-picked words (data/articles/looks.txt -> o and k in the
// list). Articles written in the app get theirs from their own id and words: always the same, never by chance.
import { h, icon } from './ui.js';

export const GLASS = ['sky', 'ice', 'aqua', 'mint', 'lime', 'lemon', 'ivory', 'sand', 'peach', 'rose', 'lilac'];
export const HUES = ['blue', 'green', 'gold', 'teal', 'violet', 'orange', 'pink', 'red', 'cyan', 'indigo'];
const WORDS = ['green', 'violet', 'pink', 'cyan', 'gold', 'blue', 'orange'];   // the order of the colours in a description
const THIRD = { blue: 'violet', green: 'blue', gold: 'green', teal: 'violet', violet: 'pink', orange: 'pink', pink: 'indigo', red: 'indigo', cyan: 'violet', indigo: 'pink' };
// colours that go with a section of the app, for articles without a look of their own
const TOPIC = {
  'islamic-spirituality': [['mint', 'ivory', 'ice', 'sand'], ['green', 'blue', 'teal', 'indigo'], ['gold']],
  'health-wellness': [['mint', 'aqua', 'lime'], ['green', 'teal', 'cyan'], ['teal', 'blue', 'gold']],
  'wealth-finance': [['lemon', 'mint', 'sand'], ['green', 'teal', 'blue'], ['gold', 'orange']],
  'career-education': [['sky', 'ice', 'lilac'], ['blue', 'violet', 'cyan', 'indigo'], ['gold', 'cyan']],
  'family-life': [['sky', 'lime', 'peach', 'rose'], ['blue', 'green', 'pink', 'violet'], ['gold', 'orange']],
  'personal-development': [['peach', 'lilac', 'lemon'], ['orange', 'violet', 'indigo', 'red'], ['gold', 'violet']],
  'knowledge-learning': [['ice', 'aqua', 'sky'], ['indigo', 'violet', 'cyan', 'blue'], ['cyan', 'teal']],
  'lifestyle-daily-life': [['lime', 'aqua', 'rose', 'sand'], ['green', 'cyan', 'pink', 'teal'], ['orange', 'gold']],
};
// and for the photos of the wallpaper gallery, by their category: a few tints and colours each, so a page is never one colour
const WALLS = {
  makkah: [['sand', 'ivory'], ['gold', 'orange']], madinah: [['mint', 'ivory'], ['green', 'teal']], kaaba: [['ivory', 'sand'], ['gold', 'indigo']], nabawi: [['mint', 'lime'], ['green', 'teal']], mosques: [['sky', 'ice'], ['blue', 'cyan', 'indigo']],
  quran: [['ivory', 'peach'], ['green', 'orange']], calligraphy: [['lilac', 'ice'], ['indigo', 'violet']], names: [['lemon', 'ivory'], ['gold', 'teal']], quotes: [['lime', 'mint'], ['green', 'pink']], nature: [['peach', 'sky', 'lime'], ['orange', 'blue', 'green']],
  mountains: [['aqua', 'ice'], ['teal', 'cyan', 'blue']], gardens: [['lime', 'rose'], ['green', 'pink']], ramadan: [['lilac', 'rose'], ['violet', 'indigo']], eid: [['peach', 'lemon'], ['orange', 'pink', 'red']], architecture: [['sand', 'peach'], ['orange', 'red', 'teal']],
  minimal: [['sky', 'ice'], ['blue', 'cyan']], greengold: [['mint', 'lemon'], ['green', 'gold']], white: [['ice', 'ivory'], ['blue', 'gold']], dark: [['lilac', 'sky'], ['indigo', 'violet']], daily: [['lemon', 'aqua'], ['orange', 'teal']],
};
const sum = s => { let n = 2166136261; for (const c of String(s)) { n ^= c.codePointAt(0); n = Math.imul(n, 16777619); } return n >>> 0; };
const parse = o => { const [glass, one, two] = String(o || '').split(' '); return GLASS.includes(glass) && HUES.includes(one) && HUES.includes(two) ? { glass, one, two } : null; };
// o: the look chosen by hand; else from the id and the section
export function lookOf(o, id, group) {
  const x = parse(o); if (x) return x;
  const [g, a, b] = TOPIC[group] || [GLASS, HUES, ['gold', 'orange', 'teal']], n = sum(id), one = a[(n >>> 4) % a.length], rest = b.filter(y => y !== one);
  return { glass: g[n % g.length], one, two: rest[(n >>> 9) % rest.length] || 'gold' };
}
export function wallLook(cat, id) { const [g, a] = WALLS[cat] || [GLASS, HUES], n = sum(id || cat); return { glass: g[n % g.length], one: a[(n >>> 5) % a.length] }; }
export const lookClass = l => `.glass.gl-${l.glass}.a-${l.one}`;
const titleHues = l => [l.one, l.two, THIRD[l.one] === l.two ? 'green' : THIRD[l.one]];
const wordHues = l => { const at = HUES.indexOf(l.one) % WORDS.length; return [...WORDS.slice(at), ...WORDS.slice(0, at)].filter(x => x !== l.one); };

const LETTER = /[\p{L}\p{M}\p{N}]/u;
// where a word or phrase stands in a text as a whole word, -1 if it does not
export function wordAt(text, w, from = 0) {
  for (let i = text.indexOf(w, from); i >= 0 && w; i = text.indexOf(w, i + 1)) if (!LETTER.test(text[i - 1] || ' ') && !LETTER.test(text[i + w.length] || ' ')) return i;
  return -1;
}
// the text with its important words on pills: [text, span, text, ...]. The text itself stays the same, letter by letter
function pills(text, words, hues) {
  const out = []; let at = 0, n = 0;
  for (const w of words || []) {
    const i = wordAt(text, w, at); if (i < 0) continue; if (i > at) out.push(text.slice(at, i));
    out.push(h('span.hl.c-' + hues[n++ % hues.length] + (w.replace(/\p{M}/gu, '').length < 15 ? '.one' : '') + (i ? '' : '.st'), w));   // a short phrase stays on one line
    at = i + w.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
export const titleParts = (text, words, look) => pills(text, words, titleHues(look));
export const descParts = (text, words, look) => pills(text, words, wordHues(look));

// words that carry no meaning of their own are never marked
const PLAIN = new Set(('about above after again against also although among another because become been before being below between both cannot could does doing down during each every everything first from further have having here hers himself into itself just like made make makes many more most much must myself never only other others ours over really same should some such than that their them themselves then there these they thing things this those through under until upon very want wants what when where which while whom whose will with within without would your yours yourself '
  + 'अपना अपनी अपने उनका उनकी उनके इनका इनकी इनके उसका उसकी उसके इसका इसकी इसके किसका किसकी किसके क्या क्यों कैसे कैसी कैसा कौन कौनसा कौनसी जैसे जैसा जैसी होता होती होते होना होने करना करने करता करती करते कीजिए लिए लेकिन मगर और अगर तथा एवं साथ बाद पहले बहुत सिर्फ़ सिर्फ केवल चाहिए सकता सकती सकते रहता रहती रहते हमारा हमारी हमारे तुम्हारा तुम्हारी आपका आपकी आपके '
  + 'کیا کیوں کیسے اپنا اپنی اپنے ہونا ہوتا ہوتی ہوتے کرنا کرنے کرتا کرتی کرتے لیکن ساتھ بعد پہلے بہت صرف چاہیے ہمارا ہماری ہمارے آپکا').split(' '));
// the longest words with a meaning, in the order they stand in the text
export function keyWords(text, max) {
  const s = String(text || ''), seen = new Set(), list = [];
  for (const m of s.matchAll(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu)) { const w = m[0], k = w.toLowerCase(); if (seen.has(k) || PLAIN.has(k) || [...w.replace(/\p{M}/gu, '')].length < (/[a-z]/i.test(w) ? 6 : /\p{Script=Arabic}/u.test(w) ? 4 : 3)) continue; seen.add(k); list.push([w, m.index]); }
  return list.sort((a, b) => b[0].length - a[0].length || a[1] - b[1]).slice(0, Math.min(max, Math.ceil(s.split(/\s+/).length / 3))).sort((a, b) => a[1] - b[1]).map(x => x[0]);
}
// the name of a section on blue glass with the open book, a golden line and the leaf (after the owner's picture)
export const glassHead = (text, ...right) => h('div.section-h.lb-h', h('h2', h('span', text)), h('i.lb-hl', { 'aria-hidden': 'true' }), ...right);
export const wallHead = (text, ...right) => h('div.section-h.lb-h.wpg-head', h('h2', icon('image'), h('span', text)), h('i.lb-hl', { 'aria-hidden': 'true' }), ...right);
