import { S, catName, catGroups, subsOf, groupOf, catHref, catDesc } from '../store.js';
import { t } from '../i18n.js';
import '../i18n.cats.js';
import { h, icon, clear, toast, debounce } from '../ui.js';
import { skeletons, empty, errorBox, pageTitle, catIcon } from '../components.js';
import { fetchFeed, PAGE } from '../data.js';
import { questionRow } from './feed.js';
import { rememberCat, isSaved, toggleSaved } from '../catprefs.js';
import { articlesSection } from '../articles.js';
import { groupLibrary, topicLibrary, headCredit } from '../catlibrary.js';

// /c/<group>        a group's dashboard: its photo, search, topics, articles of the library by level, trending and latest questions
// /c/<group>/<sub>  a topic's page: its photo and introduction, search, its articles, latest / popular / unanswered questions, related topics
// Every list shows real questions from the database (question_feed: published questions only); nothing is made up.

async function share(title) {
  const url = location.href;
  try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); toast(t('share.copied')); } catch { prompt(t('share.copy'), url); }
}

function header(c, sub, crumb) {
  return h(`section.cat-head.lb-photo.${(sub ? groupOf(c) : c)?.color || 'blue'}`,
    h('img.cat-ph', { src: `/img/articles/${sub ? 'cat' : 'group'}-${c.slug}.webp`, alt: '', width: 1024, height: 448, fetchpriority: 'high', onerror: e => { e.currentTarget.parentNode.classList.remove('lb-photo'); e.currentTarget.remove(); } }),
    h('span.ci', catIcon(c)),
    h('div.grow', crumb ? h('a.crumb', { href: catHref(crumb) }, catName(crumb), ' ', icon('arrowRs')) : null,
      h('h1', catName(c)), catDesc(c) ? h('p', catDesc(c)) : sub ? null : h('p', t('cat.n', { n: subsOf(c).length }))),
    h('div.cat-acts', saveBtn(c), h('button.iconbtn', { type: 'button', 'aria-label': t('cat.share'), onclick: () => share(catName(c)) }, icon('share'))));
}

// save / unsave this category on this phone (shown on All Categories under "Saved")
function saveBtn(c) {
  const b = h('button.iconbtn.save', { type: 'button' }, icon('bookmark'));
  const paint = on => { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', t(on ? 'cat.unsave' : 'cat.save')); b.title = t(on ? 'cat.unsave' : 'cat.save'); };
  paint(isSaved(c));
  b.onclick = () => { const on = toggleSaved(c); paint(on); toast(t(on ? 'cat.saved' : 'cat.removed')); };
  return b;
}

// a list of questions in the given categories with "load more"; returns { el, load(q) }
function questionList(ctx, ids, opts = {}) {
  const el = h('div'), more = h('div.center', { style: 'margin:10px 0 14px' });
  let offset = 0, term = '', rows = null, seq = 0;   // seq: a newer search / tab wins, an older late answer is dropped
  async function load(reset) {
    if (reset) { seq++; offset = 0; rows = null; clear(el); clear(more); el.append(...skeletons(2)); }
    const my = seq;
    try {
      const r = await fetchFeed({ tab: opts.tab || 'latest', status: opts.status || '', cat: ids, q: term, offset });
      if (!ctx.alive() || my !== seq) return;
      if (reset) clear(el);
      clear(more);
      if (!r.items.length && reset) {
        el.append(term ? empty('search', t('cat.nores', { q: term })) : empty('inbox', t('cat.empty'), opts.ask || null));
        return;
      }
      if (!rows) { rows = h('div.qrows'); el.append(rows); }
      r.items.forEach(i => rows.append(questionRow(i)));
      offset += r.items.length;
      if (!opts.limit && offset < r.total && r.items.length === PAGE) more.append(h('button.btn.ghost', { type: 'button', onclick: e => { e.target.disabled = true; load(false); } }, t('loadmore')));
    } catch { if (ctx.alive() && my === seq) { clear(el); el.append(errorBox(() => load(true))); } }
  }
  return { el: h('div', el, more), load: (q = term) => { term = q; return load(true); }, set: o => Object.assign(opts, o) };
}

function searchBox(name, onSearch) {
  const input = h('input', { type: 'search', placeholder: t('cat.search', { name }), 'aria-label': t('cat.search', { name }), maxlength: 100, enterkeyhint: 'search' });
  const live = debounce(() => onSearch(input.value.trim()), 350);
  input.addEventListener('input', live);
  return h('form.searchbar', { role: 'search', style: 'margin:12px 0', onsubmit: e => { e.preventDefault(); onSearch(input.value.trim()); } },
    icon('search', 'i'), input, h('button.go', { type: 'submit', 'aria-label': t('search') }, icon('arrowR')));
}

// long single words get a smaller font instead of being cut in the middle
const label = c => { const n = catName(c); return h('b' + (n.split(/\s+/).some(w => w.length > 9) ? '.long' : ''), n); };
const tile = c => h('a.cat-tile', { href: catHref(c) }, h('span.ci', catIcon(c)), label(c));

export default async function category(view, ctx) {
  const g = catGroups().find(c => c.slug === ctx.params.group);
  const sub = ctx.params.sub ? S.cats.find(c => c.slug === ctx.params.sub && c.parent_id === g?.id) : null;
  if (!g || (ctx.params.sub && !sub)) {
    ctx.setTitle(t('cat.notfound'));
    view.append(pageTitle(t('cat.title')), empty('help', t('cat.notfound'), h('a.btn.sm', { href: '/categories' }, t('cats.all'))));
    return;
  }
  const askHref = c => (c ? `/ask?cat=${encodeURIComponent(c.slug)}` : '/ask');
  const askBtn = c => h('a.btn.sm', { href: askHref(c) }, icon('plus'), t('cat.ask'));
  const askPlain = c => h('a.btn.sm', { href: askHref(c) }, t('cat.ask'));   // inside an empty state (its icons are drawn large)

  rememberCat(sub || g);
  if (!sub) {
    // ---- group dashboard
    ctx.setTitle(catName(g), catDesc(g) || t('meta.feed'));
    const subs = subsOf(g), ids = subs.map(c => c.id);
    const trending = questionList(ctx, ids, { tab: 'popular', limit: true });
    const latest = questionList(ctx, ids, { ask: askPlain(null) });
    const results = h('div'), lib = groupLibrary(ctx, g);
    const normal = h('div',
      h('div.section-h', h('h2', t('cat.topics'))), h('nav.cat-grid', { 'aria-label': t('cat.topics') }, subs.map(tile)), lib.el,
      h('div.section-h', h('h2', t('cat.trending'))), trending.el,
      articlesSection(ctx, ids, { limit: 3 }),
      h('div.section-h', h('h2', t('cat.latest')), askBtn(null)), latest.el);
    const found = questionList(ctx, ids);
    view.append(pageTitle(t('cat.title'), true, h('a.iconbtn', { href: '/categories', 'aria-label': t('cats.all') }, icon('grid'))),
      header(g, false), headCredit('group-' + g.slug), searchBox(catName(g), q => {
        clear(results);
        if (!q) { normal.hidden = false; return; }
        normal.hidden = true; const arts = lib.search(q); results.append(...(arts ? [arts] : []), h('div.section-h', h('h2', t('cat.results'))), found.el); found.load(q);
      }), results, normal);
    await Promise.all([trending.load(''), latest.load('')]);
    return;
  }

  // ---- topic page
  ctx.setTitle(catName(sub), `${catName(sub)} · ${catName(g)}`);
  const TABS = [['latest', 'tab.latest'], ['popular', 'tab.popular'], ['unanswered', 'tab.unanswered']];
  let tab = 'latest', term = '';
  const list = questionList(ctx, [sub.id], { ask: askPlain(sub) });
  const tabs = h('div.chips', { role: 'tablist', 'aria-label': t('filter') });
  const paint = () => { clear(tabs); TABS.forEach(([k, lk]) => tabs.append(h('button.chip', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), onclick: () => {
    tab = k; paint(); list.set({ tab: k === 'unanswered' ? 'latest' : k, status: k === 'unanswered' ? 'open' : '' }); list.load(term);
  } }, t(lk)))); };
  const related = subsOf(g).filter(c => c.id !== sub.id), lib = topicLibrary(ctx, g, sub), arts = h('div');
  view.append(pageTitle(catName(g), true, askBtn(sub)), header(sub, true, g), headCredit('cat-' + sub.slug), lib.intro,
    searchBox(catName(sub), q => { term = q; const x = q ? lib.search(q) : null; arts.replaceChildren(...(x ? [x] : [])); lib.el.classList.toggle('lb-off', !!q); list.load(q); }), arts, lib.el,
    h('div.section-h.lb-q', h('h2', t('lb.questions'))), tabs, list.el,
    articlesSection(ctx, [sub.id], { limit: 5, writeCat: sub }),
    related.length ? h('div.section-h', h('h2', t('cat.related')), h('a', { href: catHref(g) }, t('viewall'))) : null,
    related.length ? h('nav.cat-grid.small', { 'aria-label': t('cat.related') }, related.map(tile)) : null);
  paint();
  await list.load('');
}
