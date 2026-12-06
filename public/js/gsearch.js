import { S, catById, catName, catHref } from './store.js';
import { t } from './i18n.js';
import './i18n.search.js';
import { h, icon } from './ui.js';

// Global search helpers (Phase 8, migration 021). Before 021 the database has no search functions: has021() is false
// and the pages keep their old search. Recent searches stay in this browser only (never sent anywhere).
let probe = null;
export function has021() {
  probe ??= S.sb.rpc('scholar_cities').then(r => !r.error || !/does not exist|schema cache|PGRST202|404/.test(`${r.error.message} ${r.error.code}`), () => false);
  return probe;
}
export const cities = () => S.sb.rpc('scholar_cities').then(r => r.data || [], () => []);

const HKEY = 'askdeen.recent';
export const recent = () => { try { const v = JSON.parse(localStorage.getItem(HKEY) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 8) : []; } catch { return []; } };
export const remember = q => { try { localStorage.setItem(HKEY, JSON.stringify([q, ...recent().filter(x => x !== q)].slice(0, 8))); } catch {} };
export const forget = q => { try { localStorage.setItem(HKEY, JSON.stringify(q == null ? [] : recent().filter(x => x !== q))); } catch {} };

// mark the searched words inside an element's text (any script; case-insensitive; never inside links' href etc.)
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function highlight(root, q) {
  const words = [...new Set(String(q || '').trim().split(/\s+/).filter(w => w.length >= 2))].slice(0, 6);
  if (!words.length || !root) return;
  const re = new RegExp(`(${words.map(esc).join('|')})`, 'giu');
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement?.closest('mark,script,style,button,select,option,textarea,input') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) {
    re.lastIndex = 0;
    if (!re.test(n.nodeValue)) continue;
    const parts = n.nodeValue.split(re);
    n.replaceWith(...parts.map((p, i) => i % 2 ? h('mark.gs-hit', p) : document.createTextNode(p)));
  }
}

export const catLabel = id => { const c = catById(id); return c ? `${c.icon || ''} ${catName(c)}`.trim() : ''; };
export const catUrl = c => catHref(c);

// ---- suggestions under a search box (combobox + listbox, keyboard and screen reader friendly) ------------------
// opts.go(q) runs a full search. Suggestions need 021; recent searches work without it.
let uid = 0;
export function attachSuggest(input, opts) {
  const id = `gs-list-${++uid}`;
  const box = h('div.gs-sugg', { id, role: 'listbox', hidden: true, 'aria-label': t('gs.typing') });
  const host = input.closest('form') || input.parentElement;
  host.classList.add('gs-host'); host.append(box);
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-controls', id); input.setAttribute('aria-expanded', 'false');
  input.setAttribute('autocomplete', 'off');
  let items = [], active = -1, seq = 0, timer = null, ok = null;
  const close = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const open = () => { if (!items.length) return close(); box.hidden = false; input.setAttribute('aria-expanded', 'true'); };
  const mark = i => {
    active = i;
    items.forEach((el, k) => el.setAttribute('aria-selected', String(k === i)));
    if (i >= 0) { input.setAttribute('aria-activedescendant', items[i].id); items[i].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const option = (label, sub, ic, act, extra = {}) => {
    const el = h('div.gs-opt', { role: 'option', id: `${id}-${items.length}`, 'aria-selected': 'false', ...extra,
      onmousedown: e => e.preventDefault(), onclick: () => { close(); act(); } },
      icon(ic, 'l'), h('span.gs-opt-t', h('span.one', { dir: 'auto' }, label), sub ? h('span.small.muted.one', { dir: 'auto' }, sub) : null));
    items.push(el); return el;
  };
  const group = (title, els) => els.length ? [h('div.gs-gh', { role: 'presentation' }, title), ...els] : [];
  const paint = parts => { box.replaceChildren(...parts.flat()); open(); mark(-1); };

  function showRecent() {
    items = [];
    const r = recent();
    if (!r.length) return close();
    paint(group(t('gs.recent'), r.map(q => option(q, '', 'clock', () => { input.value = q; opts.go(q); }, { 'data-recent': q }))));
  }
  async function suggest(q) {
    const my = ++seq;
    ok ??= await has021();
    if (!ok) return close();
    const r = await S.sb.rpc('search_all', { p_q: q, p_per: 4 });
    if (my !== seq || document.activeElement !== input || input.value.trim() !== q) return;
    items = [];
    const d = r.data || {};
    const parts = [option(t('gs.for', { q }), '', 'search', () => opts.go(q), { 'data-go': '' })];
    parts.push(...group(t('gs.scholars'), (d.scholars || []).map(s => option(s.display_name, [s.city, (s.specialties || []).join(' · ')].filter(Boolean).join(' · '), 'scholar',
      () => S.go(`/scholar/${s.id}`), { 'data-kind': 'scholar' }))));
    parts.push(...group(t('gs.cats'), (d.categories || []).map(c => option(`${c.icon || ''} ${catName(c)}`.trim(), '', 'grid', () => S.go(catUrl(catById(c.id) || c)), { 'data-kind': 'category' }))));
    parts.push(...group(t('gs.qa'), (d.questions || []).map(x => option(x.title, catLabel(x.category_id), 'qa', () => S.go(`/q/${x.id}`), { 'data-kind': 'question' }))));
    parts.push(...group(t('gs.articles'), (d.articles || []).map(a => option(a.title, a.author_name || '', 'book', () => S.go(`/articles/${a.id}`), { 'data-kind': 'article' }))));
    paint(parts);
    highlight(box, q);
  }
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { seq++; return q ? close() : showRecent(); }
    timer = setTimeout(() => suggest(q).catch(() => close()), 220);
  });
  input.addEventListener('focus', () => { if (!input.value.trim()) showRecent(); });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', e => {
    if (box.hidden) { if (e.key === 'ArrowDown') { input.value.trim().length >= 2 ? suggest(input.value.trim()) : showRecent(); e.preventDefault(); } return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(Math.min(items.length - 1, active + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(-1, active - 1)); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); items[active].click(); }
  });
  return { close };
}
