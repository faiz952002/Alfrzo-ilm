// /hadith, /hadith/:c, /hadith/:c/:b - the six major hadith books, an-Nawawi's Forty and Forty Hadith Qudsi.
// Arabic text only, exactly as in the public-domain dataset (js/hadith.js). Translations will be added only from a
// licensed source. Hadith of the day comes from an-Nawawi's Forty. A chapter opens as a book (js/hadithbook.js) or, if the
// reader prefers, as a list of cards.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.hadithbook.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { S } from '../store.js';
import { COLLECTIONS, bookTitle, sourceOf, isCollection, loadIndex, loadBook, loadAll, findBook, dailyIndex, searchHadith } from '../hadith.js';
import { findRanges, foldTr } from '../quransearch.js';
import { today } from '../dailydata.js';
import { noteMark } from '../bookmarksync.js';
import { hadithReader, lastHadith } from '../hadithbook.js';
import { photoCard } from '../photocard.js';

const PAGE = 40;   // hadith shown at a time in a book (more on request)
const name = c => t('hd.c.' + c);

// saved hadith: [collection, book, number], newest first, on this device (and with the account when signed in)
const MARKS = 'alfrzo.hadith.marks', MAX_MARKS = 300;
export function marks() {
  let a = null; try { a = JSON.parse(localStorage.getItem(MARKS)); } catch { /* storage blocked */ }
  return Array.isArray(a) ? a.filter(m => Array.isArray(m) && isCollection(m[0]) && Number.isInteger(m[1]) && Number.isInteger(m[2])) : [];
}
const isMarked = (c, n) => marks().some(m => m[0] === c && m[2] === n);
function toggleMark(c, b, n) {
  const on = !isMarked(c, n), rest = marks().filter(m => m[0] !== c || m[2] !== n);
  try { localStorage.setItem(MARKS, JSON.stringify(on ? [[c, b, n], ...rest].slice(0, MAX_MARKS) : rest)); } catch { /* private mode */ }
  noteMark('hadith', [c, b, n], on);   // with the account too, when signed in (js/bookmarksync.js)
  return on;
}
// a few texts of the dataset hold a "<br>": a new line
const plain = text => text.replace(/\s*<br\s*\/?>\s*/gi, '\n');
const ar = (text, cls = 'p.hd-ar') => h(cls, { lang: 'ar', dir: 'rtl' }, plain(text));
// read a chapter as a book or as a list
const VIEW = 'alfrzo.hadith.view';
const asList = () => { try { return localStorage.getItem(VIEW) === 'list'; } catch { return false; } };
const setView = v => { try { localStorage.setItem(VIEW, v); } catch { /* private mode */ } };
// the source of the text shown (c: one collection; none: the list of all collections, from both sources)
const credit = c => {
  const line = (s, more) => h('p.small.muted.center.hd-src', t('hd.source'), ' ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.name), ` · ${s.licence}${more}`);
  if (!c) return h('div', line(sourceOf('bukhari'), ` · ${t('hd.trSome')}`), line(sourceOf('hadeethenc'), ` · ${t('hd.heNote')}`));
  return line(sourceOf(c), c === 'hadeethenc' ? ` · ${t('hd.heNote')}` : ['bukhari', 'muslim'].includes(c) ? ` · ${t('hd.trSome')}` : ` · ${t('hd.arOnly')}`);
};
const failed = (view, retry) => view.append(h('div.empty', icon('alert'), h('p', t('hd.error')), h('button.btn.ghost.sm', { type: 'button', onclick: retry }, t('retry'))));

function hadithCard(c, b, n, text) {
  const ref = `${name(c)} ${n}`;
  const copy = async () => { try { await navigator.clipboard.writeText(`${plain(text)}\n\n— ${ref}`); toast(t('hd.copied')); } catch { toast(t('hd.copyNo')); } };
  const share = async () => {
    const url = `${location.origin}/hadith/${c}/${b}#h-${n}`;   // the hadith in its book (also from the hadith of the day)
    try { if (navigator.share) await navigator.share({ title: ref, text: `${plain(text)}\n\n— ${ref}`, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch { /* closed */ }
  };
  return h('article.card.hd-card', { id: `h-${n}`, 'data-n': n },
    h('div.row.hd-head', h('b.hd-num', `#${n}`), h('span.grow.small.muted', ref),
      h('button.iconbtn.sm.hd-mark', { type: 'button', 'aria-label': t('qr.mark'), title: t('qr.mark'), 'aria-pressed': String(isMarked(c, n)), onclick: e => {
        const on = toggleMark(c, b, n); e.currentTarget.setAttribute('aria-pressed', String(on)); toast(t(on ? 'qr.marked' : 'qr.unmarked'));
      } }, icon('bookmark')),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('hd.copy'), title: t('hd.copy'), onclick: copy }, icon('copy')),
      h('button.iconbtn.sm', { type: 'button', 'data-card': '', 'aria-label': t('pc.make'), title: t('pc.make'), onclick: () => photoCard({ ar: plain(text), ref, file: `${c}-${n}` }) }, icon('image')),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('share'), title: t('share'), onclick: share }, icon('share'))),
    ar(text));
}

let fontAsked = false;
const arabicFont = () => { if (!fontAsked) { fontAsked = true; if (!document.querySelector('link[href*="family=Amiri"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); } };   // the server already adds it on these pages

export default async function hadithPage(view, ctx) {
  const { c, b } = ctx.params;
  arabicFont();
  if (c && !isCollection(c)) return notFound(view, ctx);
  if (!c) return home(view, ctx);
  if (!b) return collection(view, ctx, c);
  return asList() ? book(view, ctx, c, +b) : openedBook(view, ctx, c, +b);
}

// the cover of a collection: its Arabic name in gold on leather, each collection in its own colour (css .hb-cover)
const bookPic = c => h('span.hb-cover', { 'data-c': c, 'aria-hidden': 'true' }, h('i', { lang: 'ar', dir: 'rtl' }, COLLECTIONS.find(([k]) => k === c)[1]));

function notFound(view, ctx) {
  ctx.setTitle(t('hd.title'));
  view.append(pageTitle(t('hd.title')), h('div.empty', icon('help'), h('p', t('hd.none')), h('a.btn.sm', { href: '/hadith' }, t('hd.all'))));
}

async function home(view, ctx) {
  ctx.setTitle(t('hd.title'), t('hd.intro'));
  const day = h('section.card.hd-day', h('h2.dy-h', icon('star'), t('hd.day')), h('div.skeleton'));
  // search: choose a collection (the search runs on its page), or all eight here (a bigger download, so only when chosen)
  const sp = new URLSearchParams(location.search), q0 = (sp.get('q') || '').slice(0, 100), inAll = sp.get('in') === 'all';
  const hq = h('input', { type: 'search', name: 'q', placeholder: t('hd.sPh'), 'aria-label': t('hd.searchAll'), lang: 'ar', dir: 'auto', value: q0 });
  const hc = h('select.hd-hsel', { 'aria-label': t('hd.sIn') }, ...COLLECTIONS.map(([k]) => h('option', { value: k }, name(k))),
    h('option', { value: 'all' }, t('hd.sAllOpt')));
  if (inAll) hc.value = 'all';
  const hsearch = h('form.hd-hsearch', { role: 'search', onsubmit: e => {
    e.preventDefault();
    if (foldTr(hq.value).replace(/ /g, '').length < 2) return toast(t('hd.sShort'));
    const q = encodeURIComponent(hq.value.trim());
    S.go(hc.value === 'all' ? `/hadith?q=${q}&in=all` : `/hadith/${hc.value}?q=${q}`);
  } }, h('div.an-find', icon('search'), hq), h('div.row.hd-hrow', h('label.small.muted', t('hd.sIn'), ' ', hc), h('button.btn.sm', { type: 'submit' }, t('hd.sGo'))));
  const allOut = h('div.hd-hits.hd-allhits', { 'aria-live': 'polite' });
  const saved = marks();
  const markBox = saved.length ? h('section.qr-marks.hd-marks', h('h2.dy-h', icon('bookmark'), t('hd.marks')),
    h('div.qr-marklist', ...saved.map(([c, b, n]) => {
      const row = h('div.card.row.qr-markrow', { 'data-m': `${c}:${n}` }, h('a.grow', { href: `/hadith/${c}/${b}#h-${n}` }, h('b', name(c)), h('small.muted', ` #${n}`)),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qr.unmark'), title: t('qr.unmark'), onclick: () => { toggleMark(c, b, n); row.remove(); if (!markBox.querySelector('.qr-markrow')) markBox.remove(); } }, icon('x')));
      return row;
    }))) : null;
  view.append(pageTitle(t('hd.title')), h('p.muted', t('hd.intro')), hsearch, allOut,
    h('div.hd-grid', ...COLLECTIONS.map(([k, arName]) => h('a.card.hd-coll', { href: `/hadith/${k}`, 'data-c': k },
      bookPic(k), ar(arName, 'b.hd-coll-ar'), h('b', name(k)), h('small.muted', t('hd.d.' + k))))), ...(markBox ? [markBox] : []), day,
    credit());
  if (inAll && foldTr(q0).replace(/ /g, '').length >= 2) searchAll(ctx, q0, allOut, day);
  try {
    const { y, m, d } = today(), idx = await loadIndex('nawawi'), rows = await loadBook('nawawi', idx.books[0].n);
    if (!ctx.alive()) return;
    const [n, text] = rows[dailyIndex(y, m, d, rows.length)];
    day.replaceChildren(h('h2.dy-h', icon('star'), t('hd.day')), hadithCard('nawawi', idx.books[0].n, n, text));
  } catch { day.replaceChildren(h('h2.dy-h', icon('star'), t('hd.day')), h('p.muted.small', t('hd.error'))); }
}

// the same words in all eight collections, one after the other (each file is kept for this visit and offline);
// a few results per collection, with a link to all of them on the collection's page
const ALL_SHOW = 5;
async function searchAll(ctx, q, out, day) {
  day.hidden = true;
  const status = h('p.small.muted.center.hd-sload', { role: 'status' }), groups = h('div.hd-groups');
  out.replaceChildren(status, groups);
  let total = 0; const failed = [];
  for (const [i, [c]] of COLLECTIONS.entries()) {
    status.textContent = t('hd.sAllProgress', { i: i + 1, n: COLLECTIONS.length });
    let idx, all;
    try { [idx, all] = await Promise.all([loadIndex(c), loadAll(c)]); } catch { if (!ctx.alive()) return; failed.push(c); continue; }   // the others are still searched
    if (!ctx.alive()) return;
    const { hits, more, words } = searchHadith(q, idx, all);
    total += hits.length;
    if (!hits.length) continue;
    const href = `/hadith/${c}?q=${encodeURIComponent(q)}`;
    groups.append(h('section.hd-group', { 'data-c': c },
      h('h2.hd-gh', h('span.grow', name(c)), h('small.muted', t(more ? 'hd.sMoreN' : hits.length === 1 ? 'hd.sFound1' : 'hd.sFound', { n: hits.length }))),
      h('div.hd-hitlist', ...hits.slice(0, ALL_SHOW).map(x => hitCard(c, x, words))),
      hits.length > ALL_SHOW ? h('a.btn.ghost.sm.hd-gall', { href }, t('hd.sSeeAll', { n: more ? `${hits.length}+` : hits.length }), ' ›') : null));
  }
  if (failed.length) {
    status.replaceChildren(t('hd.sAllFailed', { list: failed.map(name).join(', ') }), ' ',
      h('button.linkbtn', { type: 'button', onclick: () => searchAll(ctx, q, out, day) }, t('retry')));
  } else status.textContent = total ? t('hd.sAllDone') : t('hd.sNone');
}

async function collection(view, ctx, c) {
  ctx.setTitle(name(c), t('hd.intro'));
  let idx;
  try { idx = await loadIndex(c); } catch { if (ctx.alive()) failed(view, () => S.go(location.pathname, true)); return; }
  if (!ctx.alive()) return;
  const num = h('input', { type: 'number', min: 1, inputmode: 'numeric', placeholder: t('hd.numPh'), 'aria-label': t('hd.go') });
  const go = h('form.row.hd-go', { onsubmit: async e => {
    e.preventDefault();
    const n = +num.value;
    let bk = null;
    try { bk = Number.isInteger(n) ? await findBook(c, idx, n) : null; } catch { return toast(t('hd.error')); }
    if (!ctx.alive()) return;
    if (!bk) return toast(t('hd.noNum'));
    S.go(`/hadith/${c}/${bk.n}#h-${n}`);
  } }, num, h('button.btn.sm', { type: 'submit' }, icon('search'), t('hd.go')));
  // search in this collection's Arabic text; ?q= keeps the search in the address
  const startQ = (new URLSearchParams(location.search).get('q') || '').slice(0, 100);
  const sq = h('input', { type: 'search', name: 'q', placeholder: t('hd.sPh'), 'aria-label': t('hd.search'), lang: 'ar', dir: 'auto' });
  const out = h('div.hd-hits', { 'aria-live': 'polite' });
  let seq = 0;   // a newer search wins over one still waiting for the download
  const runSearch = async q => {
    const my = ++seq;
    q = q.trim(); if (foldTr(q).replace(/ /g, '').length < 2) { out.replaceChildren(h('p.muted.center', t('hd.sShort'))); return; }
    // the first search downloads the whole collection (up to 1.4 MB, kept for later); say so while it loads
    out.replaceChildren(h('p.small.muted.center.hd-sload', { role: 'status' }, t('hd.sLoading')), h('div.skeleton'));
    let all;
    try { all = await loadAll(c); } catch { if (ctx.alive() && my === seq) out.replaceChildren(h('p.muted.center', t('hd.error'))); return; }
    if (!ctx.alive() || my !== seq) return;
    const { hits, more, words } = searchHadith(q, idx, all);
    const list = h('div.hd-hitlist'), next = h('button.btn.ghost', { type: 'button', onclick: () => show(shown + PAGE) }, t('hd.more'));
    let shown = 0;
    const show = upto => {
      const end = Math.min(hits.length, upto);
      list.append(...hits.slice(shown, end).map(x => hitCard(c, x, words)));
      shown = end; next.hidden = shown >= hits.length;
    };
    // the same words in the other collections (each is searched on its own page, one download each)
    const also = h('nav.hd-also', { 'aria-label': t('hd.sAlso') }, h('span.small.muted', t('hd.sAlso')),
      ...COLLECTIONS.filter(([k]) => k !== c).map(([k]) => h('a.chip', { href: `/hadith/${k}?q=${encodeURIComponent(q)}`, 'data-c': k }, name(k))));
    out.replaceChildren(h('p.small.muted.hd-hitcount', hits.length ? t(more ? 'hd.sMore' : hits.length === 1 ? 'hd.sFound1' : 'hd.sFound', { n: hits.length }) : t('hd.sNone')), list, next, also);
    show(PAGE);
  };
  const search = h('form.an-find.hd-search', { role: 'search', onsubmit: e => {
    e.preventDefault();
    const u = new URL(location.href); u.searchParams.set('q', sq.value.trim()); history.replaceState(history.state, '', u.pathname + u.search);
    runSearch(sq.value);
  } }, icon('search'), sq, h('button.btn.sm', { type: 'submit' }, t('hd.sGo')));
  const last = lastHadith(c), on = last && idx.books.some(x => x.n === last[0]);
  const open = h('a.card.hb-open', { href: on ? `/hadith/${c}/${last[0]}#h-${last[1]}` : `/hadith/${c}/${idx.books[0].n}`, onclick: () => setView('book') }, bookPic(c), h('span.grow', h('b', t(on ? 'hb.cont' : 'hb.open')), h('small.muted', on ? t('hb.contAt', { b: last[0], n: last[1] }) : t('hb.openSub'))), h('span', '›'));
  view.append(pageTitle(name(c)), ar(COLLECTIONS.find(([k]) => k === c)[1], 'p.hd-coll-ar.center'),
    h('p.muted', t('hd.count', { n: idx.total.toLocaleString('en-IN'), b: idx.books.length })), open, go,
    search, h('p.small.muted', t('hd.sHelp')), out,
    h('ol.hd-books', ...idx.books.map(bk => h('li', h('a.card', { href: `/hadith/${c}/${bk.n}` },
      h('b.hd-bn', String(bk.n)), h('span.grow', bookTitle(bk, getLang()) || name(c)), h('small.muted', c === 'hadeethenc' ? t('hd.countB', { n: bk.count }) : h('bdi', { dir: 'ltr' }, `${bk.first}–${bk.last}`)))))),
    credit(c));
  if (startQ) { sq.value = startQ; runSearch(startQ); }
}

// one search result: the reference (opens the hadith in its book) and the text with the found words marked
function hitCard(c, { b, n, text }, words) {
  const parts = []; let at = 0;
  for (const [x, y] of findRanges(text, words)) { if (x > at) parts.push(text.slice(at, x)); parts.push(h('mark', text.slice(x, y))); at = y; }
  if (at < text.length) parts.push(text.slice(at));
  return h('a.card.hd-hit', { href: `/hadith/${c}/${b}#h-${n}`, 'data-n': n },
    h('small.ln-ref', `${name(c)} ${n} · ${t('hd.book')} ${b}`), h('p.hd-ar.hd-hitar', { lang: 'ar', dir: 'rtl' }, ...parts));
}

// a chapter as an open book, whose pages go on into the next chapter
async function openedBook(view, ctx, c, b) {
  let idx; try { idx = await loadIndex(c); } catch { if (ctx.alive()) failed(view, () => S.go(location.pathname + location.hash, true)); return; }
  if (!ctx.alive()) return;
  const pos = idx.books.findIndex(x => x.n === b); if (pos < 0) return notFound(view, ctx);
  ctx.setTitle(`${bookTitle(idx.books[pos], getLang()) || name(c)} · ${name(c)}`, t('hd.intro'));
  document.body.classList.add('hb-on'); let shut = null; ctx.cleanup(() => { document.body.classList.remove('hb-on'); shut?.(); });   // an open sheet closes when the page is left
  const reader = hadithReader(ctx, { sheet: f => { shut = f; }, card: hadithCard, isMarked, toggleMark, marks, go: p => S.go(p), title: x => ctx.setTitle(x, t('hd.intro')), list: () => { setView('list'); S.go(location.pathname + location.hash, true); } }, c, idx);
  const n = +(location.hash.match(/^#h-(\d+(?:\.\d+)?)$/)?.[1] ?? NaN);
  view.append(reader.el, credit(c)); reader.start(pos, n);
}

async function book(view, ctx, c, b) {
  let idx, rows;
  try { idx = await loadIndex(c); const bk = idx.books.find(x => x.n === b); if (bk) rows = await loadBook(c, b); } catch { if (ctx.alive()) failed(view, () => S.go(location.pathname + location.hash, true)); return; }
  if (!ctx.alive()) return;
  const pos = idx.books.findIndex(x => x.n === b);
  if (pos < 0 || !rows) return notFound(view, ctx);
  const bk = idx.books[pos], title = bookTitle(bk, getLang()) || name(c);
  ctx.setTitle(`${title} · ${name(c)}`, t('hd.intro'));
  const list = h('div.hd-list'), more = h('button.btn.ghost', { type: 'button', onclick: () => show(shown + PAGE) }, t('hd.more'));
  let shown = 0;
  function show(upto) {
    const next = Math.min(rows.length, upto);
    list.append(...rows.slice(shown, next).map(([n, text]) => hadithCard(c, b, n, text)));
    shown = next; more.hidden = shown >= rows.length;
  }
  const nav = h('nav.row.hd-nav',
    pos > 0 ? h('a.btn.ghost.sm', { href: `/hadith/${c}/${idx.books[pos - 1].n}` }, '‹ ', t('hd.prev')) : h('span'),
    h('a.btn.ghost.sm', { href: `/hadith/${c}` }, icon('book'), t('hd.books')),
    pos < idx.books.length - 1 ? h('a.btn.ghost.sm', { href: `/hadith/${c}/${idx.books[pos + 1].n}` }, t('hd.next'), ' ›') : h('span'));
  const toBook = h('button.btn.gold.sm.hb-tobook', { type: 'button', onclick: () => { setView('book'); S.go(location.pathname + location.hash, true); } }, icon('book'), t('hb.asBook'));
  view.append(pageTitle(title), toBook, h('p.muted', `${name(c)} · ${t('hd.book')} ${b} · ${bk.first}–${bk.last} · ${t('hd.countB', { n: bk.count })}`),
    list, more, nav, credit(c));
  // a link to one hadith (#h-123): show up to it and scroll there
  const want = +(location.hash.match(/^#h-(\d+(?:\.\d+)?)$/)?.[1] ?? NaN);
  const at = rows.findIndex(([n]) => n === want);
  show(at >= 0 ? Math.max(PAGE, at + 1) : PAGE);
  if (at >= 0) requestAnimationFrame(() => { const el = document.getElementById(`h-${want}`); if (el) { el.classList.add('hl'); el.scrollIntoView({ block: 'start' }); } });
}
