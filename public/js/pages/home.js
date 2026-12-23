import { attachSuggest, remember } from '../gsearch.js';
import { S, catHref } from '../store.js';
import { t, getLang } from '../i18n.js';
import '../i18n.ui3.js';
import '../i18n.home5.js';
import { h, icon, toast } from '../ui.js';
import { scholarFigure } from '../home-art.js';
import { avatarUrl } from '../avatar.js';
import { reelSrc, watchMissing } from './reels.js';
import '../i18n.daily.js';
import { toHijri, hijriSupported } from '../hijri.js';
import { nextPrayer } from '../prayer.js';
import { settings, today, fmtTime } from '../dailydata.js';
import { pills } from '../night.js';

// Home (mockup v3, light blue: design/home-mockup-v3.png): banner, search (+ voice), popular categories, our scholars,
// reels. Pictures come from tools/extract_home_v3_images.py. Every tile links to an existing page.
// "Our Scholars" and "Reels" show the verified scholars and the published reels from the database - never the
// people or videos pictured in the mockup.
// Popular categories (pictures from the category screenshot / mockup v4) as small coloured tiles in the style of
// mockup v3. tile -> colour, picture, category slug (opens its dashboard when the category exists), fallback link.
// "Ask Scholar" leads to the ask page, "Video Call with Ulama" to the Ulama directory /ulama (calls are booked there).
export const HOME_TILES = [
  ['quran', 'green', '/img/cats/quran.webp?v=hd1', 'quran', '/qa?cat=quran-hadith'],
  ['hadith', 'teal', '/img/cats/hadith.webp?v=hd1', 'hadith', '/qa?cat=quran-hadith'],
  ['fiqh', 'purple', '/img/cats/fiqh.webp?v=hd1', 'fiqh', '/qa?cat=halal-haram'],
  ['health', 'red', '/img/home4/cat-health.webp?v=hd1', 'health-wellness', '/search?q=health'],
  ['career', 'orange', '/img/home4/cat-career.webp?v=hd1', 'career-guidance', '/search?q=career'],
  ['finance', 'green', '/img/home4/cat-finance.webp?v=hd1', 'personal-finance', '/search?q=money'],
  ['education', 'blue', '/img/home4/cat-education.webp?v=hd1', 'higher-education', '/search?q=education'],
  ['family', 'blue', '/img/home4/cat-family.webp?v=hd1', 'family', '/qa?cat=family'],
  ['ask', 'purple', null, null, '/ask'],
  ['call', 'red', null, null, '/ulama'],
];
export const tileHref = (slug, fallback) => { const c = slug && S.cats.find(x => x.slug === slug); return c ? catHref(c) : fallback; };

// voice search (Chrome / Edge / Safari: SpeechRecognition); without it the button explains that it is not available.
// One listening session at a time: tapping the mic again stops it. While listening the button pulses and the
// search box says so (no stacked messages); every failure says why (permission, nothing heard, offline).
function voiceSearch(input, form, btn, ctx) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  const ph = input.placeholder;
  // leaving the page stops listening, and words heard after that never open a search
  ctx.cleanup(() => { const r = rec; rec = null; if (r) { r.onresult = null; try { r.abort(); } catch { /* already stopped */ } } });
  const done = () => { rec = null; btn.classList.remove('listening'); btn.setAttribute('aria-pressed', 'false'); input.placeholder = ph; };
  return () => {
    if (!SR) { toast(t('home5.mic.na'), true); input.focus(); return; }
    if (rec) { try { rec.stop(); } catch { /* already stopped */ } return; }
    rec = new SR(); rec.lang = getLang() === 'hi' ? 'hi-IN' : 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = e => { if (!ctx.alive()) return; const said = e.results?.[0]?.[0]?.transcript?.trim(); if (said) { input.value = said; form.requestSubmit(); } };
    rec.onerror = e => {
      const k = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'home5.mic.denied'
        : e.error === 'no-speech' ? 'home5.mic.none' : e.error === 'network' ? 'home5.mic.net' : e.error === 'aborted' ? null : 'home5.mic.fail';
      if (k) toast(t(k), true);
    };
    rec.onend = done;
    try { rec.start(); btn.classList.add('listening'); btn.setAttribute('aria-pressed', 'true'); input.value = ''; input.placeholder = t('home5.mic.listen'); }
    catch { done(); toast(t('home5.mic.fail'), true); }
  };
}

const fmt = s => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
function carousel(cls, prevLabel, nextLabel) {
  const row = h(`div.h5-row.${cls}`);
  const scroll = dir => () => row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: 'smooth' });
  const wrap = h('div.h5-car', h('button.h5-arrow.prev', { type: 'button', 'aria-label': prevLabel, onclick: scroll(-1) }, icon('chev')), row,
    h('button.h5-arrow.next', { type: 'button', 'aria-label': nextLabel, onclick: scroll(1) }, icon('chev')));
  return { row, wrap };
}

export default async function home(view, ctx) {
  ctx.setTitle(null, t('meta.home'));

  // ---- banner of the night look (css: only one of the two banners is shown)
  const night = h('header.qn-hero.hm-hero', pills('.in-page'),
    h('div.qn-hero-txt', h('h1', h('span', t('home3.q1')), ' ', h('b', t('home3.q2'))), h('p.qn-tag', t('home3.tagline')), h('i.qn-orn', { 'aria-hidden': 'true' }), h('p.qn-rul', t('home4.k')),
      h('a.btn.gold.qn-explore', { href: '/explore' }, icon('quran'), t('home4.explore'), icon('chev'))));

  // ---- banner of the light look: the picture already shows "Learn Islam / Live Better" and the Explore button
  const hero = h('section.h4-hero', { style: `background-image:url("/img/home3/hero.webp")` },
    h('div.sr-only', h('h1', 'Alfrzo Ilm'), h('p', t('home3.q1') + ' – ' + t('home3.q2')), h('p', t('home4.k'))),
    h('a.h4-explore', { href: '/explore' }, h('span.sr-only', t('home4.explore'))));

  // ---- search with voice
  const input = h('input', { type: 'search', placeholder: t('home3.search'), 'aria-label': t('home3.search'), maxlength: 100, enterkeyhint: 'search' });
  const search = h('form.h4-search', { role: 'search', onsubmit: e => {
    e.preventDefault(); const q = input.value.trim(); S.go('/search' + (q ? '?q=' + encodeURIComponent(q) : ''));
  } }, h('button.go', { type: 'submit', 'aria-label': t('home3.searchgo') }, icon('search')), input);
  const mic = h('button.mic', { type: 'button', 'aria-label': t('home5.mic'), 'aria-pressed': 'false' }, icon('mic'));
  mic.onclick = voiceSearch(input, search, mic, ctx);
  search.append(mic);
  attachSuggest(input, { go: q => { remember(q); S.go('/search?q=' + encodeURIComponent(q)); } });

  // ---- daily strip: Hijri date, next prayer (when a place is chosen), tasbeeh. All calculated on the device.
  const ds = settings(), d0 = today();
  let np = null; try { np = ds.place && nextPrayer(new Date(), ds.place, { method: ds.method, asr: ds.asr }); } catch { np = null; }
  const hj = hijriSupported() ? toHijri(d0.y, d0.m, d0.d, ds.hijriAdj) : null;
  const daily = h('nav.h7-daily', { 'aria-label': t('dy.title') },
    hj ? h('a', { href: '/calendar' }, icon('calendar'), h('span', h('small', t('hc.title')), h('b', `${hj.d} ${t('hm.' + hj.m)}`))) : null,
    h('a', { href: '/prayer' }, icon('clock'), h('span', h('small', np ? t('pt.next') : t('pt.title')),
      h('b', np ? `${t(np.name === 'asr' ? 'pt.asrN' : 'pt.' + np.name)} ${fmtTime(np.at, ds.place.tz)}` : t('pt.pick')))),
    h('a', { href: '/tasbeeh' }, icon('lotus'), h('span', h('small', t('dy.title')), h('b', t('tb.title')))));

  const head = (title, href) => h('div.h4-head', h('h2', title), h('a', { href }, t('home3.viewall'), ' ', icon('arrowRs')));

  // ---- popular categories
  const tiles = HOME_TILES.map(([k, col, img, slug, fb]) => h(`a.h6-cat.${col}${img ? '' : '.sp'}`, { href: tileHref(slug, fb), 'data-k': k },
    img ? h('img', { src: img, alt: '', decoding: 'async', loading: 'lazy' })
      : h('i', { 'aria-hidden': 'true' }, k === 'ask' ? h('span.fig', scholarFigure()) : icon('video')),
    h('span', h('b', t('c7.' + k)), h('small', t('c7.' + k + '.s')))));
  const cats = h('section.h4-sec', head(t('home4.cats'), '/categories'), h('nav.h4-cats.h6-cats', { 'aria-label': t('home4.cats') }, tiles));

  // ---- our scholars (verified scholars from the database)
  const sch = carousel('h4-sch-row', t('home4.prev'), t('home4.next'));
  const scholars = h('section.h4-sec.h5-sch', head(t('home4.scholars'), '/scholars'), sch.wrap);
  for (let i = 0; i < 4; i++) sch.row.append(h('div.h4-scholar.skel', h('span.fig'), h('b', ' ')));

  // ---- reels (published reels from the database; the first frame of each video is its picture)
  const rl = carousel('h5-reel-row', t('home5.prevR'), t('home5.nextR'));
  const reels = h('section.h4-sec.h5-reels',
    h('div.h5-rhead', h('span.yt', { 'aria-hidden': 'true' }, icon('play')), h('div', h('h2', t('home5.reels')), h('small', t('home5.reelsD'))),
      h('a.h5-pill', { href: '/reels' }, t('home5.more'), ' ', icon('arrowRs'))), rl.wrap);
  for (let i = 0; i < 4; i++) rl.row.append(h('div.h5-reel.skel'));

  view.append(night, h('div.h4-body', hero, search, daily, cats, scholars, reels));

  const [r, rr] = await Promise.all([
    S.sb.from('scholar_directory').select('*').order('answers_count', { ascending: false }).limit(12),
    S.sb.from('reel_feed').select('id,video_path,caption,scholar_name').order('created_at', { ascending: false }).limit(8),
  ]);
  if (!ctx.alive()) return;

  sch.row.replaceChildren();
  const list = r.error ? [] : r.data || [];
  list.forEach(s => {
    const fig = h('span.fig', scholarFigure());
    sch.row.append(h('a.h4-scholar', { href: `/scholar/${s.id}` }, h('span.ph', fig, h('i.tick', { 'aria-hidden': 'true' }, icon('check'))),
      h('b', s.display_name), h('small', s.specialties?.[0] || t('home5.scholar'))));
    // 014: a verified scholar's own photo replaces the drawing when (and only if) it loads
    if (s.avatar_path) avatarUrl(s.avatar_path).then(u => {
      if (!u) return;
      const img = h('img', { src: u, alt: '', decoding: 'async' });
      img.onload = () => { fig.replaceChildren(img); fig.classList.add('photo'); };
    });
  });
  if (!list.length) sch.row.append(h('a.h4-scholar.empty', { href: S.user ? '/become-scholar' : '/scholars' }, h('span.ph', h('span.fig', scholarFigure())), h('b', t('home4.none')), S.user && !S.scholar ? h('small', t('home4.join')) : null));
  scholars.classList.toggle('few', list.length <= 4);

  rl.row.replaceChildren();
  const rlist = rr.error ? [] : rr.data || [];
  rlist.forEach(x => {
    const v = watchMissing(h('video', { muted: true, playsInline: true, preload: 'metadata', 'aria-hidden': 'true', tabindex: '-1' }));
    const dur = h('em.dur');
    v.addEventListener('loadedmetadata', () => { dur.textContent = fmt(v.duration); });
    reelSrc(x.video_path).then(u => { if (u && ctx.alive()) v.src = u + '#t=0.5'; });
    rl.row.append(h('a.h5-reel', { href: '/reels', 'aria-label': `${t('home5.play')}: ${x.caption || x.scholar_name || ''}` }, v, h('span.pl', icon('play')), dur));
  });
  if (!rlist.length) rl.row.append(h('a.h5-reel.empty', { href: '/reels' }, h('span.pl', icon('play')), h('b', t('home5.reelsNone'))));
  reels.classList.toggle('few', rlist.length <= 4);
}
