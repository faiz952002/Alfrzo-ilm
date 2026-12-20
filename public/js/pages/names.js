// /asma-ul-husna - the 99 Names of Allah: Arabic, transliteration, English meaning and the references given in the
// MIT-licensed wnr-code/asmaul_husna dataset (public/data/names, built and checked by tools/names-import.mjs).
// Shown as published; nothing is translated or written here.
import { t } from '../i18n.js';
import { foldAr } from '../quransearch.js';
import '../i18n.daily.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { today } from '../dailydata.js';

let data = null;
export const loadNames = () => data ??= fetch('/data/names/names.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { data = null; throw e; });
export const nameOfDay = (names, { y, m, d } = today()) => names[Math.floor(Date.UTC(y, m - 1, d) / 864e5) % names.length];
const SOURCE = { name: 'wnr-code/asmaul_husna', url: 'https://github.com/wnr-code/asmaul_husna' };

let fontAsked = false;
const arabicFont = () => { if (!fontAsked) { fontAsked = true; if (!document.querySelector('link[href*="family=Amiri"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); } };   // the server already adds it on these pages
// for finding only: Latin without accents, spaces or hyphens ('Ar Rahmaan' = 'Ar-Rahmaan'); Arabic without its marks
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const normAr = s => foldAr(s).replace(/ /g, '');

export function nameCard(x, open = false) {
  return h('details.card.an-card', { id: `n-${x.n}`, 'data-n': x.n, ...(open ? { open: true } : {}) },
    h('summary', h('span.an-num', String(x.n)), h('b.an-ar', { lang: 'ar', dir: 'rtl' }, x.arabic), h('span.an-lat', x.latin), h('small.an-mean', { lang: 'en' }, x.meaning)),
    x.refs.length ? h('p.small.an-refs', icon('book'), ' ', t('an.refs'), ': ', x.refs.join(' · ')) : null);
}

export default async function namesPage(view, ctx) {
  arabicFont();
  ctx.setTitle(t('an.title'), t('an.intro'));
  const wait = h('div.skeleton'); view.append(pageTitle(t('an.title')), h('p.muted', t('an.intro')), wait);
  let names;
  try { names = await loadNames(); } catch {
    if (ctx.alive()) wait.replaceWith(h('div.empty', icon('alert'), h('p', t('hd.error')), h('button.btn.ghost.sm', { type: 'button', onclick: () => location.reload() }, t('retry'))));
    return;
  }
  if (!ctx.alive()) return;
  const day = nameOfDay(names);
  const grid = h('div.an-grid', ...names.map(x => nameCard(x)));
  const none = h('p.muted.center', { hidden: true }, t('an.none'));
  const find = h('input', { type: 'search', placeholder: t('an.find'), 'aria-label': t('an.find'), oninput: () => {
    const raw = find.value.trim(), q = norm(raw), qa = normAr(raw); let shown = 0;
    for (const el of grid.children) {
      const x = names[+el.dataset.n - 1];
      const hit = !raw || (q && (String(x.n) === q || norm(x.latin).includes(q) || norm(x.meaning).includes(q))) || (qa && normAr(x.arabic).includes(qa));
      el.hidden = !hit; if (hit) shown++;
    }
    none.hidden = shown > 0;
  } });
  wait.replaceWith(
    h('section.card.hd-day.an-day', h('h2.dy-h', icon('star'), t('an.day')), nameCard(day, true)),
    h('div.an-find', icon('search'), find), grid, none,
    h('p.small.muted.center.hd-src', t('an.source'), ' ', h('a', { href: SOURCE.url, target: '_blank', rel: 'noopener' }, SOURCE.name),
      ' · ', h('a', { href: '/data/names/LICENSE.txt', target: '_blank' }, 'MIT'), ' · ', t('du.enOnly')));
  const want = +(location.hash.match(/^#n-(\d+)$/)?.[1] ?? NaN);
  if (want >= 1 && want <= 99) requestAnimationFrame(() => { const el = document.getElementById(`n-${want}`); if (el) { el.open = true; el.classList.add('hl'); el.scrollIntoView({ block: 'center' }); } });
}
