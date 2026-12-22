// /rulings, /rulings/:kind and /rulings/:kind/:id - which act is farz, wajib, sunnat, mustahab, makruh or haram, in
// pictures (design: the owner's mockups - a mosque banner in the colour of the ruling, search, tabs, gold-edged cards
// with "Read more"). Names are always written in Roman letters, Hindi, Urdu and English; other text follows the app's
// language. The verses and hadith come from public/data; needs no database.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';      // the rl.* texts
import { h, icon, toast } from '../ui.js';
import { S } from '../store.js';
import { foldTr } from '../quransearch.js';
import { loadSurah, trOfAyah } from './quran.js';
import { loadBook } from '../hadith.js';
import { KINDS, ACTS, SOURCES, REVIEWED, isKind, actsOf, refHref } from '../rulingsdata.js';

const at = () => ({ hi: 0, ur: 1 })[getLang()] ?? 2;      // the language of single-language text (Arabic pages: English)
const TAG = [['hi', 'ltr'], ['ur', 'rtl'], ['en', 'ltr']];
// (the ﷺ sign of the Urdu font is as tall as three lines: it is written in the Arabic text font instead)
const say = (tag, words, i, extra = {}) => h(tag, { lang: TAG[i][0], dir: TAG[i][1], ...extra }, i === 1 ? words[1].split(/(ﷺ)/).map(x => x === 'ﷺ' ? h('span.rl-saw', x) : x) : words[i]);
const three = (tag, words) => TAG.map((_, i) => say(tag, words, i));
const roman = (tag, words) => h(tag, { lang: 'hi-Latn', dir: 'ltr' }, words);
const kindOf = k => KINDS.find(x => x.k === k);
const actHref = a => `/rulings/${a.k}/${a.id}`;
const pic = a => `/img/rulings/${a.id}.webp`;
const ICON = { farz: 'check', wajib: 'scales', sunnat: 'star', mustahab: 'heart', makruh: 'alert', haram: 'x' };
const badge = k => h('span.rl-ic.rl-ic-' + k, { 'aria-hidden': 'true' }, icon(ICON[k]));

// ---------- pieces ----------
const LANGS = [['hi', 'Hindi'], ['ur', 'اردو'], ['en', 'English']];
const langPill = () => h('div.rl-lang', { role: 'group', 'aria-label': t('lang.title') }, icon('globe'),
  LANGS.map(([c, label]) => h('button', { type: 'button', lang: c, 'aria-pressed': String(getLang() === c), onclick: () => S.setAppLang(c) }, label)));

function hero(kind) {
  const i = at();
  return h('header.rl-hero', { style: `--hero:url(/img/rulings/hero-${kind ? kind.k : 'all'}.webp)` },
    h('div.rl-hero-top', h('button.back', { type: 'button', 'aria-label': t('back'), onclick: () => (history.length > 1 ? history.back() : S.go(kind ? '/rulings' : '/learn')) }, icon('arrowL')), langPill()),
    h('div.rl-hero-txt',
      h('div.rl-plaque', h('div', kind
        ? [h('h1', h('span', { lang: 'en', dir: 'ltr' }, kind.name[2]), ' ', h('span.rl-par', { lang: 'ur', dir: 'rtl' }, `(${kind.name[1]})`)), h('p.rl-tag', three('span', kind.tag))]
        : [h('h1', t('rl.title')), h('p.rl-tag', h('span', t('rl.sub')))])),
      h('p.rl-quote', kind ? say('span', kind.mean, i) : h('span', t('rl.fiqh')))),
    kind && !kind.do ? h('div.rl-sign.rl-sign-' + kind.k, { 'aria-hidden': 'true' }, h('span', kind.name[2])) : null);
}

function card(a, n) {
  return h('article.rl-card.rl-' + a.k, { id: `r-${a.id}`, 'data-id': a.id },
    h('a.rl-pic', { href: actHref(a), tabindex: '-1', 'aria-hidden': 'true' }, h('img', { src: pic(a), alt: '', width: 960, height: 480, loading: n > 4 ? 'lazy' : 'eager', decoding: 'async' }), h('i.rl-num', String(n))),
    h('div.rl-body', h('h3.rl-names', roman('b', a.ro), three('span', a.name)),
      h('a.rl-more', { href: actHref(a), 'aria-label': `${t('rl.more')}: ${a.name[at()]}` }, t('rl.more'), icon('arrowR'))));
}
const grid = (list, num = (a, i) => i + 1) => h('div.rl-grid.rl-n' + (list.length % 5 === 0 ? 5 : 4), list.map((a, i) => card(a, num(a, i))));

const tabs = kind => h('nav.rl-tabs', { 'aria-label': t('rl.kinds') }, KINDS.map(x =>
  h('a.rl-tab.rl-' + x.k, { href: `/rulings/${x.k}`, ...(kind === x ? { 'aria-current': 'page' } : {}) }, badge(x.k), h('span', x.name[at()]))));

// the banner of one ruling: its name and what it means
const banner = kind => h('div.rl-banner', badge(kind.k), h('div.rl-banner-txt', h('h2', roman('b', kind.name[2]), say('span', kind.name, 1), say('span', kind.name, 0)), h('div.rl-mean', three('p', kind.mean))));
// a verse (from this site's Quran text): inside the banner on wide screens, after the cards on a phone (app.css)
function verse(kind, ctx) {
  const [, s, v] = kind.ayah, box = h('a.rl-verse', { href: refHref(kind.ayah) });
  Promise.all([loadSurah(s), trOfAyah(s, v)]).then(([a, tr]) => { if (ctx.alive()) box.append(h('p.rl-ar', { lang: 'ar', dir: 'rtl' }, a[v - 1]), ...tr, h('small.rl-pill', `${SOURCES.q[at()]} ${s}:${v}`)); }).catch(() => box.remove());
  return box;
}

const note = () => h('footer.rl-note',
  h('p', icon('alert'), h('span', h('b', t('rl.important'), ' '), t('rl.note'), REVIEWED ? null : [' ', h('b.rl-pending', t('rl.pending'))])),
  h('p', icon('book'), h('span', t('rl.refs'))),
  h('a.rl-gold', { href: '/ulama' }, icon('scholar'), t('rl.ask')), h('a.rl-gold', { href: '/categories' }, icon('compass'), t('rl.explore')));

// ---------- search (all rulings at once; Hindi, Urdu, English or Roman letters) ----------
const hay = a => foldTr([a.ro, ...a.name, ...a.text, ...kindOf(a.k).name].join(' '));
export const findActs = q => { const w = foldTr(q).trim().split(/\s+/).filter(Boolean); return w.length ? ACTS.filter(a => { const x = hay(a); return w.every(y => x.includes(y)); }) : []; };
function search(body) {
  const out = h('section.rl-results', { 'aria-live': 'polite', hidden: true });
  const input = h('input', { type: 'search', placeholder: t('rl.search'), 'aria-label': t('rl.search'), autocomplete: 'off', maxlength: '60', oninput: () => run() });
  const run = () => {
    const q = input.value.trim(), hits = findActs(q);
    out.hidden = !q; body.hidden = !!q; out.replaceChildren();
    if (q) out.append(...(hits.length ? [h('p.rl-found', t('rl.found', { n: hits.length })), grid(hits)] : [h('div.empty', icon('search'), h('p', t('rl.none')), h('a.btn.ghost.sm', { href: `/search?q=${encodeURIComponent(q)}` }, t('rl.searchQa')))]));
  };
  return [h('form.rl-search', { role: 'search', onsubmit: e => { e.preventDefault(); run(); input.blur(); } }, icon('search'), input, h('button', { type: 'submit' }, icon('search'), h('span', t('search')))), out];
}

// ---------- one act ----------
async function sourceBox(ref) {
  const [c, b, n] = ref, box = h('section.rl-source');
  const text = c === 'q' ? (await loadSurah(b))[n - 1] : (await loadBook(c, b)).find(r => r[0] === n)?.[1];
  if (!text) return null;
  box.append(h('p.rl-ar', { lang: 'ar', dir: 'rtl' }, text), ...(c === 'q' ? await trOfAyah(b, n) : []), h('a.rl-pill', { href: refHref(ref) }, icon('book'), `${SOURCES[c][at()]} `, h('bdi', c === 'q' ? `${b}:${n}` : String(n))));
  return box;
}
// four more acts of the same ruling, the ones after this one first
const others = a => { const l = actsOf(a.k), i = l.indexOf(a); return [...l.slice(i + 1), ...l.slice(0, i)].slice(0, 4); };
function actPage(a, kind, ctx) {
  const list = actsOf(a.k), i = list.indexOf(a), src = h('div.rl-sources', h('h2', t('rl.src')), h('div.skeleton'));
  Promise.all([a.ref, a.also].filter(Boolean).map(sourceBox)).then(l => { if (ctx.alive()) src.replaceChildren(h('h2', t('rl.src')), ...l.filter(Boolean)); })
    .catch(() => { if (ctx.alive()) src.replaceChildren(h('h2', t('rl.src')), ...[a.ref, a.also].filter(Boolean).map(r => h('a.rl-pill', { href: refHref(r) }, icon('book'), `${SOURCES[r[0]][at()]} ${r[0] === 'q' ? `${r[1]}:${r[2]}` : r[2]}`))); });
  const share = async () => {
    const url = location.origin + actHref(a), text = `${a.name[at()]} - ${kind.name[at()]}`;
    try { if (navigator.share) await navigator.share({ title: text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); toast(t('rl.copied')); } } catch { /* closed */ }
  };
  const step = (x, label, ic) => x ? h('a.rl-step', { href: actHref(x) }, ic === 'arrowL' ? icon(ic) : null, h('span', h('small', label), h('b', x.name[at()])), ic === 'arrowR' ? icon(ic) : null) : h('span');
  return [
    h('article.rl-act',
      h('div.rl-act-pic', h('img', { src: pic(a), alt: a.name[at()], width: 960, height: 480 })),
      h('p.rl-badge', three('b', kind.name)),
      h('div.rl-act-names', roman('p', a.ro), three('h2', a.name), a.sub ? h('p.rl-sub', three('span', a.sub)) : null),
      h('div.rl-act-text', three('p', a.text)), src,
      h('div.rl-act-btns', h('button.rl-more', { type: 'button', onclick: share }, icon('share'), t('share')), h('a.rl-more', { href: '/ulama' }, icon('scholar'), t('rl.ask')))),
    h('nav.rl-steps', { 'aria-label': kind.name[at()] }, step(list[i - 1], t('rl.prev'), 'arrowL'), step(list[i + 1], t('rl.next'), 'arrowR')),
  ];
}

export default async function rulingsPage(view, ctx) {
  const { kind: k, id } = ctx.params, i = at();
  if (k && !isKind(k)) return S.go('/rulings', true);
  const kind = k ? kindOf(k) : null, act = id ? ACTS.find(a => a.id === id && a.k === k) : null;
  if (id && !act) return S.go(`/rulings/${k}`, true);
  // the page (header, bottom bar and background too) takes the colour of the ruling until it is left
  const theme = ['rl-on', 'rl-on-' + (k || 'all')]; document.body.classList.add(...theme); ctx.cleanup(() => document.body.classList.remove(...theme));
  if (act) ctx.setTitle(`${act.name[i]} · ${kind.name[i]}`, act.text[i]);
  else if (kind) ctx.setTitle(`${kind.name[i]} · ${t('rl.title')}`, kind.mean[i]);
  else ctx.setTitle(t('rl.title'), t('rl.sub'));

  const body = h('div.rl-main');
  if (act) body.append(...actPage(act, kind, ctx), h('h2.rl-h', t('rl.others')), grid(others(act), a => actsOf(k).indexOf(a) + 1));
  else if (kind) body.append(h('div.rl-top', banner(kind), verse(kind, ctx)), grid(actsOf(k)));
  else body.append(...KINDS.map(x => h('section.rl-sec.rl-' + x.k, { 'data-k': x.k }, h('a.rl-banner-link', { href: `/rulings/${x.k}` }, banner(x)), grid(actsOf(x.k)))));
  view.append(h('div.rlx.rl-' + (k || 'all'), hero(kind), ...search(body), tabs(kind), body, note()));
}
