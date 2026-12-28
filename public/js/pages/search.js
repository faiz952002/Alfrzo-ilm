import { S, errMsg, catById, catName, catGroups, subsOf, topics } from '../store.js';
import { t, getLang, langName, comma } from '../i18n.js';
import { h, icon, clear, debounce, modal, timeAgo, toast } from '../ui.js';
import { questionCard, skeletons, empty, pageTitle, errorBox, verifiedBadge } from '../components.js';
import { fetchFeed, decorate } from '../data.js';
import { avatarEl } from '../avatar.js';
import { stars } from '../ulama.js';
import { articleCard } from '../articles.js';
import { loadLibrary } from '../library.js';
import { found } from '../catlibrary.js';
import { has021, cities, recent, remember, forget, highlight, attachSuggest, catLabel, catUrl } from '../gsearch.js';
import { INDIA_STATES } from '../i18n.search.js';

// /search - global search (Phase 8, migration 021): scholars, questions and answers, Quran / Hadith references given in
// published answers, articles and topics, with filters, sorting and "show more". Everything comes from the public views
// through the search_* functions (SECURITY INVOKER), so it shows exactly what the public pages show. The page state lives
// in the URL (?q=&tab=&sort=&...); recent searches stay in this browser only. Before 021 the old question search is used.
const TABS = ['all', 'scholars', 'qa', 'refs', 'articles', 'cats'];
const SORTS = { scholars: ['relevant', 'rating', 'answers', 'followers', 'name'], qa: ['relevant', 'newest', 'popular', 'answers'], articles: ['relevant', 'newest', 'popular'] };
const FKEYS = ['sort', 'city', 'state', 'lang', 'avail', 'rating', 'cat', 'status', 'kind'];
const PER = 20;

export default async function search(view, ctx) {
  ctx.setTitle(t('search'), t('meta.feed'));
  const qp = ctx.query;
  const input = h('input', { type: 'search', value: qp.get('q') || '', placeholder: t('feed.search'), 'aria-label': t('feed.search'), maxlength: 100, autofocus: true, enterkeyhint: 'search' });
  const results = h('div.gs-results', { 'aria-live': 'polite' });
  const form = h('form.searchbar', { role: 'search', style: 'margin:0 0 12px', onsubmit: e => { e.preventDefault(); sugg?.close(); onGo(input.value.trim()); } },
    icon('search', 'i'), input, h('button.go', { type: 'submit', 'aria-label': t('search') }, icon('arrowR')));
  view.append(pageTitle(t('search')), form, results);
  let sugg = null, seq = 0, onGo = () => {};

  const v021 = await has021();
  if (!ctx.alive()) return;
  if (!v021) return legacy();

  input.placeholder = t('gs.ph'); input.setAttribute('aria-label', t('gs.ph'));
  const st = { q: input.value.trim(), tab: TABS.includes(qp.get('tab')) ? qp.get('tab') : 'all', f: {} };
  FKEYS.forEach(k => { const v = qp.get(k); if (v) st.f[k] = v; });
  onGo = q => submit(q);
  sugg = attachSuggest(input, { go: q => submit(q) });
  input.addEventListener('input', debounce(() => { const q = input.value.trim(); if (q.length >= 2 && q !== st.q) { st.q = q; run(); } else if (!q && st.q) { st.q = ''; run(); } }, 450));

  function submit(q) { input.value = q; st.q = q; if (q.length >= 2) remember(q); run(); }
  function setUrl() {
    const u = new URLSearchParams();
    if (st.q) u.set('q', st.q);
    if (st.tab !== 'all') u.set('tab', st.tab);
    for (const [k, v] of Object.entries(st.f)) if (v) u.set(k, v);
    const s = u.toString(); history.replaceState(null, '', '/search' + (s ? '?' + s : ''));
  }
  const nf = () => Object.entries(st.f).filter(([k, v]) => v && k !== 'sort').length;

  async function run() {
    const my = ++seq; setUrl(); clear(results);
    // scholars can be discovered by city without any words; every other kind needs 2+ characters
    if (st.q.length < 2 && !(st.tab === 'scholars' && (st.f.city || st.f.state || st.f.lang || st.f.avail))) return start(my);
    results.append(...skeletons(2));
    try {
      if (st.tab === 'all') return await allTab(my);
      if (st.tab === 'cats') return await catsTab(my);
      await listTab(my);
    } catch (e) {
      if (my !== seq || !ctx.alive()) return;
      clear(results); results.append(errorBox(run));
    }
  }

  // ---- nothing typed: recent searches (this browser only) and scholars by city --------------------------------
  async function start(my) {
    const r = recent();
    if (r.length) {
      const box = h('div.card.list.recent');
      const paintR = () => {
        const list = recent(); clear(box);
        if (!list.length) { box.remove(); return; }
        box.append(h('div.gs-rh', h('b.recent-h', t('gs.recent')), h('button.linkbtn.small', { type: 'button', onclick: () => { forget(null); paintR(); } }, t('gs.clear'))),
          ...list.map(x => h('div.li.gs-rec', h('button.grow.gs-rec-go', { type: 'button', onclick: () => submit(x) }, icon('clock', 'l'), h('span.grow', { dir: 'auto' }, x)),
            h('button.icon-btn.gs-rec-x', { type: 'button', 'aria-label': t('gs.remove', { q: x }), onclick: () => { forget(x); paintR(); } }, icon('x')))),
          h('p.small.muted.gs-note', t('gs.recent.note')));
      };
      paintR(); results.append(box);
    } else results.append(empty('search', t('search.hint')));
    const cs = await cities();
    if (!ctx.alive() || my !== seq) return;   // a newer search or tab has the page now
    if (cs.length) results.append(h('div.section-h', h('h2', t('gs.cities'))),
      h('div.gs-wrap.gs-cities', cs.slice(0, 24).map(c => h('button.chip', { type: 'button', onclick: () => { st.tab = 'scholars'; st.f = { city: c.city }; tabsBar(); run(); } },
        icon('pin', 'i'), c.city, c.state ? h('span.muted', ` · ${c.state}`) : null, h('b.gs-n', String(c.scholars))))));
  }

  // ---- the tabs with the number found for each kind -------------------------------------------------------------
  let counts = null;
  const tabsEl = h('div.gs-tabs', { role: 'tablist', 'aria-label': t('gs.tabs') });
  const tabLabel = k => t(k === 'all' ? 'gs.all' : `gs.${k}`);
  function tabsBar() {
    clear(tabsEl);
    TABS.forEach(k => {
      const n = counts && k !== 'all' ? counts[k] : null;
      tabsEl.append(h('button.gs-tab', { type: 'button', role: 'tab', 'aria-selected': String(st.tab === k), 'data-tab': k,
        onclick: () => { if (st.tab === k) return; st.tab = k; for (const f of Object.keys(st.f)) if (!(SORTS[k] || []).includes(st.f.sort) || f !== 'sort') delete st.f[f]; tabsBar(); run(); } },
        tabLabel(k), n != null ? h('span.gs-tn', String(n)) : null));
    });
    tabsEl.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }
  form.after(tabsEl); tabsBar();
  async function loadCounts() {
    if (!st.q || st.q.length < 2) { counts = null; return tabsBar(); }
    const key = st.q; const r = await S.sb.rpc('search_all', { p_q: st.q, p_per: 3 });
    if (r.error) throw r.error;
    if (key !== st.q) return null;
    const d = r.data; counts = { scholars: d.scholars_n, qa: d.questions_n, refs: d.refs_n, articles: d.articles_n, cats: d.categories_n }; tabsBar();
    return d;
  }

  // ---- "All": a few of each kind ----------------------------------------------------------------------------------
  async function allTab(my) {
    const [d, qs] = await Promise.all([loadCounts(), S.sb.rpc('search_questions', { p_q: st.q, p_limit: 5 })]);
    if (my !== seq || !ctx.alive() || !d) return;
    if (qs.error) throw qs.error;
    const qrows = qs.data || [];
    const deco = await decorate(qrows); if (my !== seq || !ctx.alive()) return;
    clear(results);
    // the same words in the Quran's verses (Arabic and translation), on /quran
    results.append(h('a.card.row.gs-quran', { href: `/quran?q=${encodeURIComponent(st.q)}` }, icon('book'), h('span.grow', t('gs.inQuran', { q: st.q })), h('span', '›')));
    // Arabic words: also in the hadith books (their text is Arabic only)
    if (/[\u0621-\u064A]/.test(st.q)) results.append(h('a.card.row.gs-hadith', { href: `/hadith?q=${encodeURIComponent(st.q)}` }, icon('book'), h('span.grow', t('gs.inHadith', { q: st.q })), h('span', '›')));
    const lib = await loadLibrary().then(l => found(l, st.q, 6), () => null); if (my !== seq || !ctx.alive()) return;   // articles of the library
    if (lib) results.append(lib);
    const total = d.scholars_n + d.questions_n + d.refs_n + d.articles_n + d.categories_n;
    if (!total) { if (!lib) results.append(empty('search', t('gs.none'), h('a.btn.sm', { href: '/ask' }, t('home.ask')))); return; }
    const sec = (k, n, els) => n ? [h('div.section-h', h('h2', tabLabel(k)), n > els.length ? h('button.linkbtn', { type: 'button', onclick: () => { st.tab = k; tabsBar(); run(); } }, t('gs.seeall', { n })) : null), ...els] : [];
    results.append(...sec('cats', d.categories_n, [h('div.gs-wrap.gs-catchips', d.categories.map(catChip))]),
      ...sec('scholars', d.scholars_n, d.scholars.map(scholarRow)),
      ...sec('qa', d.questions_n, qrows.map(x => qCard(x, deco))),
      ...sec('refs', d.refs_n, d.refs.map(refRow)),
      ...sec('articles', d.articles_n, d.articles.map(a => articleCard(a))));
    highlight(results, st.q);
  }

  async function catsTab(my) {
    loadCounts().catch(() => {});
    const r = await S.sb.rpc('search_categories', { p_q: st.q, p_limit: 30 });
    if (my !== seq || !ctx.alive()) return;
    if (r.error) throw r.error;
    clear(results);
    if (!r.data.length) { results.append(empty('search', t('gs.none.tab'))); return; }
    results.append(h('div.card.list.gs-catlist', r.data.map(c => h('a.li', { href: catUrl(catById(c.id) || c) }, h('span.l', c.icon || '•'),
      h('span.grow', h('b', { dir: 'auto' }, catName(c)), c.parent_id ? h('span.small.muted', ' · ' + catName(catById(c.parent_id))) : null), icon('chev')))));
    highlight(results, st.q);
  }

  // ---- one kind, with filters, sorting and "show more" ---------------------------------------------------------
  const FN = { scholars: 'search_scholars', qa: 'search_questions', refs: 'search_refs', articles: 'search_articles' };
  function args(offset) {
    const f = st.f, a = { p_limit: PER, p_offset: offset };
    const q = st.q.length >= 2 ? st.q : null;
    if (st.tab === 'scholars') Object.assign(a, { p_q: q, p_city: f.city || null, p_state: f.state || null, p_lang: f.lang || null,
      p_available: f.avail === '1' ? true : null, p_min_rating: f.rating ? Number(f.rating) : null, p_sort: f.sort || 'relevant' });
    else if (st.tab === 'qa') Object.assign(a, { p_q: q, p_category: f.cat ? Number(f.cat) : null, p_status: f.status || null, p_lang: f.lang || null, p_sort: f.sort || 'relevant' });
    else if (st.tab === 'refs') Object.assign(a, { p_q: q, p_kind: f.kind || null });
    else Object.assign(a, { p_q: q, p_category: f.cat ? Number(f.cat) : null, p_lang: f.lang || null, p_sort: f.sort || 'relevant' });
    return a;
  }
  async function listTab(my) {
    loadCounts().catch(() => {});
    const tab = st.tab, list = h('div.gs-list');
    let offset = 0, total = 0;
    const more = h('button.btn.ghost.gs-more', { type: 'button', hidden: true, onclick: () => page().catch(e => { if (my === seq && ctx.alive()) { more.disabled = false; toast(errMsg(e), true); } }) }, t('gs.more'));
    const countEl = h('span.muted.small');
    async function page() {
      more.disabled = true;
      const r = await S.sb.rpc(FN[tab], args(offset));
      if (my !== seq || !ctx.alive()) return false;
      if (r.error) throw r.error;
      const rows = r.data || [];
      total = rows.length ? Number(rows[0].total) : offset ? total : 0;
      const deco = tab === 'qa' ? await decorate(rows) : null;
      if (my !== seq || !ctx.alive()) return false;
      const els = rows.map(x => tab === 'scholars' ? scholarRow(x) : tab === 'qa' ? qCard(x, deco) : tab === 'refs' ? refRow(x) : articleCard(x));
      list.append(...els);
      if (st.q) els.forEach(el => highlight(el, st.q));
      offset += rows.length;
      more.hidden = offset >= total || offset >= 1000 || !rows.length; more.disabled = false;
      countEl.textContent = t('gs.count', { n: total });
      return true;
    }
    const ok = await page();
    if (!ok) return;
    clear(results);
    results.append(toolbar(countEl));
    const lib = tab === 'articles' ? await loadLibrary().then(l => found(l, st.q), () => null) : null; if (my !== seq || !ctx.alive()) return;
    if (lib) results.append(lib);
    if (!total && lib) return;
    if (!total) results.append(empty('search', t('gs.none.tab'), nf() ? h('button.btn.sm.ghost', { type: 'button', onclick: () => { st.f = {}; run(); } }, t('gs.reset')) : null));
    else results.append(...[tab === 'refs' ? h('p.small.muted.gs-note', t('gs.refs.note')) : null, list, more].filter(Boolean));
  }

  function toolbar(countEl) {
    const tab = st.tab, bar = h('div.gs-bar', countEl);
    if (SORTS[tab]) bar.append(h('label.gs-sort', h('span.sr-only', t('gs.sort')), h('select.chip-sel', { 'aria-label': t('gs.sort'), onchange: e => { st.f.sort = e.target.value; run(); } },
      SORTS[tab].map(s => h('option', { value: s, selected: (st.f.sort || 'relevant') === s }, t(`gs.sort.${s}`))))));
    if (tab === 'refs') bar.append(h('div.chips.gs-kind', ['', 'quran', 'hadith'].map(k => h('button.chip', { type: 'button', 'aria-pressed': String((st.f.kind || '') === k),
      onclick: () => { st.f.kind = k; run(); } }, k ? t(`gs.${k}`) : t('gs.all')))));
    else { const n = nf(); bar.append(h('button.btn.sm.ghost.gs-fbtn', { type: 'button', 'aria-haspopup': 'dialog', onclick: filters }, icon('settings'), t('gs.filters'), n ? h('span.gs-tn', String(n)) : null)); }
    return bar;
  }

  // ---- filters (bottom sheet on phones) -------------------------------------------------------------------------
  function filters() {
    const tab = st.tab, f = { ...st.f };
    const sel = (key, label, opts) => h('label.gs-f', h('span', label), h('select', { onchange: e => { f[key] = e.target.value; } },
      h('option', { value: '' }, t('gs.f.any')), opts.map(([v, l]) => h('option', { value: v, selected: String(f[key] || '') === String(v) }, l))));
    const catOpts = () => catGroups().length
      ? catGroups().flatMap(g => [[g.id, catName(g)], ...subsOf(g).map(c => [c.id, '— ' + catName(c)])])
      : topics().map(c => [c.id, catName(c)]);
    const langs = [['hi', 'हिन्दी'], ['en', 'English'], ['ur', 'اردو']];
    modal((sheet, close) => {
      const body = [];
      if (tab === 'scholars') {
        const cityIn = h('input', { type: 'text', value: f.city || '', maxlength: 60, list: 'gs-city-list', autocomplete: 'off', oninput: e => { f.city = e.target.value.trim(); } });
        const dl = h('datalist', { id: 'gs-city-list' });
        cities().then(cs => dl.append(...cs.map(c => h('option', { value: c.city }))));
        body.push(h('label.gs-f', h('span', t('gs.f.city')), cityIn, dl),
          sel('state', t('gs.f.state'), INDIA_STATES.map(s => [s, s])),
          sel('lang', t('gs.f.lang'), ['Urdu', 'Hindi', 'English', 'Arabic'].map(s => [s, s])),
          sel('rating', t('gs.f.rating'), [['4.5', '4.5+ ★'], ['4', '4+ ★'], ['3', '3+ ★']]),
          h('label.gs-f.gs-check', h('input', { type: 'checkbox', checked: f.avail === '1', onchange: e => { f.avail = e.target.checked ? '1' : ''; } }), h('span', t('gs.f.avail'))));
      } else if (tab === 'qa') {
        body.push(sel('cat', t('gs.f.cat'), catOpts()), sel('status', t('gs.f.status'), [['answered', t('gs.st.answered')], ['open', t('gs.st.open')]]), sel('lang', t('gs.f.lang'), langs));
      } else {
        body.push(sel('cat', t('gs.f.cat'), catOpts()), sel('lang', t('gs.f.lang'), langs.slice(0, 2)));
      }
      sheet.append(h('div.gs-sheet', h('h2', t('gs.filters')), ...body,
        h('div.row.gs-sheet-acts', h('button.btn.ghost', { type: 'button', onclick: () => { st.f = f.sort ? { sort: f.sort } : {}; close(); run(); } }, t('gs.reset')),
          h('button.btn', { type: 'button', onclick: () => { st.f = Object.fromEntries(Object.entries(f).filter(([, v]) => v)); close(); run(); } }, t('gs.apply')))));
    });
  }

  // ---- result rows -----------------------------------------------------------------------------------------------
  function qCard(x, deco) {
    const card = questionCard(x, deco || {});
    if (x.answer_excerpt) card.querySelector('h3')?.after(h('div.small.gs-ex', { dir: 'auto' }, h('b', t('gs.inanswer'), ' '), x.answer_excerpt));
    return card;
  }
  function scholarRow(s) {
    const place = [s.city, s.state].filter(Boolean).join(', ');
    return h('a.card.gs-sch', { href: `/scholar/${s.id}`, 'data-kind': 'scholar' }, h('div.ul-av', avatarEl(s), s.available_now ? h('i.ul-dot', { 'aria-hidden': 'true' }) : null),
      h('div.grow', h('div.gs-sname', h('span', { dir: 'auto' }, s.display_name), ' ', verifiedBadge()),
        s.reviews_count != null ? stars(s.rating_avg, s.reviews_count) : null,
        h('div.small.muted', { dir: 'auto' }, s.specialties?.length ? s.specialties.join(' · ') : s.qualifications || ''),
        h('div.small.gs-facts', place ? h('span.gs-city', icon('pin', 'i'), place) : null,
          s.languages?.length ? h('span', icon('globe', 'i'), s.languages.map(langName).join(comma())) : null,
          h('span', `${s.answers_count} ${t('answers')}`))), icon('chev'));
  }
  function refRow(x) {
    return h('a.card.gs-ref', { href: `/q/${x.question_id}`, 'data-kind': 'ref' },
      h('div.meta', x.category_id ? h('span', catLabel(x.category_id)) : null, h('span', timeAgo(x.created_at, getLang()))),
      h('h3', { dir: 'auto' }, x.question_title),
      x.quran_refs ? h('div.gs-refl', h('span.gs-badge.quran', icon('quran', 'i'), t('gs.quran')), h('span', { dir: 'auto' }, x.quran_refs)) : null,
      x.hadith_refs ? h('div.gs-refl', h('span.gs-badge.hadith', icon('book', 'i'), t('gs.hadith')), h('span', { dir: 'auto' }, x.hadith_refs)) : null,
      x.scholar_name ? h('div.small.muted', t('gs.by', { name: x.scholar_name })) : null);
  }
  function catChip(c) { return h('a.chip', { href: catUrl(catById(c.id) || c) }, c.icon ? `${c.icon} ` : '', catName(c)); }

  run();

  // ---- before migration 021: the previous question search, unchanged ---------------------------------------------
  function legacy() {
    const live = debounce(() => old(false), 350);
    input.addEventListener('input', live);
    onGo = q => { input.value = q; old(true); };
    sugg = attachSuggest(input, { go: onGo });
    async function old(save) {
      const q = input.value.trim();
      history.replaceState(null, '', q ? `/search?q=${encodeURIComponent(q)}` : '/search');
      clear(results);
      if (!q) {
        const r = recent();
        if (r.length) results.append(h('div.card.list.recent', h('b.recent-h', t('search.recent')), ...r.map(x => h('button.li', { type: 'button', onclick: () => { input.value = x; old(false); } }, icon('clock', 'l'), h('span.grow', x)))));
        else results.append(empty('search', t('search.hint')));
        return;
      }
      if (save) remember(q);
      results.append(...skeletons(2));
      try {
        const r = await fetchFeed({ q, tab: 'popular' });
        if (!ctx.alive() || input.value.trim() !== q) return;
        clear(results);
        if (!r.items.length) { results.append(empty('search', t('search.none'), h('a.btn.sm', { href: '/ask' }, t('home.ask')))); return; }
        const deco = await decorate(r.items); if (!ctx.alive() || input.value.trim() !== q) return;
        results.append(h('p.muted.small', t('search.count', { n: r.total })), ...r.items.map(i => questionCard(i, deco)));
      } catch { if (ctx.alive()) { clear(results); results.append(errorBox(() => old(false))); } }
    }
    old(false);
  }
}
