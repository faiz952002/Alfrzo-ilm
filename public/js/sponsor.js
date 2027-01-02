// The app's own ads: a small marked card at the end of an article and on the gallery's first page. There is no ad
// network, so nothing unlawful can slip in: every ad is a line of this list, added only after the owner said yes to it
// (rules and steps: docs/ADS.md, checked by tests/sponsor.test.mjs). Never on Home, the Quran, hadith, duas or prayer.
import { h, icon } from './ui.js';
import { t } from './i18n.js';
import './i18n.ads.js';

// kind: one of KINDS · text: a key of the texts · until: last day it is shown (or null) · apk: leads to a file from outside
// the Play Store, which an app of the Play Store may not do, so there it is left out (put the store's address in `store`)
export const KINDS = ['app', 'book', 'school', 'clothes', 'food', 'perfume', 'travel', 'shop', 'charity'];
export const SPONSORS = [
  { id: '17pi', kind: 'app', name: '17π', text: 'ad.17pi', img: '/img/ads/17pi.webp', href: 'https://github.com/faiz952002/17pi/releases/latest', apk: true, store: null, until: null },
];

// opened from the Play Store app: its first address says so, and it stays so in that window
const fromPlay = () => { try { if (new URLSearchParams(location.search).get('source') === 'play' || document.referrer.startsWith('android-app://com.alfrzoilm.app')) sessionStorage.setItem('askdeen.play', '1'); return sessionStorage.getItem('askdeen.play') === '1'; } catch { return false; } };
const IN_PLAY = fromPlay();

/** Today's ad as a card, or null when there is none to show here. */
export function sponsorCard() {
  const day = new Date().toLocaleDateString('en-CA'), list = SPONSORS.filter(x => (!x.until || x.until >= day) && !(IN_PLAY && x.apk && !x.store));
  if (!list.length) return null;
  const x = list[Math.floor(Date.now() / 864e5) % list.length];
  return h('a.adcard', { href: IN_PLAY && x.store ? x.store : x.href, target: '_blank', rel: 'sponsored noopener', 'data-ad': x.id },
    h('img', { src: x.img, alt: '', width: 192, height: 192, loading: 'lazy', decoding: 'async' }),
    h('span', h('small', t('ad.label')), h('b', { dir: 'auto' }, x.name), h('span', t(x.text))), icon('chev'));
}
