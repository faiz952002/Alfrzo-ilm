// /rulings, /rulings/:kind and /rulings/:kind/:id - which act is farz, wajib, sunnat, mustahab, halal, makruh or haram, in
// pictures (design: the owner's mockups - a mosque banner in the colour of the ruling, search, tabs, gold-edged cards
// with "Read more"). Names are always written in Roman letters, Hindi, Urdu and English; other text follows the app's
// language. The acts, verses and hadith come from public/data; needs no database.
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';      // the rl.* texts
import { h, icon, toast } from '../ui.js';
import { S } from '../store.js';
import { foldTr } from '../quransearch.js';
import { loadSurah, trOfAyah } from './quran.js';
import { loadBook } from '../hadith.js';
import { LANG_NAME, PARTLY } from '../langsheet.js';
import { KINDS, GROUPS, SOURCES, REVIEWED, isKind, loadActs, loadAllActs, refHref } from '../rulingsdata.js';

const at = () => ({ hi: 0, ur: 1, ar: 3 })[getLang()] ?? 2;      // the language of single-language text
const one = words => words[at()] ?? words[2];              // the acts have no Arabic yet: English there
const TAG = [['hi', 'ltr'], ['ur', 'rtl'], ['en', 'ltr'], ['ar', 'rtl']];
// (the ﷺ sign of the Urdu font is as tall as three lines: it is written in the Arabic text font instead)
const say = (tag, words, want, extra = {}) => {
  const i = words[want] ? want : 2;
  return h(tag, { lang: TAG[i][0], dir: TAG[i][1], ...extra }, i === 1 ? words[1].split(/(ﷺ)/).map(x => x === 'ﷺ' ? h('span.rl-saw', x) : x) : words[i]);
};
const three = (tag, words) => (getLang() === 'ar' && words[3] ? [3, 2] : [0, 1, 2]).map(i => say(tag, words, i));
const roman = (tag, words) => h(tag, { lang: 'hi-Latn', dir: 'ltr' }, words);
const kindOf = k => KINDS.find(x => x.k === k);
const actHref = a => `/rulings/${a.k}/${a.id}`;
const pic = a => `/img/rulings/${a.id}.webp`;
const ICON = { farz: 'check', wajib: 'scales', sunnat: 'star', mustahab: 'heart', halal: 'leaf', makruh: 'alert', haram: 'x' };
const badge = k => h('span.rl-ic.rl-ic-' + k, { 'aria-hidden': 'true' }, icon(ICON[k]));

// ---------- pieces ----------
const LANGS = [['hi', 'Hindi'], ['ur', 'اردو'], ['en', 'English'], ['ar', 'العربية']];
const AR_NOTE = 'نصوص البطاقات متاحة الآن بالهندية والأردية والإنجليزية فقط، لذلك تظهر هنا بهذه اللغات.';
const langPill = () => h('div.rl-lang', { role: 'group', 'aria-label': t('lang.title') }, icon('globe'),
  // (the languages the cards are written in, and the app's own when it is another one)
  [...LANGS, ...(LANGS.some(([c]) => c === getLang()) ? [] : [[getLang(), LANG_NAME[getLang()]]])].map(([c, label]) => h('button', { type: 'button', lang: c, 'aria-pressed': String(getLang() === c), onclick: () => S.setAppLang(c) }, label)));

function hero(kind) {
  const i = at();
  return h('header.rl-hero', { style: `--hero:url(/img/rulings/hero-${kind ? kind.k : 'all'}.webp)` },
    h('div.rl-hero-top', h('button.back', { type: 'button', 'aria-label': t('back'), onclick: () => (history.length > 1 ? history.back() : S.go(kind ? '/rulings' : '/learn')) }, icon('arrowL')), langPill()),
    h('div.rl-hero-txt',
      h('div.rl-plaque', h('div', kind
        ? [h('h1', h('span', { lang: 'en', dir: 'ltr' }, kind.name[2]), ' ', h('span.rl-par', { lang: i === 3 ? 'ar' : 'ur', dir: 'rtl' }, `(${kind.name[i === 3 ? 3 : 1]})`)), h('p.rl-tag', three('span', kind.tag))]
        : [h('h1', t('rl.title')), h('p.rl-tag', h('span', t('rl.sub')))])),
      h('p.rl-quote', kind ? say('span', kind.mean, i) : h('span', t('rl.fiqh')))),
    kind && (!kind.do || kind.k === 'halal') ? h('div.rl-sign.rl-sign-' + kind.k, { 'aria-hidden': 'true' }, kind.do ? icon('check') : null, h('span', kind.name[2])) : null);
}

function card(a, n) {
  return h('article.rl-card.rl-' + a.k, { id: `r-${a.id}`, 'data-id': a.id },
    h('a.rl-pic', { href: actHref(a), tabindex: '-1', 'aria-hidden': 'true' }, h('img', { src: pic(a), alt: '', width: 960, height: 480, loading: n > 4 ? 'lazy' : 'eager', decoding: 'async' }), h('i.rl-num', String(n))),
    h('div.rl-body', h('h3.rl-names', roman('b', a.ro), three('span', a.name)),
      h('a.rl-more', { href: actHref(a), 'aria-label': `${t('rl.more')}: ${one(a.name)}` }, t('rl.more'), icon('arrowR'))));
}
const grid = (list, num = (a, i) => i + 1) => h('div.rl-grid.rl-n' + (list.length === 5 ? 5 : 4), list.map((a, i) => card(a, num(a, i))));

const tabs = kind => h('nav.rl-tabs', { 'aria-label': t('rl.kinds') }, KINDS.map(x =>
  h('a.rl-tab.rl-' + x.k, { href: `/rulings/${x.k}`, ...(kind === x ? { 'aria-current': 'page' } : {}) }, badge(x.k), h('span', one(x.name)))));

// the banner of one ruling: its name and what it means
const banner = kind => h('div.rl-banner', badge(kind.k), h('div.rl-banner-txt', h('h2', roman('b', kind.name[2]), ...(getLang() === 'ar' ? [say('span', kind.name, 3)] : [say('span', kind.name, 1), say('span', kind.name, 0)])), h('div.rl-mean', three('p', kind.mean))));
// a verse (from this site's Quran text): inside the banner on wide screens, after the cards on a phone (app.css)
function verse(kind, ctx) {
  const [, s, v] = kind.ayah, box = h('a.rl-verse', { href: refHref(kind.ayah) });
  Promise.all([loadSurah(s), trOfAyah(s, v)]).then(([a, tr]) => { if (ctx.alive()) box.append(h('p.rl-ar', { lang: 'ar', dir: 'rtl' }, a[v - 1]), ...tr, h('small.rl-pill', `${one(SOURCES.q)} ${s}:${v}`)); }).catch(() => box.remove());
  return box;
}

const note = () => h('footer.rl-note',
  h('p', icon('alert'), h('span', h('b', t('rl.important'), ' '), t('rl.note'), REVIEWED ? null : [' ', h('b.rl-pending', t('rl.pending'))], PARTLY() ? ' ' + (getLang() === 'ar' ? AR_NOTE : t('lang.part')) : null)),
  h('p', icon('book'), h('span', t('rl.refs'))),
  h('a.rl-gold', { href: '/ulama' }, icon('scholar'), t('rl.ask')), h('a.rl-gold', { href: '/categories' }, icon('compass'), t('rl.explore')));

// ---------- a long list: the first cards, then more on request ----------
const failed = again => h('div.empty', icon('alert'), h('p', t('err.network')), h('button.btn.ghost.sm', { type: 'button', onclick: again }, t('retry')));
// the place in the list is kept in the history entry, so "back" from an act returns to the same cards
const keep = x => { try { history.replaceState({ ...history.state, rl: { ...history.state?.rl, ...x } }, ''); } catch { /* not kept */ } };
function growing(list, shown = STEP, onGrow = () => {}) {
  const box = grid(list.slice(0, shown)), btn = h('button.rl-more.rl-grow', { type: 'button', onclick: () => {
    const from = shown; shown += STEP; box.append(...list.slice(from, shown).map((a, i) => card(a, from + i + 1))); paint(); onGrow(shown);
    box.children[from]?.querySelector('.rl-more')?.focus({ preventScroll: true });
  } });
  const paint = () => { const left = list.length - shown; btn.hidden = left <= 0; btn.replaceChildren(t('rl.showMore', { n: left }), icon('plus')); };
  paint(); return [box, btn];
}
// one ruling: buttons for its parts (prayer, food ...) when there are many acts, and the cards
function listOf(acts, kind) {
  const kept = history.state?.rl || {}, groups = Object.keys(GROUPS).filter(g => acts.some(a => a.g === g));
  const many = acts.length > STEP && groups.length > 1, box = h('div.rl-list'); let g = many && groups.includes(kept.g) ? kept.g : '';
  const fill = n => box.replaceChildren(...growing(g ? acts.filter(a => a.g === g) : acts, n, x => keep({ n: x })));
  const chip = (id, label, n) => h('button.rl-chip', { type: 'button', 'data-g': id, 'aria-pressed': String(g === id), onclick: () => {
    g = id; keep({ g, n: STEP, id: null }); fill(STEP); chips.querySelectorAll('.rl-chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.g === g)));
  } }, label, h('i', String(n)));
  const chips = many ? h('div.rl-chips', { role: 'group', 'aria-label': one(kind.name) }, chip('', t('rl.allParts'), acts.length), groups.map(x => chip(x, one(GROUPS[x]), acts.filter(a => a.g === x).length))) : null;
  box.addEventListener('click', e => { const c = e.target.closest('.rl-card'); if (c) keep({ id: c.dataset.id }); });
  fill(Math.max(STEP, kept.n || 0));
  if (kept.id) requestAnimationFrame(() => { box.querySelector(`#r-${CSS.escape(kept.id)}`)?.scrollIntoView({ block: 'center' }); });
  return [chips, box].filter(Boolean);
}

// ---------- search (all rulings at once; Hindi, Urdu, English or Roman letters) ----------
const hay = a => (a.hay ??= foldTr([a.ro, ...a.name, ...a.text, ...kindOf(a.k).name].join(' ')));
export const findActs = (acts, q) => {      // the acts that have the words in their name first
  const w = foldTr(q).trim().split(/\s+/).filter(Boolean), named = a => { const x = foldTr([a.ro, ...a.name].join(' ')); return w.every(y => x.includes(y)); };
  const hits = w.length ? acts.filter(a => { const x = hay(a); return w.every(y => x.includes(y)); }) : [];
  return [...hits.filter(named), ...hits.filter(a => !named(a))];
};
const STEP = 24;      // cards shown at first, and more with each tap on "Show more"
function search(body) {
  const out = h('section.rl-results', { 'aria-live': 'polite', hidden: true });
  const input = h('input', { type: 'search', placeholder: t('rl.search'), 'aria-label': t('rl.search'), autocomplete: 'off', maxlength: '60', oninput: () => run() });
  const run = async () => {
    const q = input.value.trim(); out.hidden = !q; body.hidden = !!q;
    if (!q) return out.replaceChildren();
    const acts = await loadAllActs().catch(() => null);
    if (q !== input.value.trim()) return;      // typed on meanwhile
    if (!acts) return out.replaceChildren(failed(run));
    const hits = findActs(acts, q);
    out.replaceChildren(...(hits.length ? [h('p.rl-found', t('rl.found', { n: hits.length })), ...growing(hits)] : [h('div.empty', icon('search'), h('p', t('rl.none')), h('a.btn.ghost.sm', { href: `/search?q=${encodeURIComponent(q)}` }, t('rl.searchQa')))]));
  };
  return [h('form.rl-search', { role: 'search', onsubmit: e => { e.preventDefault(); run(); input.blur(); } }, icon('search'), input, h('button', { type: 'submit' }, icon('search'), h('span', t('search')))), out];
}

// ---------- one act ----------
async function sourceBox(ref) {
  const [c, b, n] = ref, box = h('section.rl-source');
  const text = c === 'q' ? (await loadSurah(b))[n - 1] : (await loadBook(c, b)).find(r => r[0] === n)?.[1];
  if (!text) return null;
  box.append(h('p.rl-ar', { lang: 'ar', dir: 'rtl' }, text), ...(c === 'q' ? await trOfAyah(b, n) : []), h('a.rl-pill', { href: refHref(ref) }, icon('book'), `${one(SOURCES[c])} `, h('bdi', c === 'q' ? `${b}:${n}` : String(n))));
  return box;
}
// four more acts of the same ruling: of the same part first, the ones after this one first
const others = (a, l) => { const i = l.indexOf(a), o = [...l.slice(i + 1), ...l.slice(0, i)]; return [...o.filter(x => x.g === a.g), ...o.filter(x => x.g !== a.g)].slice(0, 4); };
// who took the photo and its licence (docs/RULING_IMAGES.md)
const credit = a => a.ph ? h('p.rl-credit', { dir: 'ltr' }, `${t('rl.photo')}: `, h('a', { href: a.ph[1], target: '_blank', rel: 'noopener nofollow' }, a.ph[0]), ', ', h('a', { href: 'https://creativecommons.org/licenses/by/2.0/', target: '_blank', rel: 'noopener nofollow license' }, 'CC BY 2.0'), ` (${t('rl.edited')})`) : null;
function actPage(a, list, kind, ctx) {
  const i = list.indexOf(a), src = h('div.rl-sources', h('h2', t('rl.src')), h('div.skeleton'));
  Promise.all([a.ref, a.also].filter(Boolean).map(sourceBox)).then(l => { if (ctx.alive()) src.replaceChildren(h('h2', t('rl.src')), ...l.filter(Boolean)); })
    .catch(() => { if (ctx.alive()) src.replaceChildren(h('h2', t('rl.src')), ...[a.ref, a.also].filter(Boolean).map(r => h('a.rl-pill', { href: refHref(r) }, icon('book'), `${one(SOURCES[r[0]])} ${r[0] === 'q' ? `${r[1]}:${r[2]}` : r[2]}`))); });
  const share = async () => {
    const url = location.origin + actHref(a), text = `${one(a.name)} - ${one(kind.name)}`;
    try { if (navigator.share) await navigator.share({ title: text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); toast(t('rl.copied')); } } catch { /* closed */ }
  };
  const step = (x, label, ic) => x ? h('a.rl-step', { href: actHref(x) }, ic === 'arrowL' ? icon(ic) : null, h('span', h('small', label), h('b', one(x.name))), ic === 'arrowR' ? icon(ic) : null) : h('span');
  return [
    h('article.rl-act',
      h('div.rl-act-pic', h('img', { src: pic(a), alt: one(a.name), width: 960, height: 480 })),
      h('p.rl-badge', three('b', kind.name)),
      h('div.rl-act-names', roman('p', a.ro), three('h2', a.name), a.sub ? h('p.rl-sub', three('span', a.sub)) : null),
      h('div.rl-act-text', three('p', a.text)), src,
      h('div.rl-act-btns', h('button.rl-more', { type: 'button', onclick: share }, icon('share'), t('share')), h('a.rl-more', { href: '/ulama' }, icon('scholar'), t('rl.ask'))), credit(a)),
    h('nav.rl-steps', { 'aria-label': one(kind.name) }, step(list[i - 1], t('rl.prev'), 'arrowL'), step(list[i + 1], t('rl.next'), 'arrowR')),
  ];
}

export default async function rulingsPage(view, ctx) {
  const { kind: k, id } = ctx.params;
  if (k && !isKind(k)) return S.go('/rulings', true);
  const kind = k ? kindOf(k) : null;
  // the page (header, bottom bar and background too) takes the colour of the ruling until it is left
  const theme = ['rl-on', 'rl-on-' + (k || 'all')]; document.body.classList.add(...theme); ctx.cleanup(() => document.body.classList.remove(...theme));
  if (kind) ctx.setTitle(`${one(kind.name)} · ${t('rl.title')}`, one(kind.mean)); else ctx.setTitle(t('rl.title'), t('rl.sub'));

  const body = h('div.rl-main'), wait = () => h('div.rl-grid.rl-n4', Array.from({ length: 4 }, () => h('div.skeleton.rl-wait')));
  view.append(h('div.rlx.rl-' + (k || 'all'), hero(kind), ...search(body), tabs(kind), body, note()));
  const fill = async () => {
    try {
      if (id) {
        body.replaceChildren(h('div.skeleton.rl-wait'));
        const list = await loadActs(k), act = list.find(a => a.id === id);
        if (!ctx.alive()) return;
        if (!act) return S.go(`/rulings/${k}`, true);
        ctx.setTitle(`${one(act.name)} · ${one(kind.name)}`, one(act.text));
        body.replaceChildren(...actPage(act, list, kind, ctx), h('h2.rl-h', t('rl.others')), grid(others(act, list), a => list.indexOf(a) + 1));
      } else if (kind) {
        const top = h('div.rl-top', banner(kind), verse(kind, ctx)); body.replaceChildren(top, wait());
        const list = await loadActs(k); if (ctx.alive()) body.replaceChildren(top, ...listOf(list, kind));
      } else {      // every ruling with its first cards
        body.replaceChildren(wait());
        const all = await Promise.all(KINDS.map(x => loadActs(x.k))); if (!ctx.alive()) return;
        body.replaceChildren(...KINDS.map((x, n) => h('section.rl-sec.rl-' + x.k, { 'data-k': x.k }, h('a.rl-banner-link', { href: `/rulings/${x.k}` }, banner(x)), grid(all[n].slice(0, all[n].length > 8 ? 8 : 5)),
          all[n].length > 8 ? h('a.rl-more.rl-grow', { href: `/rulings/${x.k}` }, t('rl.seeAll', { n: all[n].length }), icon('arrowR')) : null)));
      }
    } catch (e) { console.warn('rulings:', e?.message); if (ctx.alive()) body.replaceChildren(failed(fill)); }
  };
  await fill();
}
