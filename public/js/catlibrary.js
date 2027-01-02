// The article library inside a section (/c/<group>), a topic (/c/<group>/<topic>) and on the Learn page: search, levels,
// popular / latest / most read lists, articles by topic, continue reading. js/library.js has the data and the cards.
import { S, subsOf, catName, catHref, catGroups } from './store.js';
import { t } from './i18n.js';
import './i18n.library.js';
import { h, icon, debounce } from './ui.js';
import { empty, catIcon } from './components.js';
import { glassHead } from './artlook.js';
import { loadLibrary, inCats, byDate, searchLibrary, loadReads, topBy, libGrid, libStrip, levelChips, langChips, loadCredits, history, libMarks, readLang, htmlLang } from './library.js';

const title = (key, ...right) => glassHead(t(key), ...right);
const byTopic = (list, subs) => subs.flatMap(c => list.filter(a => a.c === c.slug));

// who took the photo at the top of a category page ("group-<slug>" or "cat-<slug>")
export function headCredit(key) {
  const e = h('p.cat-by', { hidden: true });
  loadCredits().then(c => { const x = c[key]; if (x) { e.append(h('a', { href: x[1], target: '_blank', rel: 'noopener' }, t('lb.photo', { by: x[0] })), ' · CC BY 2.0'); e.hidden = false; } }).catch(() => {});
  return e;
}
// The sections on the Learn page. Each has a strip after the owner's picture (img/sections): a small picture, a line, the name
// and the number of articles, a scene, and a round arrow; the number is the height of the arrow in %. A section that was
// added later has its photo and its name below it.
const STRIPS = { 'islamic-spirituality': 64.1, 'health-wellness': 59.2, 'wealth-finance': 54, 'family-life': 60.7, 'career-education': 61.8, 'personal-development': 63.4, 'knowledge-learning': 60, 'lifestyle-daily-life': 60 };
function section(g, n) {
  const y = STRIPS[g.slug], words = [h('b', catName(g)), h('small', t('lb.n', { n }))], pic = (src, w, ht) => h('img', { src, alt: '', width: w, height: ht, loading: 'lazy', decoding: 'async', onerror: e => e.currentTarget.remove() });
  return y ? h(`a.lb-sect.lb-pix.${g.color || 'blue'}`, { href: catHref(g) }, pic(`/img/sections/${g.slug}.webp`, 981, 191), h('span', { dir: 'auto' }, words), h('i.go', { style: `top:${y}%` }, icon('chev')))
    : h(`a.lb-sect.${g.color || 'blue'}`, { href: catHref(g) }, pic(`/img/articles/group-${g.slug}.webp`, 1024, 448), h('span', h('i.ci', catIcon(g)), words));
}
// four photos of the article library are part of the last two strips
function stripCredit() {
  const e = h('p.cat-by.lb-by', { hidden: true });
  loadCredits().then(c => { const x = ['general-knowledge', 'group-knowledge-learning', 'habits', 'group-lifestyle-daily-life'].map(k => c[k]).filter(Boolean); if (x.length) { e.append(t('lb.photo', { by: '' }), ...x.flatMap((p, i) => [i ? ', ' : '', h('a', { href: p[1], target: '_blank', rel: 'noopener' }, p[0])]), ' · CC BY 2.0'); e.hidden = false; } }).catch(() => {});
  return e;
}
// a section's articles. Returns { el, search(q) }: search gives the element with the articles found (or null)
export function groupLibrary(ctx, g) {
  const el = h('section.lb-sec', { hidden: true }); let list = [], reads = null, level = 0;
  const pop = h('div'), latest = h('div'), most = h('div'), all = h('div');
  const paint = () => {
    const x = level ? list.filter(a => a.l === level) : list, p = topBy(x, reads, 'now', 6), m = topBy(x, reads, 'all', 6);
    pop.replaceChildren(...(p.length ? [title('lb.popular'), libStrip(p)] : []));
    latest.replaceChildren(...(!x.length ? [title('lb.latest'), h('p.muted.small', t('lb.noLevel'))] : x.length > 4 ? [title('lb.latest'), libStrip(byDate([...x].reverse()).slice(0, 6))] : []));   // same day: the last one written first; a short list stands below anyway
    most.replaceChildren(...(m.length ? [title('lb.most'), libStrip(m, { reads })] : []));
    all.replaceChildren(...(x.length ? [title('lb.bySub', h('span.muted.small', t('lb.n', { n: x.length }))), libGrid(byTopic(x, subsOf(g)))] : []));
  };
  loadLibrary().then(async l => {
    list = inCats(l, subsOf(g)); if (!list.length || !ctx.alive()) return;
    el.append(h('div.lb-bar', levelChips(v => { level = v; paint(); }, list), langChips(paint)), pop, latest, most, all); el.hidden = false; paint();
    reads = await loadReads(); if (reads && ctx.alive()) paint();
  }).catch(() => {});
  return { el, search: q => found(list, q) };
}
// a topic: its introduction and its own articles, then articles of the same section
export function topicLibrary(ctx, g, c) {
  const intro = h('p.lb-intro', { hidden: true }), el = h('section.lb-sec', { hidden: true }); let list = [], reads = null, level = 0;
  const own = h('div'), others = h('div');
  const paint = () => {
    const mine = list.filter(a => a.c === c.slug), rest = byTopic(list, subsOf(g)).filter(a => a.c !== c.slug && (!level || a.l === level)), top = topBy(rest, reads, 'all', 6), l = readLang(), i = mine.find(a => a.i)?.i;
    if (i) { intro.textContent = i[l]; intro.lang = htmlLang(l); intro.dir = 'ltr'; intro.hidden = false; }
    own.replaceChildren(...(mine.length ? [title('lb.here'), libGrid(mine, { wide: mine.length === 1 })] : []));
    if (list.length > mine.length) others.replaceChildren(...[title('lb.more', h('a', { href: catHref(g) }, t('viewall'))), levels, rest.length ? libStrip(rest.slice(0, 12)) : h('p.muted.small', t('lb.noLevel')), top.length ? title('lb.most') : null, top.length ? libStrip(top, { reads }) : null].filter(Boolean));
  };
  let levels = null;
  loadLibrary().then(async l => {
    list = inCats(l, subsOf(g)); if (!list.length || !ctx.alive()) return;
    levels = levelChips(v => { level = v; paint(); }, list.filter(a => a.c !== c.slug));
    el.append(h('div.lb-bar', langChips(paint)), own, others); el.hidden = false; paint();
    reads = await loadReads(); if (reads && ctx.alive()) paint();
  }).catch(() => {});
  return { intro, el, search: q => found([...list.filter(a => a.c === c.slug), ...list.filter(a => a.c !== c.slug)], q) };
}
export function found(list, q, max = 40) {
  const x = searchLibrary(list, q).slice(0, max);
  return x.length ? h('div.lb-found', title('art.articles', h('span.muted.small', t('lb.found', { n: x.length }))), libGrid(x)) : null;
}
// Learn page: search in all articles, continue reading, saved, latest, the eight sections
export function learnLibrary(ctx) {
  const el = h('section.lb-sec.lb-learn', { hidden: true, id: 'library' }), out = h('div'), body = h('div');
  const input = h('input', { type: 'search', placeholder: t('lb.search'), 'aria-label': t('lb.search'), maxlength: 80, enterkeyhint: 'search' });
  let list = [], reads = null;
  const search = () => { const q = input.value.trim(); body.hidden = !!q; out.replaceChildren(...(q ? [found(list, q) || empty('search', t('lb.none', { q }))] : [])); };
  input.addEventListener('input', debounce(search, 200));
  const paint = () => {
    const x = history(), pick = s => list.find(a => a.s === s), go = Object.keys(x).filter(s => x[s].p < 90).sort((a, b) => x[b].t - x[a].t).map(pick).filter(Boolean).slice(0, 6), marks = libMarks().map(pick).filter(Boolean).slice(0, 12), p = topBy(list, reads, 'now', 8), m = topBy(list, reads, 'all', 8);
    body.replaceChildren(...[go.length ? title('lb.go') : null, go.length ? libStrip(go) : null, marks.length ? title('lb.saved') : null, marks.length ? libStrip(marks) : null,
      p.length ? title('lb.popular') : null, p.length ? libStrip(p) : null, title('lb.latest', h('span.muted.small', t('lb.n', { n: list.length }))), libStrip(byDate(list).slice(0, 10)), m.length ? title('lb.most') : null, m.length ? libStrip(m, { reads }) : null,
      title('lb.browse'), h('nav.lb-secs', { 'aria-label': t('lb.browse') }, catGroups().map(g => [g, inCats(list, subsOf(g)).length]).filter(x => x[1]).map(x => section(...x))), stripCredit() ].filter(Boolean));
  };
  loadLibrary().then(async l => {
    list = l.filter(a => S.cats.some(c => c.slug === a.c)); if (!list.length || !ctx.alive()) return;
    el.append(h('h2.ln-h', icon('book'), t('lb.title')), h('p.ln-sub', t('lb.sub')), h('form.searchbar', { role: 'search', onsubmit: e => { e.preventDefault(); search(); } }, icon('search', 'i'), input, h('button.go', { type: 'submit', 'aria-label': t('search') }, icon('arrowR'))), h('div.lb-bar', langChips(() => { paint(); search(); })), out, body);
    el.hidden = false; paint(); if (location.hash === '#library') el.scrollIntoView(); reads = await loadReads(); if (reads && ctx.alive()) paint();
  }).catch(() => {});
  return el;
}
// Home: the newest articles, the same ones in the same order as on the Learn page. The list is loaded when the section comes
// near; its place is kept free, so nothing jumps. Without the list (no connection) the section is taken away
export function homeLibrary(ctx, head) {
  const strip = h('div.lb-wait'), el = h('section.lb-sec.lb-home', head, strip);
  const show = () => loadLibrary().then(l => {
    const x = byDate(l.filter(a => S.cats.some(c => c.slug === a.c))).slice(0, 10); if (!ctx.alive()) return;
    if (x.length) strip.replaceWith(libStrip(x)); else el.remove();
  }).catch(() => el.remove());
  const near = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near.disconnect(); show(); } }, { rootMargin: '800px' });
  near.observe(el);
  return el;
}
// Saved page: the articles bookmarked on this device
export function savedLibrary(ctx) {
  const el = h('section.lb-sec', { hidden: true }), marks = libMarks();
  if (marks.length) loadLibrary().then(l => { const x = marks.map(s => l.find(a => a.s === s)).filter(Boolean); if (x.length && ctx.alive()) { el.append(title('lb.saved'), libGrid(x)); el.hidden = false; } }).catch(() => {});
  return el;
}
