// /quran, /quran/:s - the Quran in Arabic: the Tanzil "Simple" text, unchanged (public/data/quran, built and
// cross-checked by tools/quran-import.mjs). The Bismillah is shown above each surah except at-Tawba (in al-Fatiha it
// is verse 1). Translations of the meanings (Hindi, Urdu, English) come from QuranEnc.com, unchanged, each shown with
// its title, version and a link to its source (public/data/quran/tr, built by tools/translation-import.mjs). Last
// place read, the text size and the chosen translation are kept on this device only.
// The look is the owner's design (night sky, gold, a neon line around each surah); "Night Mode" switches it to the light
// one. Recitation: quranaudio.js. Tafsir: qurantafsir.js. Saving for offline: quranoffline.js.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.quran.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { S } from '../store.js';
import { today } from '../dailydata.js';
import { foldTr, searchQuran } from '../quransearch.js';
import { noteMark } from '../bookmarksync.js';
import { noteProgress } from '../quransync.js';
import { audioSheet, now, onAudio, playFrom, toggle } from '../quranaudio.js';
import { tafsirSheet } from '../qurantafsir.js';
import { offlineSheet } from '../quranoffline.js';

export const SOURCE = { name: 'Tanzil Project', url: 'https://tanzil.net', licence: 'CC BY 3.0', text: 'Tanzil Quran Text (Simple, Version 1.1)' };
const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadIndex = () => get('/data/quran/index.json');          // { total, bismillah, surahs: [{ n, ar, name, en, rev, ayas, bism? }], juz: [[s, v]], sajda: [[s, v, obligatory]] }
export const loadSurah = n => get(`/data/quran/${n}.json.gz`);          // [verse text, ...]
export const loadAll = () => get('/data/quran/all.json.gz');           // [[verse text, ...] for each of the 114 surahs]
export const loadTrText = id => get(`/data/quran/tr/${id}/text.json.gz`); // [[translation text, ...] per surah], no footnotes
export const loadTrIndex = () => get('/data/quran/tr/index.json');      // [{ id, lang, dir, title, version, url }]
export const loadTr = (id, n) => get(`/data/quran/tr/${id}/${n}.json.gz`); // [text | [text, footnotes], ...]
const TR_LANG = { hi: 'हिन्दी', ur: 'اردو', en: 'English' };

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const arNum = n => String(n).replace(/\d/g, d => AR_DIGITS[d]);
const LAST = 'alfrzo.quran.last', SIZE = 'alfrzo.quran.size', TR = 'alfrzo.quran.tr', SIZES = [1.35, 1.6, 1.9, 2.25, 2.6];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const MARKS = 'alfrzo.quran.marks', MAX_MARKS = 300;
// khatam: the juz marked as read in the current reading, and how many full readings were finished (this device, and
// the account when signed in)
const KHATAM = 'alfrzo.quran.khatam';
// saving the last verse / the khatam progress also sends it to the account when signed in (js/quransync.js, 027)
const setLast = x => { store.set(LAST, x); noteProgress('last'); };
const setKhatam = x => { store.set(KHATAM, x); noteProgress('khatam'); };
export const khatam = () => {
  const x = store.get(KHATAM) || {};
  const read = Array.isArray(x.read) ? [...new Set(x.read.filter(j => Number.isInteger(j) && j >= 1 && j <= 30))].sort((a, b) => a - b) : [];
  return { read, done: Number.isInteger(x.done) && x.done > 0 ? x.done : 0 };
};
export const marks = () => { const a = store.get(MARKS); return Array.isArray(a) ? a.filter(m => Array.isArray(m) && Number.isInteger(m[0]) && Number.isInteger(m[1])) : []; };
const isMarked = (s, v) => marks().some(([a, b]) => a === s && b === v);
function toggleMark(s, v) {
  const on = !isMarked(s, v), rest = marks().filter(([a, b]) => a !== s || b !== v);
  store.set(MARKS, on ? [[s, v], ...rest].slice(0, MAX_MARKS) : rest);
  noteMark('quran', [s, v], on);   // with the account too, when signed in (js/bookmarksync.js)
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
const arabicFont = () => { if (!fontAsked) { fontAsked = true; if (!document.querySelector('link[href*="family=Amiri"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); } };   // the server already adds it on these pages
const ar = (text, cls) => h(cls, { lang: 'ar', dir: 'rtl' }, text);
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const credit = () => h('p.small.muted.center.hd-src', t('qr.source'), ' ', h('a', { href: SOURCE.url, target: '_blank', rel: 'noopener' }, SOURCE.text),
  ' · ', h('a', { href: '/data/quran/LICENSE.txt', target: '_blank' }, SOURCE.licence));
// the translation chosen on this device; by default the one in the app's language
export function trChoice(list) {
  const c = store.get(TR);
  if (c === 'none' || list.some(x => x.id === c)) return c;
  return (list.find(x => x.lang === getLang()) || list.find(x => x.lang === 'en') || { id: 'none' }).id;
}
const trText = x => Array.isArray(x) ? x[0] : x;

// the chosen translation of one verse, for the verse-of-the-day cards: its text and where it is from (the footnotes
// are on the surah page, one tap away); nothing when "Arabic only" is chosen or it cannot be loaded
export async function trOfAyah(s, v) {
  try {
    const list = await loadTrIndex(), id = trChoice(list), tr = list.find(x => x.id === id);
    if (!tr) return [];
    const x = (await loadTr(tr.id, s))[v - 1];
    return x === undefined ? [] : [h('p.qr-tr.qr-daytr', { lang: tr.lang, dir: tr.dir }, trText(x)), h('small.muted.qr-daysrc', `${tr.title} · QuranEnc.com`)];
  } catch { return []; }
}
const failed = view => view.append(h('div.empty', icon('alert'), h('p', t('qr.error')), h('button.btn.ghost.sm', { type: 'button', onclick: () => S.go(location.pathname + location.hash, true) }, t('retry'))));
const juzOf = (index, s, v) => { let j = 1; index.juz.forEach(([js, jv], i) => { if (s > js || (s === js && v >= jv)) j = i + 1; }); return j; };

// night (the design's own look, and the default) or the light look; kept on this device
const NIGHT = 'alfrzo.quran.night';
const isNight = () => store.get(NIGHT) !== false;
function theme(on) { const c = document.body.classList; c.toggle('qn-night', on); c.toggle('qn-day', !on); }
function setNight(on) { store.set(NIGHT, on); theme(on); toast(t(on ? 'qn.nightOn' : 'qn.nightOff')); }
// the menu of the design: Home, Quran, Hadith, Dua, More. In the header on wide screens, above the page on phones
const MORE = [['/learn', 'grid', 'ln.title'], ['/rulings', 'scales', 'rl.title'], ['/asma-ul-husna', 'star', 'an.title'], ['/tasbeeh', 'lotus', 'tb.title'], ['/prayer', 'clock', 'pt.title'], ['/calendar', 'calendar', 'hc.title'], ['/qibla', 'compass', 'qb.title'], ['/scholars', 'scholars', 'nav.scholars']];
function pills(cls) {
  const link = (href, ic, label) => h('a', { href, 'aria-current': href === '/quran' ? 'page' : null }, icon(ic), h('span', label));
  const more = h('details.qn-more', h('summary', icon('grid'), h('span', t('qn.more')), icon('chev', 'qn-chev')),
    h('div.qn-menu', ...MORE.map(([href, ic, key]) => link(href, ic, t(key)))));
  return h('nav.qn-nav' + cls, { 'aria-label': t('qn.nav') }, link('/', 'home', t('nav.home')), link('/quran', 'quran', t('qr.menu')), link('/hadith', 'book', t('qn.hadith')), link('/dua', 'lotus', t('qn.dua')), more);
}
function skin(ctx) {
  document.body.classList.add('qn-on'); theme(isNight());
  const bar = document.querySelector('.topbar'), right = bar?.querySelector('.top-r');
  const nav = pills('.in-top'), find = h('a.iconbtn.qn-search', { href: '/search', 'aria-label': t('search') }, icon('search'));
  right?.before(nav); right?.prepend(find);
  const shut = e => { if (e.type === 'keydown' && e.key !== 'Escape') return; for (const d of document.querySelectorAll('.qn-more[open]')) if (e.type === 'keydown' || !d.contains(e.target)) d.open = false; };
  document.addEventListener('click', shut); document.addEventListener('keydown', shut);
  ctx.cleanup(() => { document.body.classList.remove('qn-on', 'qn-night', 'qn-day', 'qn-home'); nav.remove(); find.remove(); document.removeEventListener('click', shut); document.removeEventListener('keydown', shut); });
}
// a sheet (tafsir, recitation, offline) closes when the page is left
function sheets(ctx) { let close = null; ctx.cleanup(() => close?.()); return f => { close = f; }; }

export default async function quranPage(view, ctx) {
  arabicFont(); skin(ctx);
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
    ar(x.ar, 'span.qr-ar'), icon('chev', 'qr-go'));
}

async function home(view, ctx) {
  ctx.setTitle(t('qr.title'), t('qr.intro'));
  document.body.classList.add('qn-home');
  const sheet = sheets(ctx), wait = h('div.skeleton');
  const explore = h('button.btn.gold.qn-explore', { type: 'button' }, icon('quran'), t('qn.explore'), icon('chev'));
  view.append(h('header.qn-hero',
    h('button.back', { type: 'button', 'aria-label': t('back'), onclick: () => (history.length > 1 ? history.back() : S.go('/')) }, icon('arrowL')), pills('.in-page'),
    h('div.qn-hero-txt', h('h1', h('span', t('qn.h1a')), ' ', h('b', t('qn.h1b'))), h('p.qn-tag', t('qn.tag')), h('i.qn-orn', { 'aria-hidden': 'true' }), h('p.qn-rul', t('qn.rul')), explore, h('p.sr-only', t('qr.intro')))), wait);
  let index;
  try { index = await loadIndex(); } catch { if (ctx.alive()) { wait.remove(); failed(view); } return; }
  if (!ctx.alive()) return;
  const last = lastRead(), lastS = last && index.surahs[last.s - 1];
  const cont = lastS && last.v >= 1 && last.v <= lastS.ayas
    ? h('a.card.qr-cont', { href: `/quran/${last.s}#v-${last.v}` }, icon('book'), h('span.grow', h('b', t('qr.continue')), h('small.muted', t('qr.contAt', { s: lastS.name, v: last.v }))), h('span', '›'))
    : null;

  const dayRef = ayahOfDay(index, today()), dayS = index.surahs[dayRef.s - 1];
  // the verse of the day: Arabic with the chosen translation, and beside it the Hindi, Urdu and English translations
  const pill = () => h('small.ln-ref', { title: t('qn.dayRead') }, icon('quran'), h('bdi', `${dayS.name} ${dayRef.s}:${dayRef.v}`));
  const dayLink = h('a.qr-day', { href: `/quran/${dayRef.s}#v-${dayRef.v}` }, h('div.skeleton')), dayTrs = h('div.qn-trs');
  Promise.all([loadSurah(dayRef.s), trOfAyah(dayRef.s, dayRef.v)]).then(([a, tx]) => { if (ctx.alive()) dayLink.replaceChildren(ar(a[dayRef.v - 1], 'p.qr-ar.qr-dayar'), ...tx, pill()); })
    .catch(() => { if (ctx.alive()) dayLink.replaceChildren(pill()); });
  loadTrIndex().then(async l => {
    const rows = await Promise.all(l.map(tr => loadTr(tr.id, dayRef.s).then(x => [tr, trText(x[dayRef.v - 1])]).catch(() => null)));
    if (!ctx.alive()) return;
    const got = rows.filter(Boolean), chosen = trChoice(l);   // on phones the chosen one is not shown twice
    dayTrs.replaceChildren(...got.map(([tr, x]) => h('div.qn-tr' + (tr.id === chosen ? '.cur' : ''), { 'data-l': tr.lang }, h('b', { lang: tr.lang }, TR_LANG[tr.lang] || tr.lang), h('p', { lang: tr.lang, dir: tr.dir }, x))),
      ...(got.length ? [h('p.small.muted.qn-trsrc', { lang: 'en', dir: 'ltr' }, got.map(([tr]) => `${tr.title} (${tr.version})`).join(' · ') + ' · QuranEnc.com')] : []));
  }).catch(() => {});
  const dayBox = h('section.qn-verse', h('h2.qn-daytab', icon('star'), t('qr.day')),
    h('div.qn-dayl', dayLink, h('div.row.qn-dayacts',
      h('button.chip', { type: 'button', onclick: () => playFrom(index, dayRef.s, dayRef.v) }, icon('play'), t('qn.listen')),
      h('button.chip', { type: 'button', onclick: () => sheet(tafsirSheet(index, loadSurah, dayRef.s, dayRef.v)) }, icon('quran'), t('qn.tafsir')))),
    dayTrs, h('img.qn-niche', { src: '/img/quran/niche.webp', alt: '', width: 336, height: 404, loading: 'lazy' }));
  const saved = marks().filter(([s, v]) => s >= 1 && s <= 114 && v >= 1 && v <= index.surahs[s - 1].ayas);
  const markBox = saved.length ? h('section.qr-marks', h('h2.dy-h', icon('bookmark'), t('qr.marks')),
    h('div.qr-marklist', ...saved.map(([s, v]) => {
      const row = h('div.card.row.qr-markrow', { 'data-m': `${s}:${v}` }, h('a.grow', { href: `/quran/${s}#v-${v}` }, h('b', index.surahs[s - 1].name), h('small.muted', ` ${s}:${v}`)),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qr.unmark'), title: t('qr.unmark'), onclick: () => { toggleMark(s, v); row.remove(); if (!markBox.querySelector('.qr-markrow')) markBox.remove(); } }, icon('x')));
      return row;
    }))) : null;

  // the first surahs, as in the design; "show all" opens the whole list and stays open in this tab
  const ALL = 'alfrzo.quran.all', list = h('div.qr-list', ...index.surahs.map(surahRow));
  const none = h('p.muted.center', { hidden: true }, t('qr.none'));
  const moreBtn = h('button.btn.gold.qn-all', { type: 'button', onclick: () => showAll(list.classList.contains('short'), true) });
  function showAll(on, byTap = false) {
    list.classList.toggle('short', !on); moreBtn.setAttribute('aria-expanded', String(on)); moreBtn.replaceChildren(t(on ? 'qn.showLess' : 'qn.showAll'), icon('chev', on ? 'up' : 'down'));
    try { sessionStorage.setItem(ALL, on ? '1' : ''); } catch { /* private mode */ }
    if (byTap && !on) bar.scrollIntoView({ block: 'start' });
  }
  const find = h('input', { type: 'search', placeholder: t('qr.find'), 'aria-label': t('qr.find'), oninput: () => {
    list.classList.toggle('finding', !!find.value.trim()); moreBtn.hidden = !!find.value.trim();
    const raw = find.value.trim(), q = norm(raw); let shown = 0;
    for (const el of list.children) {
      const x = index.surahs[+el.dataset.n - 1];
      const hit = !raw || String(x.n) === raw || (q && (norm(x.name).includes(q) || norm(x.en).includes(q))) || x.ar.includes(raw);
      el.hidden = !hit; if (hit) shown++;
    }
    none.hidden = shown > 0;
  } });
  // khatam tracker: tick each juz when read; all 30 = one khatam
  const kBar = h('i.qr-kfill'), kText = h('b.qr-ktext'), kDone = h('small.muted.qr-kdone');
  const kRestart = h('button.btn.ghost.sm.qr-krestart', { type: 'button', onclick: () => {
    if (!confirm(t('qr.kRestartQ'))) return;
    setKhatam({ read: [], done: khatam().done }); paintK();
  } }, t('qr.kRestart'));
  const kBox = h('div.card.qr-khatam', h('div.row.qr-khead', h('span.grow', kText, ' ', kDone), kRestart),
    h('div.qr-kbar', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 30, 'aria-label': t('qr.khatam') }, kBar), h('small.muted', t('qr.kNote')));
  const jMark = j => h('button.iconbtn.sm.qr-jread', { type: 'button', 'data-j': j, onclick: () => {
    const k = khatam(), on = !k.read.includes(j);
    let read = on ? [...k.read, j] : k.read.filter(x => x !== j), done = k.done;
    if (on && read.length === 30) { read = []; done++; toast(t('qr.kComplete', { n: done })); } else toast(t(on ? 'qr.jRead' : 'qr.jUnread', { n: j }));
    setKhatam({ read, done }); paintK();
  } }, icon('check'));
  const juzItems = index.juz.map(([js, jv], i) => h('div.qr-jitem',
    h('a.card', { href: `/quran/${js}#v-${jv}`, 'data-j': i + 1 }, h('b', t('qr.juz', { n: i + 1 })), h('small.muted', `${index.surahs[js - 1].name} ${js}:${jv}`)), jMark(i + 1)));
  function paintK() {
    const k = khatam();
    kText.textContent = t('qr.kProgress', { n: k.read.length }); kDone.textContent = k.done ? t('qr.kDone', { n: k.done }) : '';
    kBar.style.width = `${(k.read.length / 30) * 100}%`; kBar.parentNode.setAttribute('aria-valuenow', k.read.length);
    kRestart.hidden = !k.read.length;
    for (const el of juzItems) {
      const b = el.querySelector('.qr-jread'), on = k.read.includes(+b.dataset.j);
      b.setAttribute('aria-pressed', String(on)); el.classList.toggle('read', on);
      const label = t(on ? 'qr.jUnmark' : 'qr.jMark', { n: +b.dataset.j }); b.setAttribute('aria-label', label); b.title = label;
    }
  }
  const juzList = h('div', { hidden: true }, kBox, h('div.qr-juz', ...juzItems));
  paintK();
  const startQ = (new URLSearchParams(location.search).get('q') || '').slice(0, 100);
  // the gold button (or Enter) opens the first surah found
  const findBox = h('form.an-find.qn-find', { role: 'search', hidden: !!startQ, onsubmit: e => {
    e.preventDefault(); const hit = find.value.trim() && [...list.children].find(el => !el.hidden); if (hit) S.go(hit.getAttribute('href')); else find.focus();
  } }, icon('search'), find, h('button.qn-findgo', { type: 'submit', 'aria-label': t('qn.findGo'), title: t('qn.findGo') }, icon('search')));
  const surahBox = h('div', list, none, moreBtn);

  // search in all verses (Arabic, and the translation chosen on this device); ?q= keeps the search in the address
  const sq = h('input', { type: 'search', name: 'q', placeholder: t('qr.vsearchPh'), 'aria-label': t('qr.vsearch') });
  const out = h('div.qr-hits', { 'aria-live': 'polite' });
  const runSearch = async q => {
    q = q.trim(); if (foldTr(q).replace(/ /g, '').length < 2) { out.replaceChildren(h('p.muted.center', t('qr.vshort'))); return; }
    out.replaceChildren(h('div.skeleton'));
    let trs = [], tr = null, arabic = {}, trData = null;
    try {
      trs = await loadTrIndex().catch(() => []); tr = trs.find(x => x.id === trChoice(trs)) || null;
      // one file for the Arabic and one for the chosen translation's text (all surahs), not 114 + 114
      const [a, b] = await Promise.all([loadAll(), tr ? loadTrText(tr.id).catch(() => null) : null]);
      a.forEach((x, i) => { arabic[i + 1] = x; }); if (b) { trData = {}; b.forEach((x, i) => { trData[i + 1] = x; }); }
    } catch { if (ctx.alive()) out.replaceChildren(h('p.muted.center', t('qr.error'))); return; }
    if (!ctx.alive()) return;
    const { hits, more } = searchQuran(q, arabic, trData);
    out.replaceChildren(
      h('p.small.muted.qr-hitcount', hits.length ? t(more ? 'qr.vmore' : hits.length === 1 ? 'qr.vfound1' : 'qr.vfound', { n: hits.length }) : t('qr.vnone')),
      ...hits.map(({ s, v }) => h('a.card.qr-hit', { href: `/quran/${s}#v-${v}` },
        h('small.ln-ref', `${index.surahs[s - 1].name} ${s}:${v}`),
        ar(arabic[s][v - 1], 'p.qr-ar.qr-hitar'),
        trData ? h('p.qr-tr.qr-hittr', { lang: tr.lang, dir: tr.dir }, trText(trData[s][v - 1])) : null)),
      hits.length && trData ? h('p.small.muted.center', t('qr.trBy'), ' ', h('a', { href: tr.url, target: '_blank', rel: 'noopener' }, tr.title), ` · ${t('qr.trVer', { v: tr.version })} · QuranEnc.com`) : null);
  };
  const searchBox = h('div.qr-vsearch', { hidden: true },
    h('form.an-find', { role: 'search', onsubmit: e => {
      e.preventDefault();
      const u = new URL(location.href); u.searchParams.set('q', sq.value.trim()); history.replaceState(history.state, '', u.pathname + u.search);
      runSearch(sq.value);
    } }, icon('search'), sq, h('button.btn.sm', { type: 'submit' }, t('qr.vgo'))),
    h('p.small.muted', t('qr.vhelp')), out);
  const show = key => {
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.tab === key));
    surahBox.hidden = findBox.hidden = key !== 'surahs'; juzList.hidden = key !== 'juzs'; searchBox.hidden = key !== 'search';
  };
  const tab = (key, ic) => h('button.chip', { type: 'button', 'data-tab': key, onclick: () => { show(key); if (key === 'search') sq.focus(); } }, icon(ic), t('qr.' + key));
  const tabs = h('div.row.qr-tabs', { role: 'group' }, tab('surahs', 'quran'), tab('juzs', 'grid'), tab('search', 'search')), bar = h('div.qn-bar', tabs, findBox);
  show(startQ ? 'search' : 'surahs');
  if (startQ) { sq.value = startQ; runSearch(startQ); }
  let open = false; try { open = sessionStorage.getItem(ALL) === '1'; } catch { /* private mode */ }
  showAll(open);
  explore.addEventListener('click', () => { show('surahs'); showAll(true); bar.scrollIntoView({ block: 'start', behavior: 'smooth' }); });

  // the six features of the design
  const at = () => now() || (cont ? { s: last.s, v: last.v } : null);
  const from = d => { const a = at() || d; return { s: a.s, v: Math.max(1, a.v) }; };
  const tile = (key, ic, onclick, more = {}) => h('button.qn-tile', { type: 'button', 'data-f': key, onclick, ...more }, icon(ic), h('span', t('qn.f.' + key)));
  const features = h('section.qn-features', { 'aria-label': t('qn.features') }, h('div.qn-fhead', h('h2', t('qn.features')), h('p.small.muted', t('qn.featuresSub'))),
    h('div.qn-tiles',
      tile('tafsir', 'quran', () => { const a = from(dayRef); sheet(tafsirSheet(index, loadSurah, a.s, a.v)); }),
      tile('audio', 'headphones', () => sheet(audioSheet(index, from({ s: 1, v: 1 })))),
      tile('marks', 'bookmark', () => { const m = view.querySelector('.qr-marks'); if (m) m.scrollIntoView({ block: 'center', behavior: 'smooth' }); else toast(t('qn.noMarks')); }),
      tile('night', isNight() ? 'moon' : 'sun', e => { const on = !isNight(), b = e.currentTarget; setNight(on); b.setAttribute('aria-pressed', String(on)); b.querySelector('svg').replaceWith(icon(on ? 'moon' : 'sun')); }, { 'aria-pressed': String(isNight()) }),
      tile('download', 'download', async () => { const l = await loadTrIndex().catch(() => []); if (ctx.alive()) sheet(offlineSheet(l, trChoice(l))); }),
      tile('share', 'share', async () => {
        const url = `${location.origin}/quran`;
        try { if (navigator.share) await navigator.share({ title: t('qr.title'), text: t('qn.shareText'), url }); else { await navigator.clipboard.writeText(url); toast(t('qn.linkCopied')); } } catch (e) { if (e?.name !== 'AbortError') toast(t('hd.copyNo')); }
      })));
  const foot = h('div.qn-foot', h('img', { src: '/img/quran/foot-l.webp', alt: '', width: 500, height: 176, loading: 'lazy' }), h('p', h('span', t('qn.foot'))), h('img', { src: '/img/quran/foot-r.webp', alt: '', width: 500, height: 177, loading: 'lazy' }));
  wait.replaceWith(h('div.qn-wrap', ...[dayBox, cont, bar, surahBox, juzList, searchBox, features, markBox, foot, credit()].filter(Boolean)));
}

async function surah(view, ctx, n) {
  // the Arabic text does not wait for the translation list: that is fetched alongside and joins the page when it arrives
  let index, ayat, trs = [];
  const trsP = loadTrIndex().catch(() => []);
  try { [index, ayat] = await Promise.all([loadIndex(), loadSurah(n)]); } catch { if (ctx.alive()) failed(view); return; }
  if (!ctx.alive()) return;
  const x = index.surahs[n - 1];
  ctx.setTitle(`${x.name} (${x.en}) · ${t('qr.title')}`, `${x.ar} · ${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })}`);

  const sheet = sheets(ctx);
  let size = store.get(SIZE); if (!Number.isInteger(size) || size < 0 || size >= SIZES.length) size = 1;
  const text = h('div.qr-text', { style: `--qr-size:${SIZES[size]}rem` });
  const setSize = d => { size = Math.max(0, Math.min(SIZES.length - 1, size + d)); text.style.setProperty('--qr-size', SIZES[size] + 'rem'); store.set(SIZE, size); };
  const sajda = new Map(index.sajda.filter(([s]) => s === n).map(([, v, w]) => [v, w]));
  const juzStart = new Map(index.juz.map(([s, v], i) => [`${s}:${v}`, i + 1]));

  const ayaEl = (v, body) => {
    const ref = `${x.name} ${n}:${v}`, j = juzStart.get(`${n}:${v}`);
    // with the translation on screen, its text and source go along (QuranEnc's terms: name the source)
    const full = () => { const tx = cur.list?.[v - 1]; return tx ? `${body}\n\n${trText(tx)}\n\n— ${ref} · ${cur.tr.title} (QuranEnc.com)` : `${body}\n\n— ${ref}`; };
    const copy = async () => { try { await navigator.clipboard.writeText(full()); toast(t('qr.copied')); } catch { toast(t('hd.copyNo')); } };
    const share = async () => {
      const url = `${location.origin}/quran/${n}#v-${v}`;
      try { if (navigator.share) await navigator.share({ title: ref, text: full(), url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch { /* closed */ }
    };
    return h('article.qr-aya', { id: `v-${v}`, 'data-v': v },
      j && v !== 1 ? h('p.qr-juzmark', t('qr.juz', { n: j })) : null,
      h('p.qr-ar', { lang: 'ar', dir: 'rtl' }, body, ' ', h('span.qr-end', { 'aria-label': t('qr.aya', { n: v }) }, `۝${arNum(v)}`)),
      h('div.qr-trbox'),
      h('div.row.qr-tools',
        h('span.small.muted.grow', `${n}:${v}`, sajda.has(v) ? h('span.qr-sajda', t(sajda.get(v) ? 'qr.sajdaW' : 'qr.sajda')) : null),
        h('button.iconbtn.sm.qr-play', { type: 'button', 'aria-label': t('qa.playV'), title: t('qa.playV'), onclick: () => { const a = now(); if (a && a.s === n && a.v === v) toggle(); else playFrom(index, n, v); } }, icon('play')),
        h('button.iconbtn.sm.qr-tafsir', { type: 'button', 'aria-label': t('qt.title'), title: t('qt.title'), onclick: () => sheet(tafsirSheet(index, loadSurah, n, v)) }, icon('quran')),
        h('button.iconbtn.sm.qr-mark', { type: 'button', 'aria-label': t('qr.mark'), title: t('qr.mark'), 'aria-pressed': String(isMarked(n, v)), onclick: e => {
          const on = toggleMark(n, v); e.currentTarget.setAttribute('aria-pressed', String(on)); toast(t(on ? 'qr.marked' : 'qr.unmarked'));
        } }, icon('bookmark')),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('hd.copy'), title: t('hd.copy'), onclick: copy }, icon('copy')),
        h('button.iconbtn.sm', { type: 'button', 'aria-label': t('share'), title: t('share'), onclick: share }, icon('share'))));
  };
  const cur = { tr: null, list: null };
  text.append(...ayat.map((body, i) => ayaEl(i + 1, body)));

  // translation of the meanings: as it comes from QuranEnc.com, with its title, version and source under the surah
  const trCredit = h('p.small.muted.center.qr-trsrc', { hidden: true });
  const showTr = async id => {
    const tr = trs.find(x => x.id === id) || null;
    let list = null;
    if (tr) { try { list = await loadTr(tr.id, n); } catch { if (ctx.alive()) toast(t('qr.trError')); } }
    if (!ctx.alive() || sel?.value !== id) return;
    cur.tr = list ? tr : null; cur.list = list;
    [...text.children].forEach((el, i) => {
      const box = el.querySelector('.qr-trbox'), x = list?.[i];
      box.replaceChildren(...(x === undefined ? [] : [
        h('p.qr-tr', { lang: tr.lang, dir: tr.dir }, trText(x)),
        Array.isArray(x) ? h('p.qr-fn', { lang: tr.lang, dir: tr.dir }, x[1]) : null,
      ].filter(Boolean)));
    });
    trCredit.hidden = !cur.tr;
    trCredit.replaceChildren(...(cur.tr ? [t('qr.trBy'), ' ', h('a', { href: tr.url, target: '_blank', rel: 'noopener' }, tr.title), ` · ${t('qr.trVer', { v: tr.version })} · `,
      h('a', { href: `/data/quran/tr/${tr.id}/INFO.txt`, target: '_blank' }, 'QuranEnc.com'), ` · ${t('qr.trNote')}`] : []));
  };
  // the translation picker: filled in when the list arrives (see attachTr at the end)
  let sel = null, trReady = null;
  const trSlot = h('span.qr-trslot');
  const attachTr = list => {
    trs = list;
    sel = h('select.qr-trsel', { 'aria-label': t('qr.tr'), onchange: () => { store.set(TR, sel.value); showTr(sel.value); } },
      h('option', { value: 'none' }, t('qr.trNone')), ...trs.map(x => h('option', { value: x.id, lang: x.lang }, TR_LANG[x.lang] || x.lang)));
    sel.value = trChoice(trs);
    if (trs.length) trSlot.append(h('label.row.qr-trpick', h('span.small.muted', t('qr.tr')), sel));
    trReady = sel.value !== 'none' ? showTr(sel.value) : null;
    return trReady;
  };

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
  const listen = h('button.btn.gold.sm.qn-listen', { type: 'button', onclick: () => { const a = now(); if (a && a.s === n) toggle(); else playFrom(index, n, 1); } }, icon('play'), t('qa.playS'));
  const nightBtn = h('button.btn.ghost.sm.qn-nightbtn', { type: 'button', 'aria-pressed': String(isNight()), onclick: () => { const on = !isNight(); setNight(on); nightBtn.setAttribute('aria-pressed', String(on)); nightBtn.querySelector('svg').replaceWith(icon(on ? 'moon' : 'sun')); } }, icon(isNight() ? 'moon' : 'sun'), t('qn.f.night'));
  const nav = h('nav.row.hd-nav',
    n > 1 ? h('a.btn.ghost.sm', { href: `/quran/${n - 1}` }, '‹ ', t('qr.prev')) : h('span'),
    h('a.btn.ghost.sm', { href: '/quran' }, icon('book'), t('qr.all')),
    n < 114 ? h('a.btn.ghost.sm', { href: `/quran/${n + 1}` }, t('qr.next'), ' ›') : h('span'));

  view.append(pageTitle(x.name),
    h('div.card.qr-head', ar(x.ar, 'p.qr-sname'), h('p.small.muted', `${x.en} · ${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })} · ${t('qr.juz', { n: juzOf(index, n, 1) })}`),
      n !== 1 && n !== 9 ? ar(x.bism || index.bismillah, 'p.qr-bism') : null,
      h('div.row.qn-headacts', listen, h('button.btn.ghost.sm', { type: 'button', onclick: () => sheet(tafsirSheet(index, loadSurah, n, 1)) }, icon('quran'), t('qt.title')), nightBtn)),
    h('div.row.qr-bar', go, trSlot, sizer), text, nav, trCredit, credit());

  // remember the verse at the top of the screen (on this device, and with the account when signed in)
  // (not while leaving the page, and not right after a jump, which saves its own verse)
  let saveT = 0, quietUntil = 0, moved = false, movedAt = -1e9;
  const onScroll = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (performance.now() < quietUntil || document.visibilityState !== 'visible' || !text.isConnected) return;
      for (const el of text.children) { if (el.getBoundingClientRect().bottom > 90) { setLast({ s: n, v: +el.dataset.v }); break; } }
    }, 400);
  };
  const onHide = () => clearTimeout(saveT);
  // the reader moved on by themselves (touch, wheel, keys) - not a scroll caused by the page growing
  const onMove = () => { moved = true; movedAt = performance.now(); }, MOVES = ['wheel', 'touchmove', 'keydown'];
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('pagehide', onHide);
  MOVES.forEach(ev => addEventListener(ev, onMove, { passive: true }));
  ctx.cleanup(() => { removeEventListener('scroll', onScroll); removeEventListener('pagehide', onHide); MOVES.forEach(ev => removeEventListener(ev, onMove)); clearTimeout(saveT); });

  // the verse being recited is marked, and followed down the page unless the reader has just scrolled themselves
  let sung = null, sungV = -1;
  const onSound = a => {
    const mine = a && a.s === n ? a : null, el = !mine ? null : mine.v ? document.getElementById(`v-${mine.v}`) : view.querySelector('.qr-bism');
    listen.replaceChildren(icon(mine?.playing ? 'pause' : 'play'), t(mine?.playing ? 'qa.pause' : 'qa.playS'));
    if (sung !== el) { sung?.classList.remove('sung'); sung?.querySelector('.qr-play')?.replaceChildren(icon('play')); }
    sung = el; if (!el) { sungV = -1; return; }
    el.classList.add('sung'); el.querySelector('.qr-play')?.replaceChildren(icon(mine.playing ? 'pause' : 'play'));
    if (mine.playing && mine.v !== sungV) {
      sungV = mine.v; const r = el.getBoundingClientRect();
      if (performance.now() - movedAt > 5000 && (r.top < 80 || r.bottom > innerHeight - 150)) el.scrollIntoView({ block: r.height > innerHeight - 260 ? 'start' : 'center', behavior: 'smooth' });
    }
  };
  ctx.cleanup(onAudio(onSound)); onSound(now());

  function jump(v) {
    const el = document.getElementById(`v-${v}`); if (!el) return;
    text.querySelectorAll('.qr-aya.hl').forEach(e => e.classList.remove('hl'));
    el.classList.add('hl'); clearTimeout(saveT); quietUntil = performance.now() + 1000; el.scrollIntoView({ block: 'start' });
    setLast({ s: n, v });
  }
  const want = +(location.hash.match(/^#v-(\d+)$/)?.[1] ?? NaN);
  const wantJump = want >= 1 && want <= x.ayas;
  if (wantJump) requestAnimationFrame(() => jump(want)); else setLast({ s: n, v: 1 });
  // the translation loads in the background: the verse link and reading position do not wait for it
  trsP.then(list => {
    if (!ctx.alive()) return;
    const ready = attachTr(list);
    // the translation pushes the verses down when it arrives: go back to the verse, unless the reader has moved on
    if (wantJump) ready?.then(() => { if (ctx.alive() && !moved) requestAnimationFrame(() => jump(want)); });
  });
}
