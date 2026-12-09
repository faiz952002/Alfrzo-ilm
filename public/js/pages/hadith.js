// /hadith, /hadith/:c, /hadith/:c/:b - the six major hadith books, an-Nawawi's Forty and Forty Hadith Qudsi.
// Arabic text only, exactly as in the public-domain dataset (js/hadith.js). Translations will be added only from a
// licensed source. Hadith of the day comes from an-Nawawi's Forty.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { S } from '../store.js';
import { COLLECTIONS, SOURCE, isCollection, loadIndex, loadBook, bookOf, dailyIndex } from '../hadith.js';
import { today } from '../dailydata.js';

const PAGE = 40;   // hadith shown at a time in a book (more on request)
const name = c => t('hd.c.' + c);
const ar = (text, cls = 'p.hd-ar') => h(cls, { lang: 'ar', dir: 'rtl' }, text);
const credit = () => h('p.small.muted.center.hd-src', t('hd.source'), ' ', h('a', { href: SOURCE.url, target: '_blank', rel: 'noopener' }, SOURCE.name), ` · ${SOURCE.licence} · ${t('hd.arOnly')}`);
const failed = (view, retry) => view.append(h('div.empty', icon('alert'), h('p', t('hd.error')), h('button.btn.ghost.sm', { type: 'button', onclick: retry }, t('retry'))));

function hadithCard(c, n, text) {
  const ref = `${name(c)} ${n}`;
  const copy = async () => { try { await navigator.clipboard.writeText(`${text}\n\n— ${ref}`); toast(t('hd.copied')); } catch { toast(t('hd.copyNo')); } };
  const share = async () => {
    const url = `${location.origin}${location.pathname}#h-${n}`;
    try { if (navigator.share) await navigator.share({ title: ref, text: `${text}\n\n— ${ref}`, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch { /* closed */ }
  };
  return h('article.card.hd-card', { id: `h-${n}`, 'data-n': n },
    h('div.row.hd-head', h('b.hd-num', `#${n}`), h('span.grow.small.muted', ref),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('hd.copy'), title: t('hd.copy'), onclick: copy }, icon('bookmark')),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('share'), title: t('share'), onclick: share }, icon('share'))),
    ar(text));
}

let fontAsked = false;
const arabicFont = () => { if (!fontAsked) { fontAsked = true; document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); } };

export default async function hadithPage(view, ctx) {
  const { c, b } = ctx.params;
  arabicFont();
  if (c && !isCollection(c)) return notFound(view, ctx);
  if (!c) return home(view, ctx);
  if (!b) return collection(view, ctx, c);
  return book(view, ctx, c, +b);
}

function notFound(view, ctx) {
  ctx.setTitle(t('hd.title'));
  view.append(pageTitle(t('hd.title')), h('div.empty', icon('help'), h('p', t('hd.none')), h('a.btn.sm', { href: '/hadith' }, t('hd.all'))));
}

async function home(view, ctx) {
  ctx.setTitle(t('hd.title'), t('hd.intro'));
  const day = h('section.card.hd-day', h('h2.dy-h', icon('star'), t('hd.day')), h('div.skeleton'));
  view.append(pageTitle(t('hd.title')), h('p.muted', t('hd.intro')), day,
    h('div.hd-grid', ...COLLECTIONS.map(([k, arName]) => h('a.card.hd-coll', { href: `/hadith/${k}`, 'data-c': k },
      ar(arName, 'b.hd-coll-ar'), h('b', name(k)), h('small.muted', t('hd.d.' + k))))),
    credit());
  try {
    const { y, m, d } = today(), idx = await loadIndex('nawawi'), rows = await loadBook('nawawi', idx.books[0].n);
    if (!ctx.alive()) return;
    const [n, text] = rows[dailyIndex(y, m, d, rows.length)];
    day.replaceChildren(h('h2.dy-h', icon('star'), t('hd.day')), hadithCard('nawawi', n, text));
  } catch { day.replaceChildren(h('h2.dy-h', icon('star'), t('hd.day')), h('p.muted.small', t('hd.error'))); }
}

async function collection(view, ctx, c) {
  ctx.setTitle(name(c), t('hd.intro'));
  let idx;
  try { idx = await loadIndex(c); } catch { if (ctx.alive()) failed(view, () => S.go(location.pathname, true)); return; }
  if (!ctx.alive()) return;
  const num = h('input', { type: 'number', min: 1, inputmode: 'numeric', placeholder: t('hd.numPh'), 'aria-label': t('hd.go') });
  const go = h('form.row.hd-go', { onsubmit: e => {
    e.preventDefault();
    const n = +num.value, bk = Number.isFinite(n) ? bookOf(idx, n) : null;
    if (!bk) return toast(t('hd.noNum'));
    S.go(`/hadith/${c}/${bk.n}#h-${n}`);
  } }, num, h('button.btn.sm', { type: 'submit' }, icon('search'), t('hd.go')));
  view.append(pageTitle(name(c)), ar(COLLECTIONS.find(([k]) => k === c)[1], 'p.hd-coll-ar.center'),
    h('p.muted', t('hd.count', { n: idx.total.toLocaleString('en-IN'), b: idx.books.length })), go,
    h('ol.hd-books', ...idx.books.map(bk => h('li', h('a.card', { href: `/hadith/${c}/${bk.n}` },
      h('b.hd-bn', String(bk.n)), h('span.grow', bk.title || name(c)), h('small.muted', `${bk.first}–${bk.last}`))))),
    credit());
}

async function book(view, ctx, c, b) {
  let idx, rows;
  try { idx = await loadIndex(c); const bk = idx.books.find(x => x.n === b); if (bk) rows = await loadBook(c, b); } catch { if (ctx.alive()) failed(view, () => S.go(location.pathname + location.hash, true)); return; }
  if (!ctx.alive()) return;
  const pos = idx.books.findIndex(x => x.n === b);
  if (pos < 0 || !rows) return notFound(view, ctx);
  const bk = idx.books[pos], title = bk.title || name(c);
  ctx.setTitle(`${title} · ${name(c)}`, t('hd.intro'));
  const list = h('div.hd-list'), more = h('button.btn.ghost', { type: 'button', onclick: () => show(shown + PAGE) }, t('hd.more'));
  let shown = 0;
  function show(upto) {
    const next = Math.min(rows.length, upto);
    list.append(...rows.slice(shown, next).map(([n, text]) => hadithCard(c, n, text)));
    shown = next; more.hidden = shown >= rows.length;
  }
  const nav = h('nav.row.hd-nav',
    pos > 0 ? h('a.btn.ghost.sm', { href: `/hadith/${c}/${idx.books[pos - 1].n}` }, '‹ ', t('hd.prev')) : h('span'),
    h('a.btn.ghost.sm', { href: `/hadith/${c}` }, icon('book'), t('hd.books')),
    pos < idx.books.length - 1 ? h('a.btn.ghost.sm', { href: `/hadith/${c}/${idx.books[pos + 1].n}` }, t('hd.next'), ' ›') : h('span'));
  view.append(pageTitle(title), h('p.muted', `${name(c)} · ${t('hd.book')} ${b} · ${bk.first}–${bk.last} · ${t('hd.countB', { n: bk.count })}`),
    list, more, nav, credit());
  // a link to one hadith (#h-123): show up to it and scroll there
  const want = +(location.hash.match(/^#h-(\d+(?:\.\d+)?)$/)?.[1] ?? NaN);
  const at = rows.findIndex(([n]) => n === want);
  show(at >= 0 ? Math.max(PAGE, at + 1) : PAGE);
  if (at >= 0) requestAnimationFrame(() => { const el = document.getElementById(`h-${want}`); if (el) { el.classList.add('hl'); el.scrollIntoView({ block: 'start' }); } });
}
