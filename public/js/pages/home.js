// Home (the owner's design v5, design/home-mockup-v5.png): the Quran and Hadith cards, the latest articles, the daily
// tools as picture cards, "For today" and the verse of the day. Every card opens an existing page; the articles and the
// verse come from the same data as the Learn page (article_feed, public/data/quran). The six tool pictures and the one of
// "For today" are cut out of that design (public/img/home8/).
import { S, catHref } from '../store.js';
import { t, addStrings } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.articles.js';
import { h, icon } from '../ui.js';
import { COLLECTIONS } from '../hadith.js';
import { articlesSection } from '../articles.js';
import { today, settings, fmtTime } from '../dailydata.js';
import { toHijri, hijriSupported } from '../hijri.js';
import { nextPrayer } from '../prayer.js';
import { surahName } from '../surahnames.js';
import { loadIndex as loadQuranIndex, loadSurah, ayahOfDay, trOfAyah } from './quran.js';

// Popular categories (the owner's picture, js/look.js categoryTiles): kept for the pages that show them
export const HOME_TILES = [
  ['quran', 'quran', '/qa?cat=quran-hadith'], ['hadith', 'hadith', '/qa?cat=quran-hadith'], ['fiqh', 'fiqh', '/qa?cat=halal-haram'],
  ['health', 'health-wellness', '/search?q=health'], ['career', 'career-guidance', '/search?q=career'], ['finance', 'personal-finance', '/search?q=money'],
  ['education', 'higher-education', '/search?q=education'], ['family', 'family', '/qa?cat=family'], ['ask', null, '/ask'], ['call', null, '/ulama'],
];
export const tileHref = (slug, fallback) => { const c = slug && S.cats.find(x => x.slug === slug); return c ? catHref(c) : fallback; };

addStrings({ 'ln.todaySub': 'आज की आयत, हदीस, दुआ और अल्लाह का नाम' }, { 'ln.todaySub': 'Verse, hadith, dua and name of the day' });

// the two big picture cards: photo, title, one line, round arrow
const big = (href, pic, tone, title, sub) => h(`a.h8-big.h8-${tone}`, { href },
  h('img', { src: `/img/home8/${pic}.webp`, alt: '', width: 376, height: 260, decoding: 'async' }),
  h('span.h8-bt', h('b', title), h('small', sub)), h('span.h8-go', icon('chev')));

// the daily tools: link, picture, title key, colour
export const TOOLS = [
  ['/prayer', 'prayer', 'pt.title', 'green'], ['/calendar', 'hijri', 'hc.title', 'blue'], ['/tasbeeh', 'tasbeeh', 'tb.title', 'orange'],
  ['/qibla', 'qibla', 'qb.title', 'teal'], ['/zakat', 'zakat', 'zk.title', 'violet'], ['/wallpapers', 'wallpapers', 'wp.title', 'pink'],
];
// under Prayer times the next prayer (once a place is chosen) and under Hijri calendar today's date, both calculated on the device
function liveLine(href) {
  const ds = settings(), d0 = today();
  try {
    if (href === '/prayer' && ds.place) { const np = nextPrayer(new Date(), ds.place, { method: ds.method, asr: ds.asr }); return np ? `${t('pt.next')}: ${t(np.name === 'asr' ? 'pt.asrN' : 'pt.' + np.name)} ${fmtTime(np.at, ds.place.tz)}` : null; }
    if (href === '/calendar' && hijriSupported()) { const hj = toHijri(d0.y, d0.m, d0.d, ds.hijriAdj); return `${hj.d} ${t('hm.' + hj.m)}`; }
  } catch { return null; }
  return null;
}
const tool = ([href, pic, key, tone]) => { const line = liveLine(href); return h(`a.h8-tool.h8-${tone}`, { href },
  h('img', { src: `/img/home8/${pic}.webp`, alt: '', width: 141, height: 108, loading: 'lazy', decoding: 'async' }),
  h('span.h8-tn', h('b', t(key)), line ? h('small', line) : null), h('span.h8-go', icon('chev'))); };

export default async function home(view, ctx) {
  ctx.setTitle(null, t('meta.home'));
  const verse = h('a.h8-verse', { href: '/quran' }, h('span.h8-vh', icon('quran'), t('qr.day')), h('div.skeleton'));
  view.append(h('h1.sr-only', 'Alfrzo Ilm'),
    h('div.h8',
      h('nav.h8-bigs', { 'aria-label': t('ln.read') }, big('/quran', 'quran', 'green', t('qr.title'), t('ln.quranSub')),
        big('/hadith', 'hadith', 'navy', t('hd.title'), t('ln.hadithSub', { n: COLLECTIONS.length }))),
      articlesSection(ctx, null, { limit: 3, emptyArt: true }),
      h('h2.ln-h.h8-h', icon('clock'), t('ln.daily')),
      h('nav.h8-tools', { 'aria-label': t('ln.daily') }, TOOLS.map(tool)),
      h('a.h8-today', { href: '/learn' }, h('span.h8-tt', h('b', icon('star'), t('ln.today')), h('small', t('ln.todaySub'))),
        h('img', { src: '/img/home8/today.webp', alt: '', width: 270, height: 100, loading: 'lazy', decoding: 'async' })),
      verse));

  // the verse of the day: the same one as on the Learn page, with the reader's chosen translation
  const { y, m, d } = today();
  try {
    const index = await loadQuranIndex(), r = ayahOfDay(index, { y, m, d }), [a, tx] = await Promise.all([loadSurah(r.s), trOfAyah(r.s, r.v)]);
    if (!ctx.alive()) return;
    verse.href = `/quran/${r.s}#v-${r.v}`;
    verse.replaceChildren(h('span.h8-vh', icon('quran'), t('qr.day')), h('p.h8-ar', { lang: 'ar', dir: 'rtl' }, a[r.v - 1]),
      ...tx.map(e => (e.classList.add('h8-tr'), e)), h('small.h8-ref', `${surahName(index.surahs[r.s - 1])} ${r.s}:${r.v}`), h('span.h8-go', icon('chev')));
  } catch { if (ctx.alive()) verse.replaceChildren(h('span.h8-vh', icon('quran'), t('qr.day')), h('b', t('qr.title'))); }
}
