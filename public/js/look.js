// The picture cards and the banner of the owner's design ("Seek Knowledge"): the Learn page and the home page show the same cards.
import { t, addStrings } from './i18n.js';
import './i18n.daily.js';
import { h, icon } from './ui.js';

addStrings({ 'lk.seek': 'इल्म हासिल करें…', 'lk.life': 'बेहतर ज़िंदगी बनाएँ' }, { 'lk.seek': 'Seek Knowledge…', 'lk.life': 'Build a Better Life' },
  { 'lk.seek': 'علم حاصل کریں…', 'lk.life': 'بہتر زندگی بنائیں' }, { 'lk.seek': 'اطلب العلم…', 'lk.life': 'وابنِ حياة أفضل' });

export const lookBanner = () => h('div.lk-hero', h('p', h('b', t('lk.seek')), h('span', t('lk.life')), h('i')));

// the picture above (its lower edge is a wave, so the heights differ), then the title, one line and the round arrow
const HEIGHT = { dua: 383, qa: 396, rulings: 369, names: 413, cats: 371, ask: 401, quran: 371, hadith: 371 };
const card = (href, key, title, sub) => h('a.ln-big.lk-' + key, { href, 'data-k': key },
  h('img.ln-pic', { src: `/img/look/${key}.webp`, alt: '', width: 640, height: HEIGHT[key], loading: 'lazy', decoding: 'async' }),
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
