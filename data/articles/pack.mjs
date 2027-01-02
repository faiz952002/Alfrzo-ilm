// data/articles/<slug>.txt (one article in three languages, readable) -> public/data/articles/index.json.gz (the list) and
// public/data/articles/<slug>.json.gz (what the reader loads). Run after every change:  node data/articles/pack.mjs
//
//   cat: fiqh                 the category (slug) the article stands in
//   level: 1                  1 beginner, 2 intermediate, 3 advanced
//   note: islam               the notice shown with it: islam, health, money, law (or none)
//   date: 2026-12-28          the day it was published
//   tags: wuzu, ghusl         more words the search finds it by
//   see: /hadith, /dua        pages of the app that go with it
//   muslim: 397=885           Sahih Muslim: the usual number (Abdul Baqi) = the number in our data; needed for every "Muslim 397"
//                             in the text (names with a number - Bukhari 757 - become links to the hadith)
//   @en / @hi                 the same article in English and Hindi (Roman Hindi is made from the Hindi by roman.mjs):
//     # title     ~ short description     % introduction of the category (one line)     ## heading     - list item     1. step     ! important     ? example     = key point
//     a plain line is a paragraph; a line starting with [ stands in the English part only and is put at the same place in
//     the others:  [img 1]   [q 2:183] or [q 2:183-184]   [h 5496] (HadeethEnc)   [b bukhari:8] (Arabic text of the collection)
// How an article looks on its card (colours, and the words that stand out) is in looks.txt.
//
// Verses and hadith are never written by hand: only their number is, and the text, translation, book and grade come from
// public/data/quran and public/data/hadith. The two languages must have the same parts in the same order (checked here).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { roman } from './roman.mjs';
import { GLASS, HUES, wordAt } from '../../public/js/artlook.js';

const R = new URL('../../', import.meta.url).pathname, SRC = R + 'data/articles/', OUT = R + 'public/data/articles/', D = R + 'public/data/';
export const LANGS = ['en', 'hi', 'ro'];
const NOTES = ['none', 'islam', 'health', 'money', 'law'];
const memo = new Map();
const gz = f => { if (!memo.has(f)) memo.set(f, JSON.parse(gunzipSync(readFileSync(D + f)))); return memo.get(f); };
const js = f => { if (!memo.has(f)) memo.set(f, JSON.parse(readFileSync(D + f))); return memo.get(f); };

// a passage of the Quran: { s, from, to, ar: [verse], en: [..], hi: [..], en_n / hi_n: footnotes } exactly as in public/data/quran
export function verses(ref) {
  const m = /^(\d+):(\d+)(?:-(\d+))?$/.exec(ref); if (!m) throw new Error('verse ' + ref);
  const s = +m[1], from = +m[2], to = +(m[3] || m[2]), ar = gz(`quran/${s}.json.gz`), pick = list => { const x = list.slice(from - 1, to); if (x.length !== to - from + 1 || x.some(v => !v)) throw new Error('verse ' + ref); return x; };
  const tr = id => pick(gz(`quran/tr/${id}/${s}.json.gz`)).map(v => [v].flat()), en = tr('english_rwwad'), hi = tr('hindi_omari'), first = x => x.map(v => v[0]), notes = x => x.flatMap(v => v.slice(1));
  return { s, from, to, ar: pick(ar).map(v => (Array.isArray(v) ? v[0] : v)), en: first(en), hi: first(hi), en_n: notes(en), hi_n: notes(hi) };   // _n: the translator's footnotes
}
let heBook = null;
// a hadeeth of HadeethEnc: Arabic, English, Hindi, who narrated it and its grade, exactly as published
export function hadeeth(id) {
  if (!heBook) { heBook = new Map(); for (const b of js('hadith/hadeethenc/index.json').books) for (const [n, x] of gz(`hadith/hadeethenc/${b.n}.json.gz`)) heBook.set(n, [b.n, x]); }
  const f = heBook.get(+id); if (!f) throw new Error('hadeeth ' + id);
  const [b, ar] = f, o = { id: +id, book: b, ar };
  for (const l of ['en', 'hi']) { const tr = gz(`hadith/tr/he-${l}/hadeethenc/${b}.json.gz`)[id], x = gz(`hadith/he/${l}/${b}.json.gz`)[id]; if (tr) o[l] = tr; if (x) { o['by_' + l] = x.a; o['grade_' + l] = x.g; } }
  if (!o.en || !o.hi || !o.by_en || !o.grade_en) throw new Error(`hadeeth ${id}: a translation, source or grade is missing`);
  return o;
}
// a hadith of one of the collections by its number: the Arabic text
export function collected(ref) {
  const [c, n] = ref.split(':'), ix = js(`hadith/${c}/index.json`);
  for (const b of ix.books) { const row = gz(`hadith/${c}/${b.n}.json.gz`).find(r => String(r[0]) === n); if (row) return { c, n: +n, book: b.n, ar: row[1] }; }
  throw new Error('hadith ' + ref);
}

const KIND = [[/^## +/, 'h'], [/^- +/, 'li'], [/^\d+\. +/, 'st'], [/^! +/, 'im'], [/^\? +/, 'ex'], [/^= +/, 'key']];
export function parse(text, slug = '?') {
  const fail = m => { throw new Error(`${slug}: ${m}`); };
  const [head, ...parts] = text.replace(/\r/g, '').split(/^@(?=(?:en|hi)$)/m), meta = {};
  for (const l of head.split('\n')) { const m = /^(\w+): *(.*)$/.exec(l); if (m) meta[m[1]] = m[2].trim(); else if (l.trim()) fail('unknown line ' + l); }
  const lang = {};
  for (const p of parts) {
    const l = p.slice(0, 2), o = lang[l] = { title: '', desc: '', intro: '', b: [], raw: [] };
    for (const line of p.slice(2).split('\n').map(x => x.trim()).filter(Boolean)) {
      let m;
      if ((m = /^# +(.+)$/.exec(line))) o.title = m[1];
      else if ((m = /^~ +(.+)$/.exec(line))) o.desc = m[1];
      else if ((m = /^% +(.+)$/.exec(line))) o.intro = m[1];
      else if ((m = /^\[(img|q|h|b) +([\w:-]+)\]$/.exec(line))) { if (l !== 'en') fail('a [ ] line outside the English part'); o.raw.push([{ img: 'img', q: 'q', h: 'he', b: 'hb' }[m[1]], m[2]]); }
      else { const k = KIND.find(([re]) => re.test(line)), x = [k ? k[1] : 'p', k ? line.replace(k[0], '') : line]; o.b.push(x); o.raw.push(x); }
    }
    if (!o.title || !o.desc) fail(l + ': title or description missing');
  }
  for (const l of ['en', 'hi']) if (!lang[l]) fail('no @' + l);
  const x = lang.hi; lang.ro = { title: roman(x.title), desc: roman(x.desc), intro: roman(x.intro), b: x.b.map(([k, s]) => [k, roman(s)]) };
  const shape = l => lang[l].b.map(x => x[0]).join(' ');
  for (const l of ['hi']) if (shape(l) !== shape('en')) { const a = shape('en').split(' '), b = shape(l).split(' '), at = a.findIndex((x, j) => x !== b[j]), i = at < 0 ? a.length : at; fail(`${l} has other parts than en (part ${i + 1}: ${a[i]} / ${b[i]}; ${a.length} / ${b.length}) near "${(lang[l].b[i] || lang[l].b.at(-1))[1].slice(0, 50)}"`); }
  const level = +meta.level, note = meta.note || 'none';
  if (![1, 2, 3].includes(level)) fail('level'); if (!NOTES.includes(note)) fail('note'); if (!/^[a-z0-9-]+$/.test(meta.cat || '')) fail('cat'); if (!/^\d{4}-\d\d-\d\d$/.test(meta.date || '')) fail('date');
  const list = x => (x || '').split(',').map(s => s.trim()).filter(Boolean);
  if (LANGS.some(l => !lang[l].intro !== !lang.en.intro)) fail('introduction not in all languages');
  return { slug, cat: meta.cat, level, note, date: meta.date, tags: list(meta.tags), see: list(meta.see), muslim: Object.fromEntries(list(meta.muslim).map(x => x.split('='))), lang };
}
// "Bukhari 757" in the text -> the page of that hadith on this site: { 'bukhari:757': '/hadith/bukhari/10#h-757' }
const BOOKS = { Bukhari: 'bukhari', Muslim: 'muslim', 'Abu Dawud': 'abudawud', Tirmidhi: 'tirmidhi', Nasai: 'nasai', 'Ibn Majah': 'ibnmajah' };
function references(a) {
  const out = {};
  for (const [, x] of [['', a.lang.en.title], ...a.lang.en.b]) for (const m of x.matchAll(/(Bukhari|Muslim|Abu Dawud|Tirmidhi|Nasai|Ibn Majah) (?=\(?\d)\(?(\d+)/g)) {
    const c = BOOKS[m[1]], n = c === 'muslim' ? a.muslim[m[2]] : m[2]; if (!n) throw new Error(`${a.slug}: Muslim ${m[2]} has no "muslim: ${m[2]}=..." in the head`);
    const h = collected(`${c}:${n}`); out[`${c}:${m[2]}`] = `/hadith/${c}/${h.book}#h-${h.n}`;
  }
  return out;
}
// looks.txt: { slug: { o: 'sky blue gold', k: { en: [words of the title, words of the description], hi, ro } } }. Every word must stand
// in the text, in the same order; no two articles have the same look
export function looks(text, list) {
  const out = {}, seen = new Map(); let a = null; const fail = m => { throw new Error('looks.txt: ' + m); };
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const m = /^(hi|en): (.+)$/.exec(line);
    if (!m) { const [s, glass, one, two] = line.trim().split(' '), o = `${glass} ${one} ${two}`; a = list.find(x => x.s === s) || fail('no article ' + s); if (!GLASS.includes(glass) || !HUES.includes(one) || !HUES.includes(two) || one === two) fail(`${s}: ${o}`); if (out[s]) fail(s + ' twice'); if (seen.has(o)) fail(`${s} looks like ${seen.get(o)}`); seen.set(o, s); out[s] = { o, k: {} }; continue; }
    const parts = m[2].split(' | ').map(x => x.split(', ')); if (parts.length !== 2) fail(`${a.s} ${m[1]}: words of the title | words of the description`);
    for (const l of m[1] === 'hi' ? ['hi', 'ro'] : ['en']) out[a.s].k[l] = parts.map((ws, j) => {
      const full = (j ? a.x : a.t)[l], low = l === 'ro' ? full.toLowerCase() : full; let at = 0;
      return ws.map(w => { const x = l === 'ro' ? roman(w).toLowerCase() : w, i = wordAt(low, x, at); if (i < 0) fail(`${a.s} ${l}: "${x}" does not stand ${at ? 'there (or not in this order)' : 'there'}: ${full}`); at = i + x.length; return full.slice(i, at); });
    });
  }
  for (const x of list) if (!out[x.s]?.k.en || !out[x.s].k.hi) fail('nothing for ' + x.s);
  return out;
}
const words = o => o.b.reduce((n, x) => n + x[1].split(/\s+/).length, 0);
export function build(a, photos) {
  const pics = photos[a.slug]; if (!pics?.length) throw new Error(a.slug + ': no photos');
  let i = 0; const used = new Set([0]);
  const blocks = a.lang.en.raw.map(([k, x]) => {
    if (k === 'img') { const n = +x; if (!pics[n]) throw new Error(`${a.slug}: photo ${x} is missing`); used.add(n); return { k, n }; }
    if (k === 'q') return { k, ref: x, ...verses(x) };
    if (k === 'he') return { k, ...hadeeth(x) };
    if (k === 'hb') return { k, ...collected(x) };
    const j = i++; return { k, ...Object.fromEntries(LANGS.map(l => [l, a.lang[l].b[j][1]])) };
  });
  if (used.size !== pics.length) throw new Error(`${a.slug}: ${pics.length} photos, ${used.size} used`);
  const min = Object.fromEntries(LANGS.map(l => [l, Math.max(1, Math.round((words(a.lang[l]) + blocks.reduce((n, b) => n + (b.k === 'q' ? 40 * (b.to - b.from + 1) : b.k === 'he' ? 70 : 0), 0)) / 180))]));
  const each = k => Object.fromEntries(LANGS.map(l => [l, a.lang[l][k]]));
  const item = { s: a.slug, c: a.cat, l: a.level, d: a.date, m: min, t: each('title'), x: each('desc'), g: a.tags }; if (a.lang.en.intro) item.i = each('intro');
  return { item, page: { ...item, note: a.note, see: a.see, refs: references(a), pics: pics.map(p => ({ by: p.by, url: p.url, w: p.w, h: p.h })), b: blocks } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(OUT, { recursive: true });
  const photos = JSON.parse(readFileSync(SRC + 'photos.json', 'utf8')), order = readFileSync(SRC + 'order.txt', 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  const files = readdirSync(SRC).filter(f => f.endsWith('.txt') && !/^(order|roman|looks)\./.test(f)).map(f => f.slice(0, -4)), only = process.argv.slice(2);
  const missing = files.filter(f => !order.includes(f)); if (missing.length) throw new Error('not in order.txt: ' + missing.join(', '));
  const list = []; let bad = 0, n = 0;
  for (const s of order) {
    if (!files.includes(s)) { if (!only.length) { console.log('no text yet: ' + s); bad++; } continue; }
    try {
      const { item, page } = build(parse(readFileSync(`${SRC}${s}.txt`, 'utf8'), s), photos), text = JSON.stringify(page), f = `${OUT}${s}.json.gz`;
      list.push(item); if (existsSync(f) && gunzipSync(readFileSync(f)).toString() === text) continue;
      writeFileSync(f, gzipSync(text, { level: 9 })); n++;
    } catch (e) { console.log(e.message); bad++; }
  }
  if (!bad) { const look = looks(readFileSync(SRC + 'looks.txt', 'utf8'), list); for (const x of list) Object.assign(x, look[x.s]); }
  const ix = OUT + 'index.json.gz', all = JSON.stringify(list); if (!existsSync(ix) || gunzipSync(readFileSync(ix)).toString() !== all) writeFileSync(ix, gzipSync(all, { level: 9 }));
  // who took the photos at the top of the category pages (group-<slug>, cat-<slug>)
  const cr = OUT + 'credits.json.gz', heads = JSON.stringify(Object.fromEntries(Object.entries(photos).filter(([k]) => /^(group|cat)-/.test(k)).map(([k, [p]]) => [k, [p.by, p.url]]))); if (!existsSync(cr) || gunzipSync(readFileSync(cr)).toString() !== heads) writeFileSync(cr, gzipSync(heads, { level: 9 }));
  for (const f of readdirSync(OUT)) if (f !== 'index.json.gz' && f !== 'credits.json.gz' && !order.includes(f.slice(0, -8))) unlinkSync(OUT + f);
  console.log(`${list.length} articles, ${n} written, ${bad} to do`); process.exitCode = bad ? 1 : 0;
}
