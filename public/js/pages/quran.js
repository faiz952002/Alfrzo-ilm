// /quran, /quran/:s - the Quran in Arabic: the Tanzil "Simple" text, unchanged (public/data/quran, built and
// cross-checked by tools/quran-import.mjs). The Bismillah is shown above each surah except at-Tawba (in al-Fatiha it
// is verse 1). No translation yet: one will be added only from a licensed source. Last place read and the text size
// are kept on this device only.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { S } from '../store.js';
import { today } from '../dailydata.js';

export const SOURCE = { name: 'Tanzil Project', url: 'https://tanzil.net', licence: 'CC BY 3.0', text: 'Tanzil Quran Text (Simple, Version 1.1)' };
const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadIndex = () => get('/data/quran/index.json');          // { total, bismillah, surahs: [{ n, ar, name, en, rev, ayas, bism? }], juz: [[s, v]], sajda: [[s, v, obligatory]] }
export const loadSurah = n => get(`/data/quran/${n}.json.gz`);          // [verse text, ...]

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const arNum = n => String(n).replace(/\d/g, d => AR_DIGITS[d]);
const LAST = 'alfrzo.quran.last', SIZE = 'alfrzo.quran.size', SIZES = [1.35, 1.6, 1.9, 2.25, 2.6];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const MARKS = 'alfrzo.quran.marks', MAX_MARKS = 300;
export const marks = () => { const a = store.get(MARKS); return Array.isArray(a) ? a.filter(m => Array.isArray(m) && Number.isInteger(m[0]) && Number.isInteger(m[1])) : []; };
const isMarked = (s, v) => marks().some(([a, b]) => a === s && b === v);
function toggleMark(s, v) {
  const on = !isMarked(s, v), rest = marks().filter(([a, b]) => a !== s || b !== v);
  store.set(MARKS, on ? [[s, v], ...rest].slice(0, MAX_MARKS) : rest);
  return on;
}
// ayah of the day: all 6236 verses in turn, the same one for everyone on the same calendar day
export function ayahOfDay(index, { y, m, d }) {
  let i = ((Math.floor(Date.UTC(y, m - 1, d) / 864e5) % index.total) + index.total) % index.total;
  for (const x of index.surahs) { if (i < x.ayas) return { s: x.n, v: i + 1 }; i -= x.ayas; }
  return { s: 1, v: 1 };
}
export const lastRead = () => { const x = store.get(LAST); return x && Number.isInteger(x.s) && Number.isInteger(x.v) ? x : null; };

let fontAsked = false;
const arabicFont = () => { if (!fontAsked) { fontAsked = true; document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); } };
const ar = (text, cls) => h(cls, { lang: 'ar', dir: 'rtl' }, text);
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const credit = () => h('p.small.muted.center.hd-src', t('qr.source'), ' ', h('a', { href: SOURCE.url, target: '_blank', rel: 'noopener' }, SOURCE.text),
  ' · ', h('a', { href: '/data/quran/LICENSE.txt', target: '_blank' }, SOURCE.licence), ` · ${t('qr.arOnly')}`);
const failed = view => view.append(h('div.empty', icon('alert'), h('p', t('qr.error')), h('button.btn.ghost.sm', { type: 'button', onclick: () => S.go(location.pathname + location.hash, true) }, t('retry'))));
const juzOf = (index, s, v) => { let j = 1; index.juz.forEach(([js, jv], i) => { if (s > js || (s === js && v >= jv)) j = i + 1; }); return j; };

export default async function quranPage(view, ctx) {
  arabicFont();
  const s = ctx.params.s;
  if (s === undefined) return home(view, ctx);
  if (!/^\d{1,3}$/.test(s) || +s < 1 || +s > 114) return notFound(view, ctx);
  return surah(view, ctx, +s);
}

function notFound(view, ctx) {
  ctx.setTitle(t('qr.title'));
  view.append(pageTitle(t('qr.title')), h('div.empty', icon('help'), h('p', t('qr.notFound')), h('a.btn.sm', { href: '/quran' }, t('qr.all'))));
}

function surahRow(x) {
  return h('a.card.qr-row', { href: `/quran/${x.n}`, 'data-n': x.n },
    h('span.qr-no', String(x.n)),
    h('span.grow.qr-names', h('b', x.name), h('small.muted', { lang: 'en' }, `${x.en} · ${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })}`)),
    ar(x.ar, 'span.qr-ar'));
}

async function home(view, ctx) {
  ctx.setTitle(t('qr.title'), t('qr.intro'));
  const wait = h('div.skeleton');
  view.append(pageTitle(t('qr.title')), h('p.muted', t('qr.intro')), wait);
  let index;
  try { index = await loadIndex(); } catch { if (ctx.alive()) { wait.remove(); failed(view); } return; }
  if (!ctx.alive()) return;
  const last = lastRead(), lastS = last && index.surahs[last.s - 1];
  const cont = lastS && last.v >= 1 && last.v <= lastS.ayas
    ? h('a.card.qr-cont', { href: `/quran/${last.s}#v-${last.v}` }, icon('book'), h('span.grow', h('b', t('qr.continue')), h('small.muted', t('qr.contAt', { s: lastS.name, v: last.v }))), h('span', '›'))
    : null;

  const dayRef = ayahOfDay(index, today()), dayS = index.surahs[dayRef.s - 1];
  const dayBox = h('a.card.qr-day', { href: `/quran/${dayRef.s}#v-${dayRef.v}` }, h('small.muted', t('qr.day')), h('div.skeleton'));
  loadSurah(dayRef.s).then(a => { if (ctx.alive()) dayBox.replaceChildren(h('small.muted', t('qr.day')), ar(a[dayRef.v - 1], 'p.qr-ar.qr-dayar'), h('small.ln-ref', `${dayS.name} ${dayRef.s}:${dayRef.v}`)); })
    .catch(() => { if (ctx.alive()) dayBox.replaceChildren(h('small.muted', t('qr.day')), h('b', `${dayS.name} ${dayRef.s}:${dayRef.v}`)); });
  const saved = marks().filter(([s, v]) => s >= 1 && s <= 114 && v >= 1 && v <= index.surahs[s - 1].ayas);
  const markBox = saved.length ? h('section.qr-marks', h('h2.dy-h', icon('bookmark'), t('qr.marks')),
    h('div.qr-marklist', ...saved.map(([s, v]) => {
      const row = h('div.card.row.qr-markrow', { 'data-m': `${s}:${v}` }, h('a.grow', { href: `/quran/${s}#v-${v}` }, h('b', index.surahs[s - 1].name), h('small.muted', ` ${s}:${v}`)),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qr.unmark'), title: t('qr.unmark'), onclick: () => { toggleMark(s, v); row.remove(); if (!markBox.querySelector('.qr-markrow')) markBox.remove(); } }, icon('x')));
      return row;
    }))) : null;

  const list = h('div.qr-list', ...index.surahs.map(surahRow));
  const none = h('p.muted.center', { hidden: true }, t('qr.none'));
  const find = h('input', { type: 'search', placeholder: t('qr.find'), 'aria-label': t('qr.find'), oninput: () => {
    const raw = find.value.trim(), q = norm(raw); let shown = 0;
    for (const el of list.children) {
      const x = index.surahs[+el.dataset.n - 1];
      const hit = !raw || String(x.n) === raw || (q && (norm(x.name).includes(q) || norm(x.en).includes(q))) || x.ar.includes(raw);
      el.hidden = !hit; if (hit) shown++;
    }
    none.hidden = shown > 0;
  } });
  const juzList = h('div.qr-juz', { hidden: true }, ...index.juz.map(([js, jv], i) =>
    h('a.card', { href: `/quran/${js}#v-${jv}`, 'data-j': i + 1 }, h('b', t('qr.juz', { n: i + 1 })), h('small.muted', `${index.surahs[js - 1].name} ${js}:${jv}`))));
  const surahBox = h('div', h('div.an-find', icon('search'), find), list, none);
  const tab = (key, show) => h('button.chip', { type: 'button', 'data-tab': key, 'aria-pressed': String(show), onclick: e => {
    for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    surahBox.hidden = key !== 'surahs'; juzList.hidden = key !== 'juzs';
  } }, t('qr.' + key));
  wait.replaceWith(...[cont, dayBox, markBox, h('div.row.qr-tabs', { role: 'group' }, tab('surahs', true), tab('juzs', false)), surahBox, juzList, credit()].filter(Boolean));
}

async function surah(view, ctx, n) {
  let index, ayat;
  try { [index, ayat] = await Promise.all([loadIndex(), loadSurah(n)]); } catch { if (ctx.alive()) failed(view); return; }
  if (!ctx.alive()) return;
  const x = index.surahs[n - 1];
  ctx.setTitle(`${x.name} (${x.en}) · ${t('qr.title')}`, `${x.ar} · ${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })}`);

  let size = store.get(SIZE); if (!Number.isInteger(size) || size < 0 || size >= SIZES.length) size = 1;
  const text = h('div.qr-text', { style: `--qr-size:${SIZES[size]}rem` });
  const setSize = d => { size = Math.max(0, Math.min(SIZES.length - 1, size + d)); text.style.setProperty('--qr-size', SIZES[size] + 'rem'); store.set(SIZE, size); };
  const sajda = new Map(index.sajda.filter(([s]) => s === n).map(([, v, w]) => [v, w]));
  const juzStart = new Map(index.juz.map(([s, v], i) => [`${s}:${v}`, i + 1]));

  const ayaEl = (v, body) => {
    const ref = `${x.name} ${n}:${v}`, j = juzStart.get(`${n}:${v}`);
    const copy = async () => { try { await navigator.clipboard.writeText(`${body}\n\n— ${ref}`); toast(t('qr.copied')); } catch { toast(t('hd.copyNo')); } };
    const share = async () => {
      const url = `${location.origin}/quran/${n}#v-${v}`;
      try { if (navigator.share) await navigator.share({ title: ref, text: `${body}\n\n— ${ref}`, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch { /* closed */ }
    };
    return h('article.qr-aya', { id: `v-${v}`, 'data-v': v },
      j && v !== 1 ? h('p.qr-juzmark', t('qr.juz', { n: j })) : null,
      h('p.qr-ar', { lang: 'ar', dir: 'rtl' }, body, ' ', h('span.qr-end', { 'aria-label': t('qr.aya', { n: v }) }, `۝${arNum(v)}`)),
      h('div.row.qr-tools',
        h('span.small.muted.grow', `${n}:${v}`, sajda.has(v) ? h('span.qr-sajda', t(sajda.get(v) ? 'qr.sajdaW' : 'qr.sajda')) : null),
        h('button.iconbtn.sm.qr-mark', { type: 'button', 'aria-label': t('qr.mark'), title: t('qr.mark'), 'aria-pressed': String(isMarked(n, v)), onclick: e => {
          const on = toggleMark(n, v); e.currentTarget.setAttribute('aria-pressed', String(on)); toast(t(on ? 'qr.marked' : 'qr.unmarked'));
        } }, icon('bookmark')),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('hd.copy'), title: t('hd.copy'), onclick: copy }, icon('copy')),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('share'), title: t('share'), onclick: share }, icon('share'))));
  };
  text.append(...ayat.map((body, i) => ayaEl(i + 1, body)));

  const num = h('input', { type: 'number', min: 1, inputmode: 'numeric', placeholder: t('qr.ayaPh'), 'aria-label': t('qr.go') });
  const go = h('form.row.hd-go', { onsubmit: e => {
    e.preventDefault();
    const v = +num.value;
    if (!Number.isInteger(v) || v < 1 || v > x.ayas) return toast(t('qr.noAya'));
    jump(v); history.replaceState(history.state, '', `#v-${v}`);
  } }, num, h('button.btn.sm', { type: 'submit' }, icon('search'), t('qr.go')));
  const sizer = h('div.row.qr-size', h('span.small.muted', t('qr.size')),
    h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qr.size') + ' −', onclick: () => setSize(-1) }, 'A−'),
    h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qr.size') + ' +', onclick: () => setSize(1) }, 'A+'));
  const nav = h('nav.row.hd-nav',
    n > 1 ? h('a.btn.ghost.sm', { href: `/quran/${n - 1}` }, '‹ ', t('qr.prev')) : h('span'),
    h('a.btn.ghost.sm', { href: '/quran' }, icon('book'), t('qr.all')),
    n < 114 ? h('a.btn.ghost.sm', { href: `/quran/${n + 1}` }, t('qr.next'), ' ›') : h('span'));

  view.append(pageTitle(x.name),
    h('div.card.qr-head', ar(x.ar, 'p.qr-sname'), h('p.small.muted', `${x.en} · ${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })} · ${t('qr.juz', { n: juzOf(index, n, 1) })}`),
      n !== 1 && n !== 9 ? ar(x.bism || index.bismillah, 'p.qr-bism') : null),
    h('div.row.qr-bar', go, sizer), text, nav, credit());

  // remember the verse at the top of the screen (on this device only)
  let saveT = 0;
  const onScroll = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      for (const el of text.children) { if (el.getBoundingClientRect().bottom > 90) { store.set(LAST, { s: n, v: +el.dataset.v }); break; } }
    }, 400);
  };
  addEventListener('scroll', onScroll, { passive: true });
  ctx.cleanup(() => { removeEventListener('scroll', onScroll); clearTimeout(saveT); });

  function jump(v) {
    const el = document.getElementById(`v-${v}`); if (!el) return;
    text.querySelectorAll('.qr-aya.hl').forEach(e => e.classList.remove('hl'));
    el.classList.add('hl'); el.scrollIntoView({ block: 'start' });
    store.set(LAST, { s: n, v });
  }
  const want = +(location.hash.match(/^#v-(\d+)$/)?.[1] ?? NaN);
  if (want >= 1 && want <= x.ayas) requestAnimationFrame(() => jump(want));
  else store.set(LAST, { s: n, v: 1 });
}
