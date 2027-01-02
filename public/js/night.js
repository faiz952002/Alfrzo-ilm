// The look of the whole site is the owner's design (mosque pictures, gold, neon lines; css/app.css "qn-" and "the owner's
// design on every page"). "Night Mode" - on /quran, in the side menu and in Settings - only changes its colours: dark or light blue ground.
// Also here: the menu of the design (Home, Quran, Hadith, Dua, More), in the header on wide screens and above the picture
// of /, /quran on phones, and the picture at the end of a page.
import { t, getLang } from './i18n.js';
import './i18n.daily.js';
import './i18n.quran.js';
import { h, icon, toast } from './ui.js';

const NIGHT = 'alfrzo.quran.night';
export const isNight = () => { try { return localStorage.getItem(NIGHT) !== 'false'; } catch { return true; } };
// Home is the owner's picture (design v6) in both: its colours never change, only those of the other pages
export function applyNight(on = isNight()) { const c = document.body.classList; if (c.contains('is-home')) on = false; c.add('qn-on'); c.toggle('qn-night', on); c.toggle('qn-day', !on); }
// a picture of the header or the bottom bar: /img/home9/<file> on Home, /img/look/<file> on the other pages; the right one from the start
export const lookImg = (tag, file, o) => { const src = `/img/look/${file}`, home = `/img/home9/${file}`; return h(tag, { src: location.pathname === '/' ? home : src, 'data-src': src, 'data-home': home, alt: '', ...o }); };
// both looks are fetched once the page is there and nothing else is waiting, and held: the change between Home and another page is at once
let held = null;
function holdLooks() {
  if (held) return; held = [];
  const go = () => (window.requestIdleCallback || setTimeout)(() => { held = [...document.querySelectorAll('img[data-home]')].flatMap(i => [i.dataset.home, i.dataset.src]).map(u => { const p = new Image(); p.src = u; return p; }); });
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}
// on Home the logo, the Premium button and the five signs of the bottom bar are those of the picture (data-home), and the
// phone's own bar at the top takes the colour of the page
export function homeLook(on) {
  document.body.classList.toggle('is-home', on); applyNight();
  document.querySelectorAll('img[data-home]').forEach(i => {
    const u = on ? i.dataset.home : i.dataset.src; if (i.getAttribute('src') === u) return;
    // a new element: a browser goes on showing the old picture of an <img> until the new one is there
    const n = document.createElement('img'); for (const a of i.attributes) if (a.name !== 'src') n.setAttribute(a.name, a.value);
    n.src = u; i.replaceWith(n);
  });
  holdLooks();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', on ? '#dbe7fd' : '#0a1836');
}
export function setNight(on) {
  try { localStorage.setItem(NIGHT, String(on)); } catch { /* private mode: until the page is closed */ }
  applyNight(on); toast(t(on ? 'qn.nightOn' : 'qn.nightOff'));
}

const MORE = [['/learn', 'grid', 'ln.title'], ['/rulings', 'scales', 'rl.title'], ['/asma-ul-husna', 'star', 'an.title'], ['/tasbeeh', 'lotus', 'tb.title'], ['/prayer', 'clock', 'pt.title'], ['/calendar', 'calendar', 'hc.title'], ['/qibla', 'compass', 'qb.title'], ['/scholars', 'scholars', 'nav.scholars']];
// the entry of the menu a page belongs to
const entry = p => (p === '/' ? '/' : /^\/(quran|hadith|dua)(\/|$)/.exec(p)?.[0].replace(/\/$/, '') || MORE.find(([href]) => p === href || p.startsWith(href + '/'))?.[0]);
export function paintPills(path = location.pathname) {
  const on = entry(path);
  document.querySelectorAll('.qn-nav a').forEach(a => (a.getAttribute('href') === on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}
export function pills(cls) {
  const on = entry(location.pathname);
  const link = (href, ic, label) => h('a', { href, 'aria-current': href === on ? 'page' : null }, icon(ic), h('span', label));
  const more = h('details.qn-more', h('summary', icon('grid'), h('span', t('qn.more')), icon('chev', 'qn-chev')),
    h('div.qn-menu', ...MORE.map(([href, ic, key]) => link(href, ic, t(key)))));
  return h('nav.qn-nav' + cls, { 'aria-label': t('qn.nav') }, link('/', 'home', t('nav.home')), link('/quran', 'quran', t('qr.menu')), link('/hadith', 'book', t('qn.hadith')), link('/dua', 'lotus', t('qn.dua')), more);
}
// the "More" menu closes on a tap elsewhere, on a choice and on Escape
const shut = e => {
  if (e.type === 'keydown' && e.key !== 'Escape') return;
  for (const d of document.querySelectorAll('.qn-more[open]')) if (e.type === 'keydown' || !d.contains(e.target) || e.target.closest('a')) d.open = false;
};
document.addEventListener('click', shut); document.addEventListener('keydown', shut);

// The picture at the end of the pages is the owner's. Its words are English; in the other languages it is the same picture
// with an empty frame, and the line stands in the frame in the language of the app, the word "Quran" in gold
export function band(tag = 'footer') {
  const l = getLang(), en = l === 'en', f = `/img/quran/light${en ? '-en' : ''}`, words = t('qn.foot').split(' '), q = l === 'ar' ? 1 : 0;
  return h(tag + '.qn-foot', h('picture', h('source', { media: '(min-width:700px)', srcset: f + '.webp' }), h('img', { src: f + '-s.webp', alt: en ? t('qn.foot') : '', width: 2004, height: 785, loading: 'lazy', decoding: 'async' })),
    en ? null : h('p', h('span', ...words.flatMap((w, i) => [i ? ' ' : '', i === q ? h('b', w) : w]))));
}
