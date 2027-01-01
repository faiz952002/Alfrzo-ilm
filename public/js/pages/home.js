// Home (the owner's design v6, design/home-mockup-v6.png): the banner, Popular Topics, Learning Categories and the Daily
// Islamic Reminder are that picture, one for one: its photos (tools/extract_home_v6.py, public/img/home9/), its colours, and
// its sizes (css/app.css ".h9": every length is a part of the picture's width). It looks the same with Night Mode on and
// off. Below the picture: the language, the daily tools, the latest articles and the verse of the day, as before.
// Every card opens an existing page; the articles and the verse come from the same data as the Learn page.
import { S, catHref } from '../store.js';
import { t, addStrings, langChosen } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.articles.js';
import { h, icon, bullets } from '../ui.js';
import { articlesSection } from '../articles.js';
import { homeLibrary } from '../catlibrary.js';
import { today, settings, fmtTime } from '../dailydata.js';
import { toHijri, hijriSupported } from '../hijri.js';
import { nextPrayer } from '../prayer.js';
import { surahName } from '../surahnames.js';
import { langRow } from '../langsheet.js';
import { loadIndex as loadQuranIndex, loadSurah, ayahOfDay, trOfAyah } from './quran.js';

// Popular categories (the owner's picture, js/look.js categoryTiles): kept for the pages that show them
export const HOME_TILES = [
  ['quran', 'quran', '/qa?cat=quran-hadith'], ['hadith', 'hadith', '/qa?cat=quran-hadith'], ['fiqh', 'fiqh', '/qa?cat=halal-haram'],
  ['health', 'health-wellness', '/search?q=health'], ['career', 'career-guidance', '/search?q=career'], ['finance', 'personal-finance', '/search?q=money'],
  ['education', 'higher-education', '/search?q=education'], ['family', 'family', '/qa?cat=family'], ['ask', null, '/ask'], ['call', null, '/ulama'],
];
export const tileHref = (slug, fallback) => { const c = slug && S.cats.find(x => x.slug === slug); return c ? catHref(c) : fallback; };

addStrings({
  'h9.q1': 'इस्लाम सीखें', 'h9.q2': 'जवाब पाएँ', 'h9.k': 'क़ुरआन • हदीस • मसाइल • रहनुमाई', 'h9.ask': 'सवाल पूछें', 'h9.pop': 'लोकप्रिय विषय', 'h9.all': 'सब देखें',
  'h9.family': 'परिवार की रहनुमाई', 'h9.health': 'सेहत की रहनुमाई', 'h9.money': 'माली मामले', 'h9.cats': 'सीखने की श्रेणियाँ', 'h9.rem': 'रोज़ की इस्लामी नसीहत', 'h9.remT': '“इल्म हासिल करो, यह दिल की रोशनी है।”',
}, {
  'h9.q1': 'Learn Islam', 'h9.q2': 'Find Answers', 'h9.k': 'Quran • Hadith • Masail • Life Guidance', 'h9.ask': 'Ask a Question', 'h9.pop': 'Popular Topics', 'h9.all': 'See All',
  'h9.family': 'Family Guidance', 'h9.health': 'Health Guidance', 'h9.money': 'Financial', 'h9.cats': 'Learning Categories', 'h9.rem': 'Daily Islamic Reminder', 'h9.remT': '“Seek knowledge, for it is the light of the heart.”',
}, {
  'h9.q1': 'اسلام سیکھیں', 'h9.q2': 'جواب پائیں', 'h9.k': 'قرآن • حدیث • مسائل • رہنمائی', 'h9.ask': 'سوال پوچھیں', 'h9.pop': 'مقبول موضوعات', 'h9.all': 'سب دیکھیں',
  'h9.family': 'خاندانی رہنمائی', 'h9.health': 'صحت کی رہنمائی', 'h9.money': 'مالی معاملات', 'h9.cats': 'سیکھنے کے زمرے', 'h9.rem': 'روزانہ اسلامی یاددہانی', 'h9.remT': '”علم حاصل کرو، یہ دل کی روشنی ہے۔“',
}, {
  'h9.q1': 'تعلّم الإسلام', 'h9.q2': 'جِد الإجابات', 'h9.k': 'القرآن • الحديث • المسائل • الإرشاد', 'h9.ask': 'اطرح سؤالاً', 'h9.pop': 'مواضيع شائعة', 'h9.all': 'عرض الكل',
  'h9.family': 'إرشاد الأسرة', 'h9.health': 'إرشاد الصحة', 'h9.money': 'المال', 'h9.cats': 'فئات التعلّم', 'h9.rem': 'تذكير إسلامي يومي', 'h9.remT': '«اطلب العلم، فإنه نور القلب.»',
});

// a card of the picture: photo with its round sign, a coloured label, the round arrow. Two sizes of each photo.
// The Holy Quran and Hadith have the owner's own photos, "Ask a scholar" the scholar of the Learn page. No sign on the
// Quran's: it would lie over a name on the wall.
const PIC = { quran: 'holy-quran', hadith: 'hadith-books', scholar: 'scholar-alim' };
const card = ([key, href, title, w, x = 19, dy = 0, pic = PIC[key] || key]) => h('a.h9-c.h9-' + key, { href, style: `--x:${x};--dy:${dy}` },
  h('img', { src: `/img/home9/${pic}.webp`, srcset: `/img/home9/${pic}.webp ${Math.round(w * 1.4)}w, /img/home9/${pic}-l.webp ${w * 2}w`, sizes: `(min-width:900px) ${w}px, ${Math.ceil(w / 9.41)}vw`, alt: '', width: w, height: 170, decoding: 'async' }),
  h('span.h9-lb', h('b', title), h('i.h9-go', icon('arrowR'))));
const head = (sign, title, href) => h('div.h9-h', sign, h('h2', title), h('a', { href, 'aria-label': `${t('h9.all')}: ${title}` }, t('h9.all'), icon('arrowR')));
const head8 = (ic, title, href) => h('div.h8-hd', h('h2.ln-h.h8-h', icon(ic), title), h('a.h8-all', { href, 'aria-label': `${t('h9.all')}: ${title}` }, t('h9.all'), icon('chev')));
const topics = () => [['family', tileHref('family', '/qa?cat=family'), t('h9.family'), 293, 27], ['health', tileHref('health-wellness', '/search?q=health'), t('h9.health'), 281, 24], ['money', tileHref('personal-finance', '/search?q=money'), t('h9.money'), 292, 27]];
const learning = () => [['dua', '/dua', t('du.title'), 218, 23], ['qa', '/qa', t('ln.qa'), 207, 17], ['rulings', '/rulings', t('rl.title'), 217, 20], ['names', '/asma-ul-husna', t('an.title'), 208, 17],
  ['cats', '/categories', t('home.cats'), 218, 22, -8], ['scholar', '/ulama', t('ln.ask'), 207, 17, -8], ['quran', '/quran', t('qr.title'), 217, 19, -3], ['hadith', '/hadith', t('hd.title'), 208, 17, -8]];

// the daily tools (the owner's picture): link, photo with its size, title key, colour
export const TOOLS = [
  ['/prayer', 'prayer', 'pt.title', 'green', 473, 370], ['/calendar', 'hijri', 'hc.title', 'blue', 375, 375], ['/tasbeeh', 'tasbeeh', 'tb.title', 'orange', 467, 364],
  ['/qibla', 'qibla', 'qb.title', 'teal', 432, 362], ['/zakat', 'zakat', 'zk.title', 'violet', 475, 364], ['/wallpapers', 'wallpapers', 'wp.title', 'pink', 421, 359],
];
// under Prayer times the next prayer (once a place is chosen) and under Hijri calendar today's date, both calculated on the device
function liveLine(href) {
  const ds = settings(), d0 = today();
  try {
    if (href === '/prayer' && ds.place) { const np = nextPrayer(new Date(), ds.place, { method: ds.method, asr: ds.asr }); return np ? `${t('pt.next')}: ${t(np.name === 'asr' ? 'pt.asrN' : 'pt.' + np.name)} ${fmtTime(np.at, ds.place.tz).replace(/\s/g, '\u00a0')}` : null; }
    if (href === '/calendar' && hijriSupported()) { const hj = toHijri(d0.y, d0.m, d0.d, ds.hijriAdj); return `${hj.d} ${t('hm.' + hj.m)}`; }
  } catch { return null; }
  return null;
}
const tool = ([href, pic, key, tone, width, height]) => { const line = liveLine(href); return h(`a.h8-tool.h8-${tone}`, { href },
  h('img', { src: `/img/home10/${pic}.webp`, alt: '', width, height, loading: 'lazy', decoding: 'async' }),
  h('span.h8-tn', h('b', t(key)), line ? h('small', line) : null), h('span.h8-go', icon('chev'))); };

export default async function home(view, ctx) {
  ctx.setTitle(null, t('meta.home'));
  const verse = h('a.h8-verse', { href: '/quran' }, h('span.h8-vh', icon('quran'), t('qr.day')), h('div.skeleton'));
  view.append(
    h('div.h9',
      h('section.h9-hero', h('img', { src: '/img/home9/hero.webp', srcset: '/img/home9/hero.webp 1200w, /img/home9/hero-l.webp 2000w', sizes: '(min-width:900px) 1000px, 96vw', alt: '', width: 902, height: 353, decoding: 'async', fetchpriority: 'high' }),
        h('div.h9-ht', h('h1', h('span', t('h9.q1')), ' ', h('em', t('h9.q2'))), h('p', bullets(t('h9.k'))), h('a.h9-ask', { href: '/ask' }, t('h9.ask'), icon('arrowR')))),
      head(h('i.h9-bar'), t('h9.pop'), '/categories'),
      h('nav.h9-r3', { 'aria-label': t('h9.pop') }, topics().map(card)),
      head(h('img.h9-book', { src: '/img/home9/book.webp', alt: '', width: 50, height: 44, decoding: 'async' }), t('h9.cats'), '/learn'),
      h('nav.h9-r4', { 'aria-label': t('h9.cats') }, learning().map(card)),
      h('a.h9-rem', { href: '/learn' }, h('img.h9-bulb', { src: '/img/home9/bulb.webp', alt: '', width: 55, height: 62, decoding: 'async' }), h('span', h('b', t('h9.rem')), h('small', t('h9.remT'))), h('i.h9-go', icon('chev')))),
    // below the picture; the language is asked for only until one is chosen, then it is in the header
    h('div.h8.h9-more',
      langChosen() ? null : h('section.h9-lang', { 'aria-label': t('lang.pick') }, h('b', icon('globe'), t('lang.pick')), langRow(c => S.setAppLang(c))),
      head8('clock', t('ln.daily'), '/daily'),
      h('nav.h8-tools', { 'aria-label': t('ln.daily') }, TOOLS.map(tool)),
      homeLibrary(ctx, head8('book', t('art.latest'), '/learn#library')),
      articlesSection(ctx, null, { limit: 3, title: 'art.scholars' }),   // written in the app by scholars: only when there are some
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
