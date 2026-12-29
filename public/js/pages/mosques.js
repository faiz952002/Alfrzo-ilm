// /mosques: a mosque near me. The app has no list of mosques of its own and makes none up: the search opens in the map of
// the phone, which knows where the person is. The app itself sends nothing.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.worship.js';
import '../i18n.tools2.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { settings, today, fmtTime } from '../dailydata.js';
import { nextPrayer } from '../prayer.js';

const link = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
export default function mosquesPage(view, ctx) {
  ctx.setTitle(t('mo.title'), t('mo.intro'));
  const s = settings(), pl = s.place, next = pl ? nextPrayer(new Date(), pl, { method: s.method, asr: s.asr }) : null, android = /Android/i.test(navigator.userAgent);
  const open = (href, ic, title, sub, cls = '') => h('a.card.mo-open' + cls, { href, target: '_blank', rel: 'noopener noreferrer' }, h('i.mo-ic', { 'aria-hidden': 'true' }, icon(ic)), h('span.grow', h('b', title), h('small', sub)), icon('chev'));
  const duas = h('div.mo-duas', h('div.skeleton'));
  fetch('/data/dua/dua.json.gz').then(r => (r.ok ? r.json() : null)).then(d => {
    const list = d?.categories?.find(c => c.slug === 'daily-dua')?.items || [];
    duas.replaceChildren(...[['mo.in', /entering the mosque/i], ['mo.out', /leaving the mosque/i]].flatMap(([k, re]) => { const i = list.findIndex(x => re.test(x.title)), x = list[i]; return x ? [h('div.rz-dua', h('b', t(k)), h('p.rz-ar', { lang: 'ar', dir: 'rtl' }, x.arabic), getLang() === 'ar' ? null : h('p.small', { lang: 'en', dir: 'ltr' }, x.meaning), h('a.small', { href: `/dua/daily-dua#d-${i + 1}` }, t('rz.dua.open')))] : []; }));
  }).catch(() => duas.remove());
  view.append(pageTitle(t('mo.title')), h('p.muted', t('mo.intro')),
    h('div.dy-grid', h('div', open(link('mosque'), 'pin', t('mo.near'), t('mo.near.d'), '.main'), pl ? open(link(`mosque near ${pl.name}`), 'search', t('mo.city', { c: pl.name }), t('mo.city.d')) : null,
      android ? open('geo:0,0?q=mosque', 'globe', t('mo.other'), t('mo.other.d')) : null, h('p.small.muted', t('mo.privacy')),
      next ? h('section.card.mo-next', icon('clock'), h('span.grow', h('small.muted', t('mo.next')), h('b', `${t(next.name === 'asr' ? 'pt.asrN' : 'pt.' + next.name)} · ${fmtTime(next.at, pl.tz)}`)), h('a.btn.ghost.sm', { href: '/prayer' }, t('pt.title'))) : null,
      h('nav.dy-links', h('a.btn.ghost.sm', { href: '/qibla' }, icon('pin'), t('qb.title')), h('a.btn.ghost.sm', { href: '/namaz' }, icon('check'), t('nz.title')))),
    h('section.card', h('h2.dy-h', icon('lotus'), t('mo.duas')), duas, h('p.nz-quote', t('mo.h1'), ' ', h('a', { href: '/hadith/bukhari#h-645' }, t('mo.h1.r'))), h('p.nz-quote', t('mo.h2'), ' ', h('a', { href: '/hadith/bukhari#h-444' }, t('mo.h2.r'))))));
}
