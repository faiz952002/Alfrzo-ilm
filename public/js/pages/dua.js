// /dua and /dua/:cat - morning and evening adhkar, dhikr after salah, daily and selected duas. Arabic, transliteration,
// English meaning and the source reference, exactly as in the MIT-licensed fitrahive/dua-dhikr dataset
// (public/data/dua, built and checked by tools/dua-import.mjs). Nothing is translated or written here.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { today } from '../dailydata.js';
import { foldAr, foldTr } from '../quransearch.js';
import { noteMark } from '../bookmarksync.js';
import { photoCard } from '../photocard.js';

export const DUA_CATS = ['morning-dhikr', 'evening-dhikr', 'dhikr-after-salah', 'daily-dua', 'selected-dua'];
const CAT_ICON = { 'morning-dhikr': 'star', 'evening-dhikr': 'clock', 'dhikr-after-salah': 'dome', 'daily-dua': 'lotus', 'selected-dua': 'heart' };
const SOURCE = { name: 'fitrahive/dua-dhikr', url: 'https://github.com/fitrahive/dua-dhikr' };
let data = null;
export const loadDuas = () => data ??= fetch('/data/dua/dua.json.gz').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { data = null; throw e; });

const credit = () => h('p.small.muted.center.hd-src', t('du.source'), ' ', h('a', { href: SOURCE.url, target: '_blank', rel: 'noopener' }, SOURCE.name),
  ' · ', h('a', { href: '/data/dua/LICENSE.txt', target: '_blank' }, 'MIT'), ' · ', t('du.enOnly'));

// saved duas: [section, number], newest first, on this device (and with the account when signed in)
const MARKS = 'alfrzo.dua.marks', MAX_MARKS = 300;
export function marks() {
  let a = null; try { a = JSON.parse(localStorage.getItem(MARKS)); } catch { /* storage blocked */ }
  return Array.isArray(a) ? a.filter(m => Array.isArray(m) && DUA_CATS.includes(m[0]) && Number.isInteger(m[1]) && m[1] >= 1) : [];
}
const isMarked = (c, n) => marks().some(m => m[0] === c && m[1] === n);
function toggleMark(c, n) {
  const on = !isMarked(c, n), rest = marks().filter(m => m[0] !== c || m[1] !== n);
  try { localStorage.setItem(MARKS, JSON.stringify(on ? [[c, n], ...rest].slice(0, MAX_MARKS) : rest)); } catch { /* private mode */ }
  noteMark('dua', [c, n], on);   // with the account too, when signed in (js/bookmarksync.js)
  return on;
}

function duaCard(cat, i, d) {
  const text = [d.title, d.arabic, d.latin, d.meaning, d.source ? `(${d.source})` : ''].filter(Boolean).join('\n\n');
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast(t('hd.copied')); } catch { toast(t('hd.copyNo')); } };
  const share = async () => {
    const url = `${location.origin}/dua/${cat}#d-${i + 1}`;
    try { if (navigator.share) await navigator.share({ title: d.title, text, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch { /* closed */ }
  };
  return h('article.card.hd-card.du-card', { id: `d-${i + 1}` },
    h('div.row.hd-head', h('b.hd-num', `${i + 1}`), h('h2.grow.du-t', d.title),
      h('button.iconbtn.sm.hd-mark', { type: 'button', 'aria-label': t('qr.mark'), title: t('qr.mark'), 'aria-pressed': String(isMarked(cat, i + 1)), onclick: e => {
        const on = toggleMark(cat, i + 1); e.currentTarget.setAttribute('aria-pressed', String(on)); toast(t(on ? 'qr.marked' : 'qr.unmarked'));
      } }, icon('bookmark')),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('hd.copy'), title: t('hd.copy'), onclick: copy }, icon('copy')),
      h('button.iconbtn.sm', { type: 'button', 'data-card': '', 'aria-label': t('pc.make'), title: t('pc.make'), onclick: () => photoCard({ ar: d.arabic, text: d.meaning, lang: 'en', dir: 'ltr', ref: d.title, src: d.source, file: `dua-${i + 1}` }) }, icon('image')),
      h('button.iconbtn.sm', { type: 'button', 'aria-label': t('share'), title: t('share'), onclick: share }, icon('share'))),
    h('p.hd-ar', { lang: 'ar', dir: 'rtl' }, d.arabic),
    d.latin ? h('p.du-lat', { lang: 'ar-Latn' }, d.latin) : null,
    d.meaning ? h('p.du-mean', { lang: 'en' }, d.meaning) : null,
    d.notes ? h('p.small.muted', { lang: 'en' }, d.notes) : null,
    d.benefits ? h('details.du-more', h('summary.small', t('du.benefit')), h('p.small', { lang: 'en' }, d.benefits)) : null,
    d.source ? h('p.small.du-src', icon('book'), ' ', d.source) : null);
}

let fontAsked = false;
const arabicFont = () => { if (!fontAsked) { fontAsked = true; if (!document.querySelector('link[href*="family=Amiri"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); } };   // the server already adds it on these pages

export default async function duaPage(view, ctx) {
  arabicFont();
  const cat = ctx.params.cat;
  if (cat && !DUA_CATS.includes(cat)) {
    ctx.setTitle(t('du.title'));
    return view.append(pageTitle(t('du.title')), h('div.empty', icon('help'), h('p', t('du.none')), h('a.btn.sm', { href: '/dua' }, t('du.all'))));
  }
  let d;
  const wait = h('div.skeleton'); view.append(wait);
  try { d = await loadDuas(); } catch {
    if (!ctx.alive()) return;
    wait.replaceWith(h('div.empty', icon('alert'), h('p', t('hd.error')), h('button.btn.ghost.sm', { type: 'button', onclick: () => location.reload() }, t('retry'))));
    return;
  }
  if (!ctx.alive()) return;
  wait.remove();
  const byCat = Object.fromEntries(d.categories.map(c => [c.slug, c.items]));
  if (!cat) {
    ctx.setTitle(t('du.title'), t('du.intro'));
    const daily = byCat['daily-dua'], { y, m, d: dd } = today();
    const i = Math.floor(Date.UTC(y, m - 1, dd) / 864e5) % daily.length;
    const hour = new Date().getHours(), now = hour >= 3 && hour < 12 ? 'morning-dhikr' : hour >= 15 && hour < 22 ? 'evening-dhikr' : null;
    // find a dua by its title, Arabic, transliteration, meaning or reference (all words, any order); ?q= in the address
    const all = d.categories.filter(c => DUA_CATS.includes(c.slug)).flatMap(c => c.items.map((x, i) => ({ cat: c.slug, i, x,
      hay: [foldTr(x.title || ''), foldAr(x.arabic || ''), foldTr(x.latin || ''), foldTr(x.meaning || ''), foldTr(x.source || '')].join(' \u0000 ') })));
    const out = h('div.du-hits', { 'aria-live': 'polite' }), rest = [];
    const q0 = (new URLSearchParams(location.search).get('q') || '').slice(0, 100);
    const find = h('input', { type: 'search', name: 'q', value: q0, placeholder: t('du.findPh'), 'aria-label': t('du.find') });
    const run = q => {
      const words = foldTr(q).trim().split(' ').filter(Boolean);
      const u = new URL(location.href); if (words.length) u.searchParams.set('q', q.trim()); else u.searchParams.delete('q');
      history.replaceState(history.state, '', u.pathname + u.search);
      rest.forEach(el => { el.hidden = words.length > 0; });
      if (!words.length) return out.replaceChildren();
      const hits = all.filter(a => words.every(w => a.hay.includes(w)));
      out.replaceChildren(h('p.small.muted.du-hitcount', hits.length ? t(hits.length === 1 ? 'du.found1' : 'du.found', { n: hits.length }) : t('du.noneFound')),
        ...hits.map(({ cat: c, i, x }) => h('a.card.du-hit', { href: `/dua/${c}#d-${i + 1}` },
          h('small.ln-ref', `${t('du.c.' + c)} · ${i + 1}`), h('b', x.title), x.meaning ? h('span.small.muted.du-hitm', { lang: 'en' }, x.meaning) : null)));
    };
    find.addEventListener('input', () => run(find.value));
    const findBox = h('form.an-find.du-find', { role: 'search', onsubmit: e => { e.preventDefault(); run(find.value); } }, icon('search'), find);
    const nowCard = now ? h('a.card.du-now', { href: `/dua/${now}` }, icon(CAT_ICON[now]), h('span.grow', h('b', t('du.c.' + now)), h('small.muted', t('du.nowHint'))), icon('chev')) : null;
    const dayCard = h('section.card.hd-day', h('h2.dy-h', icon('star'), t('du.day')), duaCard('daily-dua', i, daily[i]));
    const saved = marks().filter(([c, n]) => n <= byCat[c].length);
    const markBox = saved.length ? h('section.qr-marks.du-marks', h('h2.dy-h', icon('bookmark'), t('du.marks')),
      h('div.qr-marklist', ...saved.map(([c, n]) => {
        const row = h('div.card.row.qr-markrow', { 'data-m': `${c}:${n}` }, h('a.grow', { href: `/dua/${c}#d-${n}` }, h('b', byCat[c][n - 1].title), h('small.muted', ` ${t('du.c.' + c)}`)),
          h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qr.unmark'), title: t('qr.unmark'), onclick: () => { toggleMark(c, n); row.remove(); if (!markBox.querySelector('.qr-markrow')) markBox.remove(); } }, icon('x')));
        return row;
      }))) : null;
    rest.push(...[markBox, nowCard, dayCard].filter(Boolean));
    view.append(pageTitle(t('du.title')), h('p.muted', t('du.intro')), findBox, out,
      ...[markBox, nowCard].filter(Boolean),   // (Element.append would write "null" as text)
      dayCard,
      h('div.hd-grid', ...DUA_CATS.map(c => h('a.card.hd-coll.du-cat', { href: `/dua/${c}`, 'data-c': c },
        icon(CAT_ICON[c]), h('b', t('du.c.' + c)), h('small.muted', t('du.n', { n: byCat[c].length }))))),
      credit());
    if (q0) run(q0);
    return;
  }
  ctx.setTitle(t('du.c.' + cat), t('du.intro'));
  const items = byCat[cat];
  view.append(pageTitle(t('du.c.' + cat)), h('p.muted', t('du.n', { n: items.length })),
    h('div.hd-list', ...items.map((x, i) => duaCard(cat, i, x))),
    h('nav.row.hd-nav', h('a.btn.ghost.sm', { href: '/dua' }, icon('book'), t('du.all')), h('a.btn.ghost.sm', { href: '/tasbeeh' }, icon('lotus'), t('tb.title'))),
    credit());
  const want = +(location.hash.match(/^#d-(\d+)$/)?.[1] ?? NaN);
  if (want >= 1 && want <= items.length) requestAnimationFrame(() => { const el = document.getElementById(`d-${want}`); if (el) { el.classList.add('hl'); el.scrollIntoView({ block: 'start' }); } });
}
