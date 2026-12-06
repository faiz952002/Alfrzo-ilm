import { S, catName, catGroups, subsOf, catHref, topics, groupOf } from '../store.js';
import { t } from '../i18n.js';
import '../i18n.cats.js';
import { h, icon } from '../ui.js';
import { pageTitle, catTile, catIcon } from '../components.js';
import { recentCats, savedCats, clearRecent } from '../catprefs.js';

// All Categories (design/categories-mockup.png): one coloured panel per group with its first 10 topics; every tile
// opens its own page. Before migration 016 (no groups) the plain list of categories is shown as before.
export default async function categories(view, ctx) {
  ctx.setTitle(t('cats.all'), t('meta.feed'));
  const groups = catGroups();
  if (!groups.length) { view.append(pageTitle(t('cat.title')), h('div.tiles.v2', S.cats.map(catTile))); return; }
  const n = topics().length;
  const label = c => { const s = catName(c); return h('b' + (s.split(/\s+/).some(w => w.length > 9) ? '.long' : ''), s); };   // long words: smaller, never cut
  const tile = c => h('a.cat-tile', { href: catHref(c) }, h('span.ci', catIcon(c)), label(c));
  const panel = (g, list) => h(`section.cat-panel.${g?.color || 'sky'}`,
    h('div.cp-head', g ? h('a.cp-name', { href: catHref(g) }, h('span.ci', catIcon(g)), h('h2', catName(g))) : h('span.cp-name', h('h2', t('cats.other'))),
      g ? h('a.cp-all', { href: catHref(g) }, t('viewall'), ' ', icon('arrowRs')) : null),
    h('div.cat-grid', (g ? list.slice(0, 10) : list).map(tile)));
  const loose = topics().filter(c => !c.parent_id);
  // saved and recently viewed categories (this phone only); a row only when it has something
  const mine = (cls, title, list, extra) => list.length ? h(`section.cat-mine.${cls}`, h('div.cp-head', h('h2', title), extra || null),
    h('nav.cat-strip', { 'aria-label': title }, list.map(c => { const e = tile(c); e.classList.add((groupOf(c) || c).color || 'blue'); return e; }))) : null;
  const recentRow = mine('recent', t('cats.recent'), recentCats(), h('button.linkbtn', { type: 'button', onclick: () => { clearRecent(); recentRow.remove(); } }, t('cats.clear')));
  view.append(pageTitle(t('cats.all')),
    mine('saved', t('cats.saved'), savedCats()) || '', recentRow || '',
    h('div.cats-bar', h('span.ci', icon('grid')), h('div.grow', h('b', t('cats.all')), ' ', h('small', `(${t('cats.count', { n })})`)), h('em', t('cats.tag'))),
    h('div.cat-panels', groups.map(g => panel(g, subsOf(g))), loose.length ? panel(null, loose) : null));
}
