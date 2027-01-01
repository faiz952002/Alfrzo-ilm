// The picture cards and the banner of the owner's design ("Seek Knowledge"): the Learn page and the home page show the same cards.
import { t, addStrings } from './i18n.js';
import './i18n.daily.js';
import './i18n.ui3.js';
import './i18n.home5.js';
import { h, icon } from './ui.js';

addStrings({ 'lk.seek': 'इल्म हासिल करें…', 'lk.life': 'बेहतर ज़िंदगी बनाएँ' }, { 'lk.seek': 'Seek Knowledge…', 'lk.life': 'Build a Better Life' },
  { 'lk.seek': 'علم حاصل کریں…', 'lk.life': 'بہتر زندگی بنائیں' }, { 'lk.seek': 'اطلب العلم…', 'lk.life': 'وابنِ حياة أفضل' });

// the banner: the owner's photo in two sizes, the words on a soft shade
export const lookBanner = () => h('div.lk-hero',
  h('img', { src: '/img/look/seek.webp', srcset: '/img/look/seek.webp 1080w, /img/look/seek-l.webp 2000w', sizes: '(min-width:900px) 984px, 96vw', alt: '', width: 1080, height: 386, decoding: 'async', fetchpriority: 'high' }),
  h('p', h('b', t('lk.seek')), h('span', t('lk.life')), h('i')));

// the picture above (its lower edge is a wave with a line, so the heights differ), then the title, one line and the round
// arrow. The photos come in two sizes: a small one for phones and a big one for sharp and large screens
const HEIGHT = { dua: 337, qa: 334, rulings: 313, names: 313, cats: 285, ask: 283, quran: 371, hadith: 371 };
const card = (href, key, title, sub) => h('a.ln-big.lk-' + key, { href, 'data-k': key },
  h('img.ln-pic', { src: `/img/look/card-${key}.webp`, srcset: `/img/look/card-${key}.webp 640w, /img/look/card-${key}-l.webp 1200w`, sizes: '(min-width:700px) 32vw, 48vw', alt: '', width: 640, height: HEIGHT[key], loading: 'lazy', decoding: 'async' }),
  h('span.ln-txt', h('b', title), sub ? h('small', sub) : null), h('span.ln-go', icon('chev')));

// the six cards of the picture, in its order; `more` adds cards after them
export function lookCards(...more) {
  const hour = new Date().getHours(), now = hour >= 3 && hour < 12 ? 'morning-dhikr' : hour >= 15 && hour < 22 ? 'evening-dhikr' : null;
  return h('nav.ln-bigs', { 'aria-label': t('ln.read') },
    card(now ? `/dua/${now}` : '/dua', 'dua', t('du.title'), now ? t('du.c.' + now) : t('ln.duaSub')),
    card('/qa', 'qa', t('ln.qa'), t('ln.qaSub')),
    card('/rulings', 'rulings', t('rl.title'), t('rl.sub')),
    card('/asma-ul-husna', 'names', t('an.title'), t('an.sub')),
    card('/categories', 'cats', t('home.cats'), t('ln.catsSub')),
    card('/ulama', 'ask', t('ln.ask'), t('ln.askSub')), more.map(c => card(...c)));
}

// Popular Categories (the owner's picture): the heading with its line and rays, "View All", ten tiles with a picture, a name,
// one line and a round arrow, and the mosque below. tiles: [key, link]
addStrings({ 'pc.a': 'लोकप्रिय', 'pc.b': 'कैटेगरी' }, { 'pc.a': 'Popular', 'pc.b': 'Categories' }, {
  'pc.a': 'مقبول', 'pc.b': 'زمرے', 'home3.viewall': 'سب دیکھیں', 'c7.quran': 'قرآن', 'c7.quran.s': 'پڑھیں، سمجھیں', 'c7.hadith': 'حدیث', 'c7.hadith.s': 'سنت', 'c7.fiqh': 'فقہ', 'c7.fiqh.s': 'اسلامی قانون',
  'c7.health': 'صحت', 'c7.health.s': 'جسم اور ذہن', 'c7.career': 'کیریئر', 'c7.career.s': 'رہنمائی', 'c7.finance': 'ذاتی', 'c7.finance.s': 'مالیات', 'c7.education': 'تعلیم', 'c7.education.s': 'اعلیٰ تعلیم',
  'c7.family': 'خاندان', 'c7.family.s': 'رہنمائی', 'c7.ask': 'عالم سے', 'c7.ask.s': 'سوال پوچھیں', 'c7.call': 'ویڈیو کال', 'c7.call.s': 'علماء کے ساتھ'
}, {
  'pc.a': 'الفئات', 'pc.b': 'الشائعة', 'home3.viewall': 'عرض الكل', 'c7.quran': 'القرآن', 'c7.quran.s': 'اقرأ وتعلّم', 'c7.hadith': 'الحديث', 'c7.hadith.s': 'السنة', 'c7.fiqh': 'الفقه', 'c7.fiqh.s': 'أحكام الشريعة',
  'c7.health': 'الصحة', 'c7.health.s': 'الجسم والعقل', 'c7.career': 'المهنة', 'c7.career.s': 'إرشاد', 'c7.finance': 'المال', 'c7.finance.s': 'الشخصي', 'c7.education': 'التعليم', 'c7.education.s': 'الدراسات العليا',
  'c7.family': 'الأسرة', 'c7.family.s': 'إرشاد', 'c7.ask': 'اسأل', 'c7.ask.s': 'عالمًا', 'c7.call': 'مكالمة فيديو', 'c7.call.s': 'مع العلماء'
});
export function categoryTiles(tiles) {
  const title = `${t('pc.a')} ${t('pc.b')}`;
  return h('section.pc', h('div.pc-head', h('h2', { 'aria-label': title }, h('span', t('pc.a'), ' ', h('em', t('pc.b'))), h('i.pc-rays', h('i'), h('i'), h('i'))),
    h('a.pc-all', { href: '/categories' }, t('home3.viewall'), h('i', icon('arrowRs')))),
  h('nav.h4-cats.pc-grid', { 'aria-label': title }, tiles.map(([k, href]) => h('a.h6-cat.pc-' + k, { href, 'data-k': k },
    h('img', { src: `/img/look/cat-${k}.webp`, alt: '', width: 480, height: 672, loading: 'lazy', decoding: 'async' }),
    h('span', h('b', t('c7.' + k)), h('small', t(`c7.${k}.s`))), h('i.pc-go', icon('arrowRs'))))),
  h('div.pc-end', { 'aria-hidden': 'true' }, h('i')));
}
