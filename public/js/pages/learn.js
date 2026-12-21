// /learn - one place to read and learn: today's hadith and dua, the hadith books, duas and adhkar, the newest
// articles, questions and answers, categories, and the daily tools. Everything shown comes from the existing pages'
// data (public/data/hadith, public/data/dua, article_feed); nothing new is written here.
import { t, addStrings } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.articles.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { today } from '../dailydata.js';
import { COLLECTIONS, loadIndex, loadBook, dailyIndex } from '../hadith.js';
import { loadDuas } from './dua.js';
import { loadNames, nameOfDay } from './names.js';
import { articlesSection } from '../articles.js';
import { loadIndex as loadQuranIndex, loadSurah, ayahOfDay, trOfAyah } from './quran.js';

addStrings({ 'ln.readSub': 'दीन का इल्म, दिल और रूह को रोशन करे' }, { 'ln.readSub': 'Gain knowledge, grow your mind and soul', 'ln.todaySub': 'Verse, hadith, dua and name of the day' });
// the big colour cards of "Read and learn" (design: the approved mockup, 5 Dec 2026 - pastel card, icon badge, arrow)
const mini = (href, ic, title, sub, data, tone) => big(href, ic, title, sub, data, tone);   // same card as the four big ones, colour per card
const big = (href, ic, title, sub, data, tone) => h('a.ln-big.' + tone, { href, ...(data ? { 'data-k': data } : {}) },
  h('span.ln-bic', icon(ic)), h('b', title), sub ? h('small', sub) : null, h('span.ln-go', icon('chev')));
// a row of "Daily tools": coloured circle, title, arrow
const row = (href, ic, title, tone) => h('a.ln-row.' + tone, { href }, h('span.ln-rc', icon(ic)), h('b', title), h('span.ln-go', icon('chev')));

export default async function learnPage(view, ctx) {
  ctx.setTitle(t('ln.title'), t('ln.intro'));
  const hadithBox = h('a.card.ln-today.ln-hadith', { href: '/hadith' }, h('div.skeleton'));
  const duaBox = h('a.card.ln-today.ln-dua', { href: '/dua' }, h('div.skeleton'));
  const nameBox = h('a.card.ln-today.ln-name', { href: '/asma-ul-husna' }, h('div.skeleton'));
  const ayaBox = h('a.card.ln-today.ln-aya', { href: '/quran' }, h('div.skeleton'));
  const hour = new Date().getHours(), now = hour >= 3 && hour < 12 ? 'morning-dhikr' : hour >= 15 && hour < 22 ? 'evening-dhikr' : null;

  view.append(pageTitle(t('ln.title')), h('p.muted', t('ln.intro')),
    h('h2.ln-h', icon('book'), t('ln.read')), h('p.ln-sub', t('ln.readSub')),
    h('div.ln-bigs',
      big('/quran', 'book', t('qr.title'), t('ln.quranSub'), 'quran', 'ln-mint'),
      big('/hadith', 'book', t('hd.title'), t('ln.hadithSub', { n: COLLECTIONS.length }), 'hadith', 'ln-peach'),
      big(now ? `/dua/${now}` : '/dua', 'lotus', t('du.title'), now ? t('du.c.' + now) : t('ln.duaSub'), 'dua', 'ln-lilac'),
      big('/qa', 'qa', t('ln.qa'), t('ln.qaSub'), 'qa', 'ln-sky')),
    h('div.ln-bigs',
      mini('/asma-ul-husna', 'star', t('an.title'), t('an.sub'), 'names', 'ln-cream'),
      mini('/categories', 'grid', t('home.cats'), t('ln.catsSub'), 'cats', 'ln-mint2'),
      mini('/ulama', 'scholar', t('ln.ask'), t('ln.askSub'), 'ask', 'ln-sky2')),
    articlesSection(ctx, null, { limit: 5, emptyArt: true }),
    h('h2.ln-h', icon('clock'), t('ln.daily')),
    h('div.ln-rows',
      row('/prayer', 'clock', t('pt.title'), 'ln-t-green'), row('/calendar', 'calendar', t('hc.title'), 'ln-t-violet'),
      row('/tasbeeh', 'lotus', t('tb.title'), 'ln-t-orange'), row('/qibla', 'compass', t('qb.title'), 'ln-t-teal'),
      row('/zakat', 'scales', t('zk.title'), 'ln-t-blue'), row('/wallpapers', 'image', t('wp.title'), 'ln-t-purple')),
    h('h2.ln-h', icon('star'), t('ln.today')), h('p.ln-sub', t('ln.todaySub')), h('div.ln-two', ayaBox, hadithBox, duaBox, nameBox));

  const { y, m, d } = today();
  // today's hadith: the same one as on /hadith (an-Nawawi's Forty in turn); only its reference and the start of the text
  (async () => {
    try {
      const idx = await loadIndex('nawawi'), rows = await loadBook('nawawi', idx.books[0].n);
      if (!ctx.alive()) return;
      const [n, text] = rows[dailyIndex(y, m, d, rows.length)];
      hadithBox.href = `/hadith/nawawi/${idx.books[0].n}#h-${n}`;
      hadithBox.replaceChildren(h('small.muted', t('hd.day')), h('p.hd-ar.ln-clip', { lang: 'ar', dir: 'rtl' }, text), h('small.ln-ref', `${t('hd.c.nawawi')} ${n}`));
    } catch { if (ctx.alive()) hadithBox.replaceChildren(h('small.muted', t('hd.day')), h('b', t('hd.title'))); }
  })();
  (async () => {
    try {
      const data = await loadDuas(); if (!ctx.alive()) return;
      const daily = data.categories.find(c => c.slug === 'daily-dua').items, i = Math.floor(Date.UTC(y, m - 1, d) / 864e5) % daily.length;
      duaBox.href = `/dua/daily-dua#d-${i + 1}`;
      duaBox.replaceChildren(h('small.muted', t('du.day')), h('b', daily[i].title), h('p.hd-ar.ln-clip', { lang: 'ar', dir: 'rtl' }, daily[i].arabic));
    } catch { if (ctx.alive()) duaBox.replaceChildren(h('small.muted', t('du.day')), h('b', t('du.title'))); }
  })();
  (async () => {
    try {
      const index = await loadQuranIndex(), r = ayahOfDay(index, { y, m, d }), [a, tx] = await Promise.all([loadSurah(r.s), trOfAyah(r.s, r.v)]); if (!ctx.alive()) return;
      ayaBox.href = `/quran/${r.s}#v-${r.v}`;
      ayaBox.replaceChildren(h('small.muted', t('qr.day')), h('p.hd-ar.ln-clip', { lang: 'ar', dir: 'rtl' }, a[r.v - 1]), ...tx.map(e => (e.classList.contains('qr-tr') && e.classList.add('ln-clip'), e)), h('small.ln-ref', `${index.surahs[r.s - 1].name} ${r.s}:${r.v}`));
    } catch { if (ctx.alive()) ayaBox.replaceChildren(h('small.muted', t('qr.day')), h('b', t('qr.title'))); }
  })();
  (async () => {
    try {
      const x = nameOfDay(await loadNames(), { y, m, d }); if (!ctx.alive()) return;
      nameBox.href = `/asma-ul-husna#n-${x.n}`;
      nameBox.replaceChildren(h('small.muted', t('an.day')), h('b.an-ar', { lang: 'ar', dir: 'rtl' }, x.arabic), h('b', `${x.n}. ${x.latin}`), h('small', { lang: 'en' }, x.meaning));
    } catch { if (ctx.alive()) nameBox.replaceChildren(h('small.muted', t('an.day')), h('b', t('an.title'))); }
  })();
}
