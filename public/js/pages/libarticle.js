// /articles/<slug> - one article of the library (js/library.js): cover photo, reading tools, the article in Hindi, English or
// Roman Hindi, verses and hadith from the site's own data, key points, related articles, previous / next. Opened by
// js/pages/article.js, which keeps showing the articles written in the app (their address is an id, not a name).
import { S, catName, catHref, groupOf, subsOf } from '../store.js';
import { t, locale } from '../i18n.js';
import '../i18n.library.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle, empty, errorBox, skeletons } from '../components.js';
import { isNight, setNight } from '../night.js';
import { heLink } from '../hadith.js';
import { surahName } from '../surahnames.js';
import { loadIndex as loadQuranIndex } from './quran.js';
import { sponsorCard } from '../sponsor.js';
import { loadLibrary, loadArticle, readLang, htmlLang, say, SIZES, readSize, setReadSize, markBtn, history, noteRead, catOf, cover, related, byDate, libGrid, libHref, levelTag, langChips, countRead, lookFor, topicTag } from '../library.js';
import { lookClass, titleParts, descParts, glassHead } from '../artlook.js';
import { makeReader } from '../readaloud.js';

const CC = 'https://creativecommons.org/licenses/by/2.0/';
const TOOLS = { '/quran': 'qr.title', '/hadith': 'hd.title', '/dua': 'du.title', '/rulings': 'rl.title', '/prayer': 'pt.title', '/zakat': 'zk.title', '/calendar': 'hc.title', '/qibla': 'qb.title', '/tasbeeh': 'tb.title', '/asma-ul-husna': 'an.title', '/scholars': 'nav.scholars', '/ulama': 'ln.ask', '/qa': 'ln.qa' };

const BOOK = { Bukhari: 'bukhari', Muslim: 'muslim', 'Abu Dawud': 'abudawud', Tirmidhi: 'tirmidhi', Tirmizi: 'tirmidhi', Nasai: 'nasai', 'Ibn Majah': 'ibnmajah', 'बुख़ारी': 'bukhari', 'मुस्लिम': 'muslim', 'अबू दाऊद': 'abudawud', 'तिरमिज़ी': 'tirmidhi', 'नसई': 'nasai', 'इब्न माजह': 'ibnmajah' };
const CITED = new RegExp(`(${Object.keys(BOOK).join('|')}) \\(?(\\d+)\\)?`, 'g');

async function share(title) {
  const url = location.href;
  try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast(t('share.copied')); } catch { prompt(t('share.copy'), url); }
}
const label = (ic, text) => h('small.rd-lab', icon(ic), text);

// a verse: Arabic, the translation(s) as published by QuranEnc.com, and a link to the page of the Quran
function verse(b, l, surahs) {
  const ref = `${b.s}:${b.from}${b.to > b.from ? '–' + b.to : ''}`, name = surahs?.[b.s - 1] ? surahName(surahs[b.s - 1]) + ' ' : '';
  const tr = k => [h('p.rd-tr', { lang: k, dir: 'ltr' }, b[k].join(' ')), b[k + '_n'].length ? h('details.rd-fn', h('summary', say('fn')), b[k + '_n'].map(x => h('p', { lang: k, dir: 'ltr' }, x))) : null];
  return h('blockquote.rd-q', label('quran', say('verse')), h('p.rd-ar', { lang: 'ar', dir: 'rtl' }, b.ar.map((v, i) => [v, h('span.rd-an', ` ﴿${(b.from + i).toLocaleString('ar-EG')}﴾ `)])),
    l === 'en' ? tr('en') : l === 'hi' ? tr('hi') : [tr('hi'), tr('en')], h('footer', h('a', { href: `/quran/${b.s}#v-${b.from}` }, `${name}${ref}`), ' · QuranEnc.com'));
}
// a hadith of HadeethEnc: who narrated it and its grade stand with it, as published
function hadith(b, l) {
  const tr = k => h('p.rd-tr', { lang: k, dir: 'ltr' }, b[k]), k = l === 'en' ? 'en' : 'hi', long = b.ar.length > 420;
  const ar = h('p.rd-ar.hd', { lang: 'ar', dir: 'rtl' }, b.ar);
  return h('blockquote.rd-h', label('book', say('hadith')), long ? h('details', h('summary', 'العربية'), ar) : ar, l === 'ro' ? [tr('hi'), tr('en')] : tr(k),
    h('footer', h('span', { lang: k, dir: 'ltr' }, b['by_' + k] || b.by_en), h('b.rd-grade', { lang: k, dir: 'ltr' }, `${{ en: 'Grade', hi: 'दर्जा' }[k]}: ${b['grade_' + k] || b.grade_en}`),
      h('a', { href: heLink(b.id, k), target: '_blank', rel: 'noopener' }, 'HadeethEnc.com')));
}
// a hadith of one of the books, by its number: Arabic only
const collected = b => h('blockquote.rd-h', label('book', say('hadith')), h('p.rd-ar.hd', { lang: 'ar', dir: 'rtl' }, b.ar), h('p.small.muted', say('arabicOnly')),
  h('footer', h('a', { href: `/hadith/${b.c}/${b.book}#h-${b.n}` }, `${t('hd.c.' + b.c)} ${b.n}`)));

export default async function libArticle(view, ctx) {
  const slug = ctx.params.id, box = h('div.rd-page'); ctx.setTitle(t('art.title'));
  view.append(box); box.append(pageTitle(t('art.title')), ...skeletons(2));
  let list, a;
  try { list = await loadLibrary(); } catch { if (ctx.alive()) box.replaceChildren(errorBox(() => S.go(location.pathname))); return; }
  if (!ctx.alive()) return;
  const item = list.find(x => x.s === slug);
  if (!item) { box.replaceChildren(pageTitle(t('art.title')), empty('book', t('art.notfound'), h('a.btn.sm', { href: '/categories' }, t('cats.all')))); return; }
  let surahs = null;
  try { a = await loadArticle(slug); if (a.b.some(b => b.k === 'q')) surahs = await loadQuranIndex().then(x => x.surahs, () => null); } catch { if (ctx.alive()) box.replaceChildren(errorBox(() => S.go(location.pathname))); return; }
  if (!ctx.alive()) return;
  countRead(slug);

  const c = catOf(item), g = groupOf(c), stopped = history()[slug]?.p || 0;
  const bar = h('i'), progress = h('div.rd-bar', { role: 'progressbar', 'aria-label': t('lb.progress'), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, bar);
  const paper = h('article.rd', { 'data-slug': slug });
  let size = readSize(), voice = null;

  // ---- text size: the whole article grows and shrinks (css: --rs)
  const sizeOut = h('output', { 'aria-live': 'polite' }), dec = h('button.rd-t', { type: 'button', 'data-t': 'dec' }, 'A−'), inc = h('button.rd-t', { type: 'button', 'data-t': 'inc' }, 'A+'), reset = h('button.rd-t.rd-size', { type: 'button', 'data-t': 'reset' }, icon('undo'), sizeOut);
  const paintSize = () => { paper.style.setProperty('--rs', String(size / 100)); sizeOut.textContent = `${size}%`; const i = SIZES.indexOf(size); dec.disabled = i === 0; inc.disabled = i === SIZES.length - 1; reset.disabled = size === 100; };
  const setSize = n => {   // the line at the top of the screen stays where it is
    const at = [...paper.querySelectorAll('[data-i]')].find(e => e.getBoundingClientRect().bottom > 140), y = at?.getBoundingClientRect().top;
    size = n; setReadSize(n); paintSize(); if (at) window.scrollBy(0, at.getBoundingClientRect().top - y);
  };
  for (const [b, k] of [[dec, 'lb.dec'], [inc, 'lb.inc'], [reset, 'lb.reset']]) { b.setAttribute('aria-label', t(k)); b.title = t(k); }
  dec.onclick = () => setSize(SIZES[Math.max(0, SIZES.indexOf(size) - 1)]); inc.onclick = () => setSize(SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(size) + 1)]); reset.onclick = () => setSize(100);
  // ---- light / dark: the same switch as "Night Mode" of the whole app
  const modes = h('div.rd-modes', { role: 'group' }, [['light', 'sun', false], ['dark', 'moon', true]].map(([k, ic, on]) => h('button.rd-t', { type: 'button', 'data-t': k, 'aria-label': t('lb.' + k), title: t('lb.' + k), onclick: () => { if (isNight() !== on) setNight(on); paintMode(); } }, icon(ic))));
  const paintMode = () => modes.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.t === 'dark') === isNight())));
  // ---- listen: the phone's own voice reads the article, the part being read is marked
  const listen = h('button.rd-t.rd-listen', { type: 'button', 'data-t': 'listen' }), stop = h('button.rd-t', { type: 'button', 'data-t': 'stop', 'aria-label': t('lb.stop'), title: t('lb.stop'), hidden: true }, icon('x')), speed = h('button.rd-t', { type: 'button', 'data-t': 'speed', hidden: true });
  const ears = h('div.rd-ts', listen, speed, stop);
  const paintVoice = () => {
    const st = voice.state; listen.replaceChildren(icon(st === 'on' ? 'pause' : 'headphones'), h('span', t(st === 'on' ? 'lb.pause' : st === 'paused' ? 'lb.resume' : 'lb.listen'))); stop.hidden = speed.hidden = st === 'off'; ears.classList.toggle('speak', st !== 'off'); speed.textContent = `${voice.rate}×`; speed.setAttribute('aria-label', t('lb.speed', { n: voice.rate }));
    paper.querySelectorAll('.rd-now').forEach(e => e.classList.remove('rd-now'));
    if (st !== 'off') { const e = paper.querySelector(`[data-i="${voice.at}"]`); e?.classList.add('rd-now'); if (e && st === 'on') { const r = e.getBoundingClientRect(); if (r.top < 130 || r.bottom > innerHeight - 110) e.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } }
  };
  const spoken = () => {   // Roman Hindi is read from the Hindi text by a Hindi voice: the parts are the same
    const l = readLang() === 'en' ? 'en' : 'hi';
    return { lang: l, parts: [[-2, a.t[l]], [-1, a.x[l]], ...a.b.map((b, i) => [i, b.k === 'img' || b.k === 'hb' ? '' : b.k === 'q' ? b[l].join(' ') : b[l]])].filter(x => x[1]) };
  };
  voice = makeReader(spoken, () => paintVoice(), () => toast(t('lb.noVoice'), true));
  listen.onclick = () => voice.toggle(); stop.onclick = () => voice.stop(); speed.onclick = () => voice.faster();
  ctx.cleanup(() => voice.stop());

  const tools = h('div.rd-tools', { role: 'toolbar', 'aria-label': t('lb.tools') }, h('div.rd-ts', dec, inc, reset), modes, ears,
    h('div.rd-ts', markBtn(slug, '.rd-t'), h('button.rd-t', { type: 'button', 'data-t': 'share', 'aria-label': t('lb.share'), title: t('lb.share'), onclick: () => share(a.t[readLang()]) }, icon('share'))));

  // ---- the article itself, in the chosen language; "Bukhari 757" in the text opens that hadith
  const linked = s => { const out = []; let at = 0; for (const m of s.matchAll(CITED)) { const to = a.refs[`${BOOK[m[1]]}:${m[2]}`]; if (to) { out.push(s.slice(at, m.index), h('a', { href: to }, m[0])); at = m.index + m[0].length; } } return [...out, s.slice(at)]; };
  const text = (tag, i, l, s, extra) => h(tag, { 'data-i': String(i), lang: htmlLang(l), dir: 'ltr', ...extra }, Array.isArray(s) ? s : linked(s));
  const look = lookFor(item);
  function body(l) {
    const out = []; let ul = null, ol = null; const keys = [];
    const heads = a.b.map((b, i) => (b.k === 'h' ? [i, b[l]] : null)).filter(Boolean);
    const photo = n => h('figure.rd-pic', h('img', { src: `/img/articles/${slug}-${n}.webp`, alt: '', width: a.pics[n].w, height: a.pics[n].h, loading: 'lazy', decoding: 'async' }), h('figcaption', h('a', { href: a.pics[n].url, target: '_blank', rel: 'noopener' }, t('lb.photo', { by: a.pics[n].by })), ' · CC BY 2.0'));
    a.b.forEach((b, i) => {
      if (b.k !== 'li') ul = null; if (b.k !== 'st') ol = null;
      if (b.k === 'h') out.push(text('h2', i, l, b[l], { id: 's-' + i }));
      else if (b.k === 'li') { if (!ul) out.push(ul = h('ul.rd-ul')); ul.append(text('li', i, l, b[l])); }
      else if (b.k === 'st') { if (!ol) out.push(ol = h('ol.rd-ol')); ol.append(text('li', i, l, b[l])); }
      else if (b.k === 'im' || b.k === 'ex') out.push(h('aside.rd-' + b.k, { 'data-i': String(i) }, label(b.k === 'im' ? 'alert' : 'bulb', say(b.k === 'im' ? 'imp' : 'ex')), h('p', { lang: htmlLang(l), dir: 'ltr' }, linked(b[l]))));
      else if (b.k === 'key') keys.push(text('li', i, l, b[l]));
      else if (b.k === 'img') out.push(photo(b.n));
      else if (b.k === 'q') { const e = verse(b, l, surahs); e.dataset.i = String(i); out.push(e); }
      else if (b.k === 'he') { const e = hadith(b, l); e.dataset.i = String(i); out.push(e); }
      else if (b.k === 'hb') out.push(collected(b));
      else out.push(text('p', i, l, b[l]));
    });
    return { heads, out, keys };
  }
  function paint() {
    const l = readLang(), { heads, out, keys } = body(l), [tw, dw] = item.k?.[l] || []; ctx.setTitle(a.t[l], a.x[l]);
    paper.replaceChildren(...[
      h('header.rd-head' + lookClass(look), h('img.rd-cover', { src: cover(slug), srcset: `${cover(slug, true)} 640w, ${cover(slug)} 1024w`, sizes: '(min-width:900px) 800px, 100vw', alt: '', width: 1024, height: 576, fetchpriority: 'high' }),
        h('div.rd-ht', h('div.rd-tags', c ? topicTag(c) : null, g ? h('a.lb-cat.two', { href: catHref(g) }, catName(g)) : null), text('h1', -2, l, titleParts(a.t[l], tw, look)), text('p.rd-intro', -1, l, descParts(a.x[l], dw, look)),
          h('div.rd-meta', levelTag(a.l), h('span', icon('clock'), t('lb.min', { n: a.m[l] })), h('span', new Date(a.d + 'T00:00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }))))),
      langChips(() => { voice.stop(); paint(); }), tools,
      stopped >= 8 && stopped < 90 && !paper.dataset.back ? h('button.rd-back', { type: 'button', onclick: e => { paper.dataset.back = '1'; e.currentTarget.remove(); const r = main.getBoundingClientRect(); window.scrollTo({ top: scrollY + r.top + r.height * stopped / 100 - innerHeight * .4, behavior: 'smooth' }); } }, icon('arrowRs'), t('lb.back', { n: stopped })) : null].filter(Boolean));
    const main = h('div.rd-body.a-' + look.one, { lang: htmlLang(l), dir: 'ltr' },
      a.note !== 'none' ? h('div.rd-note', icon('alert'), h('p', say('n.' + a.note))) : null,
      heads.length > 2 ? h('details.rd-toc', h('summary', icon('list'), say('toc')), h('ol', heads.map(([i, s]) => h('li', h('a', { href: '#s-' + i, lang: htmlLang(l), dir: 'ltr', onclick: e => { e.preventDefault(); const y = document.getElementById('s-' + i).getBoundingClientRect().top + scrollY - 124; window.scrollTo({ top: y, behavior: 'smooth' }); } }, s))))) : null,
      out, keys.length ? h('section.rd-keys' + lookClass(look), h('h2', icon('star'), say('key')), h('ul', keys)) : null);
    paper.append(main); paintSize(); paintMode(); paintVoice(); onScroll();
  }

  // ---- how far the article is read: the line at the top, and the place kept for the next visit
  let far = 0, saveAt = 0;
  function onScroll() {
    const e = paper.querySelector('.rd-body'); if (!e || !paper.isConnected) return;
    const r = e.getBoundingClientRect(), p = Math.max(0, Math.min(100, (innerHeight * .75 - r.top) / Math.max(1, r.height) * 100)), n = scrollY < 40 ? 0 : p;
    bar.style.width = n + '%'; progress.setAttribute('aria-valuenow', String(Math.round(n))); far = n;
    if (n > 3 && Date.now() - saveAt > 900) { saveAt = Date.now(); noteRead(slug, n); }
  }
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
  ctx.cleanup(() => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); if (far > 3) noteRead(slug, far); });

  // ---- previous / next in this section, in the order of its topics; related articles; photographers
  const order = g ? subsOf(g).flatMap(s => list.filter(x => x.c === s.slug)) : byDate(list), i = order.findIndex(x => x.s === slug), prev = order[i - 1], next = order[i + 1];
  const step = (x, k) => (x ? h(`a.rd-step.${k}${lookClass(lookFor(x))}`, { href: libHref(x), rel: k }, h('img', { src: cover(x.s, true), alt: '', width: 640, height: 360, loading: 'lazy', decoding: 'async' }), h('span', h('small', t('lb.' + k)), h('b', { lang: htmlLang(readLang()), dir: 'ltr' }, x.t[readLang()]))) : null);
  const see = a.see.filter(x => TOOLS[x]), rel = related(list, item, 4);
  box.replaceChildren(progress, pageTitle(c ? catName(c) : t('art.title')), paper,
    h('div.rd-after', see.length ? h('nav.rd-see', { 'aria-label': t('lb.tools2') }, h('b', t('lb.tools2')), see.map(x => h('a.chip', { href: x }, t(TOOLS[x])))) : null,
      h('a.btn.ghost.sm', { href: '/ask' + (c ? `?cat=${encodeURIComponent(c.slug)}` : '') }, icon('help'), t('lb.askQ')),
      prev || next ? h('nav.rd-steps', step(prev, 'prev'), step(next, 'next')) : null,
      rel.length ? [glassHead(t('lb.related')), libGrid(rel)] : null,
      sponsorCard(),
      h('details.rd-credits', h('summary', t('lb.credits')), h('p.small.muted', t('lb.creditsNote'), ' ', h('a', { href: CC, target: '_blank', rel: 'noopener' }, 'CC BY 2.0')), h('ul', a.pics.map(p => h('li', h('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.by)))))));
  paint();
}
