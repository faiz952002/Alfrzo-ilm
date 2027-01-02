// The article library: detailed articles in every category, written for this site (data/articles, packed by its pack.mjs
// into public/data/articles). The list is one small file; each article is loaded when it is opened. Articles written by
// scholars and admins in the app (js/articles.js, database) are something else and are shown beside these.
// Bookmarks, the reading place and the reading settings are kept in this browser.
import { S, catName, catHref, groupOf } from './store.js';
import { t, getLang } from './i18n.js';
import { inArticle } from './i18n.library.js';
import { h, icon, toast } from './ui.js';
import { lookOf, lookClass, titleParts, descParts } from './artlook.js';

const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadLibrary = () => get('/data/articles/index.json.gz');                 // [{ s slug, c category, l level, d date, m minutes, t title, x description, g tags, o look, k words that stand out }]
export const loadArticle = slug => get(`/data/articles/${slug}.json.gz`);
export const loadCredits = () => get('/data/articles/credits.json.gz');               // { 'group-<slug>' / 'cat-<slug>': [photographer, address of the photo] }
export const isSlug = s => /^[a-z0-9][a-z0-9-]{2,60}$/.test(s || '');

// ---------------- settings of the reader ----------------
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: until the page is closed */ } };
export const READ_LANGS = [['hi', 'हिन्दी'], ['en', 'English'], ['ro', 'Roman Hindi']];
// Hindi, English or Roman Hindi: the person's choice, or the one next to the language of the app
export const readLang = () => { const x = read('alfrzo.read.lang', null); return READ_LANGS.some(([k]) => k === x) ? x : { hi: 'hi', ur: 'ro' }[getLang()] || 'en'; };
export const setReadLang = l => write('alfrzo.read.lang', l);
export const say = key => inArticle(readLang(), key);
export const htmlLang = l => ({ hi: 'hi', en: 'en', ro: 'hi-Latn' })[l];
export const SIZES = [80, 90, 100, 112, 125, 140, 160, 180];
export const readSize = () => { const n = read('alfrzo.read.size', 100); return SIZES.includes(n) ? n : 100; };
export const setReadSize = n => write('alfrzo.read.size', n);

// ---------------- bookmarks and history ----------------
const MARKS = 'alfrzo.read.marks', HIST = 'alfrzo.read.hist';
export const libMarks = () => { const a = read(MARKS, []); return Array.isArray(a) ? a.filter(isSlug) : []; };
export const isMarked = s => libMarks().includes(s);
export function toggleMark(s) {
  const a = libMarks(), on = !a.includes(s); write(MARKS, on ? [s, ...a].slice(0, 300) : a.filter(x => x !== s));
  toast(t(on ? 'lb.savedMsg' : 'lb.unsavedMsg'));
  document.querySelectorAll('.lb-mark').forEach(b => { if (b.dataset.s === s) paintMark(b); });
  return on;
}
// { slug: { p: how far (0-100), t: when } }
export const history = () => { const x = read(HIST, {}); return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
export function noteRead(s, p) {
  const x = history(), old = x[s]?.p || 0; x[s] = { p: Math.max(0, Math.min(100, Math.round(p))), t: Date.now(), m: Math.max(old, x[s]?.m || 0, Math.round(p)) };
  const k = Object.keys(x); if (k.length > 200) k.sort((a, b) => x[b].t - x[a].t).slice(200).forEach(y => delete x[y]);
  write(HIST, x);
}
export const clearHistory = () => write(HIST, {});
export const isDone = s => (history()[s]?.m || 0) >= 90;
function paintMark(b) { const on = isMarked(b.dataset.s); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', t(on ? 'lb.unsave' : 'lb.save')); b.title = t(on ? 'lb.unsave' : 'lb.save'); }
export function markBtn(s, cls = '.iconbtn', label = false) {
  const b = h('button.lb-mark' + cls, { type: 'button', 'data-s': s, onclick: e => { e.preventDefault(); toggleMark(s); } }, icon('bookmark'), label ? h('span', t('lb.save')) : null);
  paintMark(b); return b;
}

// ---------------- finding articles ----------------
export const catOf = a => S.cats.find(c => c.slug === a.c) || null;
export const inCats = (list, cats) => { const s = new Set(cats.map(c => c.slug)); return list.filter(a => s.has(a.c)); };
export const libHref = a => `/articles/${a.s}`;
export const cover = (s, small) => `/img/articles/${s}${small ? '-s' : ''}.webp`;
const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f\u093c]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const texts = new WeakMap();
const textOf = a => { if (!texts.has(a)) { const c = catOf(a), g = groupOf(c); texts.set(a, [fold([a.t.en, a.t.hi, a.t.ro].join(' ')), fold([...Object.values(a.x), ...a.g, a.c, a.s, c?.name_en, c?.name_hi, g?.name_en, g?.name_hi].filter(Boolean).join(' '))]); } return texts.get(a); };
// every word must stand in the title, description, tags or category (any language); words in the title count more
export function searchLibrary(list, q) {
  const w = fold(q).split(' ').filter(Boolean); if (!w.length) return [];
  const starts = (x, y) => (' ' + x).includes(' ' + y);
  return list.map(a => { const [title, rest] = textOf(a); let n = 0; for (const y of w) { if (starts(title, y)) n += 5; else if (starts(rest, y)) n += 2; else if (y.length > 2 && (title + ' ' + rest).includes(y)) n += 1; else return null; } return [n, a]; })
    .filter(Boolean).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
export const byDate = list => [...list].map((a, i) => [a, i]).sort((a, b) => (a[0].d < b[0].d ? 1 : a[0].d > b[0].d ? -1 : a[1] - b[1])).map(x => x[0]);
// the same topic first, then the ones that share the most tags, then the same section
export function related(list, a, n = 4) {
  const g = groupOf(catOf(a)), tags = new Set(a.g);
  const score = b => (b.c === a.c ? 6 : 0) + b.g.filter(x => tags.has(x)).length * 3 + (g && groupOf(catOf(b)) === g ? 2 : 0);
  return list.filter(b => b.s !== a.s).map(b => [score(b), b]).filter(x => x[0] > 0).sort((x, y) => y[0] - x[0]).slice(0, n).map(x => x[1]);
}

// ---------------- how often articles are read (migration 028) ----------------
// Counted without a name: only "this article was opened" and the month. Before 028 is run there are no numbers, and the
// lists "Popular" and "Most read" are not shown at all (nothing is made up).
let stats = null;
// the counters are a part of the database (028_library.sql). Until the owner has made them, the site asks once a day and shows no "popular" list
const NOSTATS = 'alfrzo.read.nostats';
function noCount(e) { if (e && (e.code === 'PGRST202' || e.code === '42883')) write(NOSTATS, Date.now()); return e === undefined ? Date.now() - read(NOSTATS, 0) < 864e5 : null; }
export function loadReads() {
  if (noCount()) return Promise.resolve(null);
  stats ??= Promise.resolve(S.sb ? S.sb.rpc('library_stats') : { error: true }).then(r => (r.error || !Array.isArray(r.data) ? noCount(r.error) : new Map(r.data.map(x => [x.slug, { all: +x.reads || 0, now: +x.recent || 0 }]))), () => null);
  return stats;
}
export function countRead(s) {   // once a day for each article on this device
  const k = 'alfrzo.read.counted', day = new Date().toISOString().slice(0, 10), x = read(k, {}), y = x?.d === day && Array.isArray(x.s) ? x : { d: day, s: [] };
  if (y.s.includes(s) || !S.sb) return;
  y.s.push(s); write(k, y); if (noCount()) return; Promise.resolve(S.sb.rpc('library_read', { p_slug: s })).then(r => { if (r.error) noCount(r.error); }).catch(() => {});
}
export const topBy = (list, reads, key, n) => (reads ? list.filter(a => reads.get(a.s)?.[key] > 0).sort((a, b) => reads.get(b.s)[key] - reads.get(a.s)[key]).slice(0, n) : []);

// ---------------- cards ----------------
export const levelTag = l => h('span.lb-lv.l' + l, icon('star'), t('lb.l' + l));
export const lookFor = a => lookOf(a.o, a.s, groupOf(catOf(a))?.slug);
// the small picture beside the name of a topic: a mosque for the Islamic ones, a book for the others
export const topicTag = (c, cls = 'a.lb-cat') => h(cls, { href: catHref(c) }, icon(groupOf(c)?.slug === 'islamic-spirituality' ? 'dome' : 'book'), catName(c));
export function libCard(a, { reads = null, wide = false } = {}) {
  const l = readLang(), c = catOf(a), p = history()[a.s]?.m || 0, href = libHref(a), look = lookFor(a), [tw, dw] = a.k?.[l] || [];
  return h('article.lb-card' + lookClass(look) + (wide ? '.wide' : ''), { 'data-s': a.s },
    h('a.lb-pic', { href, tabindex: '-1', 'aria-hidden': 'true' }, h('img', { src: cover(a.s, true), alt: '', width: 640, height: 360, loading: 'lazy', decoding: 'async' }), levelTag(a.l)),
    markBtn(a.s),
    h('div.lb-b', c ? topicTag(c) : null,
      h('h3', { dir: 'ltr' }, h('a', { href, lang: htmlLang(l), dir: 'ltr' }, titleParts(a.t[l], tw, look))), h('p', { lang: htmlLang(l), dir: 'ltr' }, descParts(a.x[l], dw, look)),
      h('div.lb-f', h('span.lb-min', icon('clock'), t('lb.min', { n: a.m[l] })), reads ? h('span.lb-min', icon('eye'), String(reads.get(a.s)?.all || 0)) : null, p >= 90 ? h('span.lb-ok', icon('check'), t('lb.done')) : null, h('i.lb-lf', { 'aria-hidden': 'true' }), h('a.btn.sm', { href }, t('lb.read'), icon('arrowR')))),
    p > 0 && p < 90 ? h('i.lb-pr', { style: `width:${p}%` }) : null);
}
export const libGrid = (list, o) => h('div.lb-grid', list.map(a => libCard(a, o)));
export const libStrip = (list, o) => h('div.lb-strip', { tabindex: '0' }, list.map(a => libCard(a, o)));

// the chips All / Beginner / Intermediate / Advanced; pick(level) is called with 0-3
export function levelChips(pick, list) {
  const box = h('div.chips.lb-levels', { role: 'group', 'aria-label': t('lb.level') }); let on = 0;
  const paint = () => box.replaceChildren(...[0, 1, 2, 3].map(l => h('button.chip', { type: 'button', 'aria-pressed': String(on === l), onclick: () => { on = l; paint(); pick(l); } }, t('lb.l' + l), h('small', String(l ? list.filter(a => a.l === l).length : list.length)))));
  paint(); return box;
}
export function langChips(pick) {
  const box = h('div.lb-langs', { role: 'group', 'aria-label': t('lb.lang') });
  const paint = () => box.replaceChildren(...READ_LANGS.map(([k, n]) => h('button', { type: 'button', 'data-l': k, lang: htmlLang(k), 'aria-pressed': String(readLang() === k), onclick: () => { if (readLang() === k) return; setReadLang(k); paint(); pick(k); } }, n)));
  paint(); return box;
}
