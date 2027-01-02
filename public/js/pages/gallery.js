// /wallpapers, /wallpapers/c/:cat, /wallpapers/w/:id - the photo wallpaper gallery.
// Real photographs with a free licence (Wikimedia Commons: CC0, public domain, CC BY, CC BY-SA), each shown with its
// photographer, licence and source. Thumbnails first; the full picture only on the preview page or when saved.
import { sponsorCard } from '../sponsor.js';
import { t } from '../i18n.js';
import '../i18n.wallpapers.js';
import { S } from '../store.js';
import { h, icon, toast, clear, debounce } from '../ui.js';
import { pageTitle, empty, errorBox } from '../components.js';
import { wallLook, lookClass, wallHead } from '../artlook.js';
import { loadGallery, catName, photoName, catBlurb, latest, popular, mostDownloaded, inCat, search, daily, related, recentIds, addRecent, favourites, setFavourite, countView, countDownload, sizeLabel } from '../wpdata.js';

const STEP = 12;
const thumbImg = (w, eager = false) => h('img', { src: w.thumb, alt: photoName(w), width: 480, height: Math.round(480 * w.h / w.w), loading: eager ? 'eager' : 'lazy', decoding: 'async', onload: e => e.target.classList.add('loaded'), onerror: e => e.target.classList.add('loaded') });
const glass = (cat, id) => lookClass(wallLook(cat, id));   // glass in the colours of the category; the photo itself stays clear
const card = (w, g, cls = '') => h('a.wpg-card' + glass(w.cat, w.id) + cls, { href: `/wallpapers/w/${w.id}`, 'data-id': w.id, style: `--acc:${g.catOf(w.cat)?.accent || '#0a5c47'}` },
  h('div.wpg-img', thumbImg(w)), h('span.wpg-cap', photoName(w)));
const skel = n => h('div.wpg-grid', ...Array.from({ length: n }, () => h('div.wpg-card.wpg-skel', h('div.wpg-img'))));

// remember where the list was, so coming back from a photo lands at the same place with the same number shown
const POS = 'az.wp.pos';
const savePos = (key, n) => { try { sessionStorage.setItem(POS, JSON.stringify({ key, n, y: scrollY })); } catch { /* fine */ } };
const takePos = key => { try { const p = JSON.parse(sessionStorage.getItem(POS)); if (p?.key === key) return p; } catch { /* fine */ } return null; };

/** A list that shows STEP more photos whenever its end comes into view. */
function growingList(list, g, key, layout = 'grid', ctx) {
  const box = h(`div.wpg-grid.wpg-l-${layout}`);
  const back = takePos(key);
  let shown = 0;
  const more = (n = STEP) => { list.slice(shown, shown + n).forEach((w, i) => box.append(card(w, g, layout === 'feature' && shown + i === 0 ? '.wpg-big' : ''))); shown = Math.min(list.length, shown + n); end.hidden = shown >= list.length; };
  const end = h('div.wpg-more', { 'aria-hidden': 'true' }, h('div.wpg-skel.wpg-dot'));
  box.addEventListener('click', e => { if (e.target.closest('a.wpg-card')) savePos(key, shown); });
  more(back ? Math.max(STEP, back.n) : STEP);
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { if (es.some(x => x.isIntersecting) && shown < list.length) more(); }, { rootMargin: '600px' }) : null;
  if (io) { io.observe(end); ctx.cleanup(() => io.disconnect()); } else end.append(h('button.btn.ghost.sm', { type: 'button', onclick: () => more() }, t('wpg.more')));
  if (back) requestAnimationFrame(() => scrollTo(0, back.y));
  return h('div', box, end);
}

const put = (el, x) => { if (x) el.append(x); };
const row = (title, list, g, href, cls = '') => list.length ? h('section.wpg-sec', wallHead(title, href ? h('a.small', { href }, t('wpg.all'), icon('chev')) : null),
  h('div.wpg-row' + cls, ...list.map(w => card(w, g)))) : null;

function catCard(c, g) {
  const list = inCat(g, c.slug), cover = list.find(w => w.featured) || list[0];
  return h('a.wpg-cat' + glass(c.slug), { href: `/wallpapers/c/${c.slug}`, style: `--acc:${c.accent}`, 'data-cat': c.slug },
    cover ? h('img', { src: cover.thumb, alt: '', loading: 'lazy', decoding: 'async', width: 480, height: 853 }) : h('div.wpg-ph', icon('image')),
    h('span.wpg-cat-t', h('b', catName(c)), h('small', t('wpg.count', { n: list.length }))));
}

// ---------------- home ----------------
async function home(view, ctx, g) {
  const q = (ctx.query.get('q') || '').trim(), tab = ctx.query.get('tab') || '', cat = ctx.query.get('cat') || '';
  const input = h('input.input.wpg-q', { type: 'search', value: q, placeholder: t('wpg.search'), 'aria-label': t('wpg.search'), enterkeyhint: 'search' });
  const go = (params, replace = true) => { const u = new URLSearchParams(params); for (const [k, v] of [...u]) if (!v) u.delete(k); const s = u.toString(); S.go('/wallpapers' + (s ? '?' + s : ''), replace); };
  input.addEventListener('input', debounce(() => go({ q: input.value.trim(), cat }), 350));
  const chips = h('div.chips.wpg-chips', { role: 'group', 'aria-label': t('wpg.cats') },
    h('button.chip', { type: 'button', 'aria-pressed': String(!cat && !tab), onclick: () => go({ q }) }, t('wpg.allCats')),
    h('button.chip', { type: 'button', 'aria-pressed': String(tab === 'favorites'), onclick: () => go({ tab: 'favorites' }) }, icon('heart'), t('wpg.favs')),
    h('button.chip', { type: 'button', 'aria-pressed': String(tab === 'recent'), onclick: () => go({ tab: 'recent' }) }, icon('clock'), t('wpg.recent')),
    ...g.cats.map(c => h('button.chip', { type: 'button', 'data-cat': c.slug, 'aria-pressed': String(cat === c.slug), onclick: () => go({ q, cat: c.slug }) }, catName(c))));
  const top = h('div.wpg-top', pageTitle(t('wpg.title')), h('p.muted', t('wpg.intro')), h('div.wpg-search', icon('search'), input), chips);
  view.append(top);

  // search and filters: one list
  if (q || cat || tab) {
    let list, title;
    if (tab === 'favorites') { const f = await favourites(); list = [...f].map(id => g.byId.get(id)).filter(Boolean); title = t('wpg.favs'); }
    else if (tab === 'recent') { list = recentIds().map(id => g.byId.get(id)).filter(Boolean); title = t('wpg.recent'); }
    else { list = q ? search(g, q) : g.items; if (cat) list = list.filter(w => w.cat === cat); title = q ? t('wpg.results', { n: list.length, q }) : catName(g.catOf(cat)); }
    if (!ctx.alive()) return;
    view.append(h('div.wpg-ltitle', wallHead(title)));
    if (!list.length) view.append(empty(tab === 'favorites' ? 'heart' : 'search', tab === 'favorites' ? t('wpg.noFavs') : tab === 'recent' ? t('wpg.noRecent') : t('wpg.none')));
    else view.append(growingList(list, g, location.pathname + location.search, 'grid', ctx));
    return;
  }

  const d = daily(g);
  if (d) view.append(h('a.wpg-daily' + glass(d.cat, d.id), { href: `/wallpapers/w/${d.id}`, 'data-id': d.id },
    h('img', { src: d.thumb, alt: photoName(d), width: 480, height: 853, fetchpriority: 'high', decoding: 'async' }),
    h('div.wpg-daily-t', h('small', icon('sun'), t('wpg.daily')), h('b', photoName(d)), h('span', catName(g.catOf(d.cat))))));

  const feat = g.items.filter(w => w.featured);
  put(view, row(t('wpg.featured'), feat.slice(0, 12), g, null, '.wpg-row-tall'));
  view.append(h('section.wpg-sec', wallHead(t('wpg.cats')), h('div.wpg-cats', ...g.cats.map(c => catCard(c, g)))));
  const rec = recentIds().map(id => g.byId.get(id)).filter(Boolean);
  put(view, row(t('wpg.recent'), rec.slice(0, 10), g, '/wallpapers?tab=recent'));
  put(view, row(t('wpg.latest'), latest(g).slice(0, 10), g, null));
  if (g.items.some(w => w.views)) put(view, row(t('wpg.popular'), popular(g).slice(0, 10), g, null));
  if (g.items.some(w => w.downloads)) put(view, row(t('wpg.downloaded'), mostDownloaded(g).slice(0, 10), g, null));
  const f = await favourites();
  if (!ctx.alive()) return;
  const favs = [...f].map(id => g.byId.get(id)).filter(Boolean);
  if (favs.length) put(view, row(t('wpg.favs'), favs.slice(0, 10), g, '/wallpapers?tab=favorites'));
  view.append(h('a.wpg-make', { href: '/wallpapers/make' }, icon('image'), h('div', h('b', t('wpg.make')), h('small', t('wpg.makeHint'))), icon('chev')));
  put(view, sponsorCard());
  view.append(h('p.small.muted.wpg-note', t('wpg.licNote')));
}

// ---------------- one category ----------------
async function category(view, ctx, g, slug) {
  const c = g.catOf(slug);
  if (!c) { view.append(pageTitle(t('wpg.title')), empty('image', t('wpg.noCat'), h('a.btn.ghost.sm', { href: '/wallpapers' }, t('wpg.back')))); return; }
  ctx.setTitle(catName(c) + ' · ' + t('wpg.title'), catBlurb(c) || t('wpg.intro'));
  const list = inCat(g, slug);
  const cover = list.find(w => w.featured) || list[0];
  view.append(h(`header.wpg-hero.wpg-h-${c.layout}${glass(slug)}`, { style: `--acc:${c.accent}` },
    cover ? h('img', { src: cover.thumb, alt: '', decoding: 'async', width: 480, height: 853 }) : null,
    h('div.wpg-hero-t', h('a.wpg-crumb', { href: '/wallpapers' }, icon('arrowL'), t('wpg.title')), h('h1', catName(c)), c.blurb ? h('p', catBlurb(c)) : null, h('small', t('wpg.count', { n: list.length })))));
  if (!list.length) { view.append(h('div.wpg-empty', { style: `--acc:${c.accent}` }, icon('image'), h('p', t('wpg.soon')))); return; }
  view.append(growingList(list, g, location.pathname, c.layout, ctx));
}

// ---------------- one photo ----------------
async function photo(view, ctx, g, id) {
  const w = g.byId.get(id);
  if (!w) { view.append(pageTitle(t('wpg.title')), empty('image', t('wpg.gone'), h('a.btn.ghost.sm', { href: '/wallpapers' }, t('wpg.back')))); return; }
  const c = g.catOf(w.cat);
  const name = photoName(w);
  ctx.setTitle(name + ' · ' + t('wpg.title'), `${catName(c)} · ${sizeLabel(w)}`);
  addRecent(w.id); countView(w.id);
  const full = h('img.wpg-full', { src: w.thumb, alt: name, width: w.w, height: w.h, decoding: 'async' });
  // the thumbnail shows at once; the full picture replaces it when it has arrived
  const big = new Image(); big.decoding = 'async'; big.onload = () => { if (ctx.alive()) { full.src = w.full; full.classList.add('sharp'); } }; big.src = w.full;
  const fileName = `alfrzo-ilm-${w.cat}-${String(w.id).slice(-8)}.${/\.png(\?|$)/.test(w.full) ? 'png' : /\.jpe?g(\?|$)/.test(w.full) ? 'jpg' : 'webp'}`;
  const getBlob = async () => { const r = await fetch(w.full); if (!r.ok) throw new Error('download ' + r.status); return r.blob(); };
  const download = h('button.btn', { type: 'button', onclick: async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const url = URL.createObjectURL(await getBlob());
      const a = h('a', { href: url, download: fileName }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15_000);
      countDownload(w.id); toast(t('wpg.saved'));
    } catch { toast(t('wpg.fail'), true); } finally { b.disabled = false; }
  } }, icon('download'), t('wpg.download'));
  const shareFile = async () => { const bl = await getBlob(); return new File([bl], fileName, { type: bl.type || 'image/webp' }); };
  const share = h('button.btn.ghost', { type: 'button', onclick: async () => {
    const link = `${location.origin}/wallpapers/w/${w.id}`;
    try {
      if (navigator.canShare) { const f = await shareFile(); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name, text: link }); return; } }
      if (navigator.share) { await navigator.share({ title: name, url: link }); return; }
      await navigator.clipboard.writeText(link); toast(t('wpg.copied'));
    } catch (e) { if (e?.name !== 'AbortError') toast(t('wpg.noShare'), true); }
  } }, icon('share'), t('wpg.share'));
  const favBtn = h('button.btn.ghost.wpg-fav', { type: 'button', 'aria-pressed': 'false', onclick: async () => {
    const on = favBtn.getAttribute('aria-pressed') !== 'true';
    try { await setFavourite(w.id, on); favBtn.setAttribute('aria-pressed', String(on)); favLbl.textContent = on ? t('wpg.faved') : t('wpg.fav'); toast(on ? t('wpg.faved') : t('wpg.unfaved')); }
    catch { toast(t('wpg.fail'), true); }
  } }, icon('heart'));
  const favLbl = h('span', t('wpg.fav')); favBtn.append(favLbl);
  favourites().then(f => { if (f.has(w.id)) { favBtn.setAttribute('aria-pressed', 'true'); favLbl.textContent = t('wpg.faved'); } }).catch(() => {});
  // A web page cannot change the phone's wallpaper itself. On phones the share sheet offers "Set as wallpaper" /
  // "Use as" for a picture; otherwise the picture is saved with a short how-to.
  const setAs = h('button.btn.ghost', { type: 'button', onclick: async () => {
    try {
      if (navigator.canShare && /Android|iPhone|iPad/i.test(navigator.userAgent)) { const f = await shareFile(); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; } }
    } catch (e) { if (e?.name === 'AbortError') return; }
    download.click(); toast(t('wpg.setHow'));
  } }, icon('phone'), t('wpg.set'));

  const credit = h('div.wpg-credit',
    h('p', h('b', t('wpg.photoBy')), ' ', w.by || t('wpg.unknown')),
    h('p', h('b', t('wpg.licence')), ' ', /^https:\/\//.test(w.licUrl) ? h('a', { href: w.licUrl, target: '_blank', rel: 'noopener license' }, w.lic) : w.lic),
    /^https:\/\//.test(w.src) ? h('p', h('b', t('wpg.source')), ' ', h('a', { href: w.src, target: '_blank', rel: 'noopener' }, new URL(w.src).hostname)) : null,   // links only to https pages
    w.attr ? h('p.small', w.attr) : null,
    h('p.small.muted', t('wpg.cropNote')));
  view.append(
    h('div.wpg-prev', { style: `--acc:${c?.accent || '#0a5c47'}` },
      h('a.wpg-crumb', { href: c ? `/wallpapers/c/${c.slug}` : '/wallpapers', onclick: e => { if (history.length > 1 && document.referrer.startsWith(location.origin)) { e.preventDefault(); history.back(); } } }, icon('arrowL'), catName(c) || t('wpg.title')),
      h('div.wpg-stage' + glass(w.cat, w.id), full),
      h('div.wpg-info' + glass(w.cat, w.id),
        h('h1', name),
        h('p.wpg-meta', h('a.lb-cat', { href: `/wallpapers/c/${w.cat}` }, icon('image'), catName(c)), h('span.wpg-size', sizeLabel(w))),
        w.desc ? h('p.wpg-desc', w.desc) : null,
        h('div.wpg-act', download, share, favBtn, setAs),
        credit)));
  const rel = related(g, w, 10);
  if (rel.length) view.append(h('section.wpg-sec', wallHead(t('wpg.related')), h('div.wpg-grid', ...rel.map(x => card(x, g)))));
}

export default async function gallery(view, ctx) {
  ctx.setTitle(t('wpg.title'), t('wpg.intro'));
  const holder = h('div.wpg', skel(6));
  view.append(holder);
  let g;
  try { g = await loadGallery(); } catch (e) { console.error(e); if (ctx.alive()) clear(holder).append(errorBox(() => S.go(location.pathname + location.search, true))); return; }
  if (!ctx.alive()) return;
  clear(holder);
  const p = location.pathname.replace(/\/+$/, '');
  const m = p.match(/^\/wallpapers\/(c|w)\/([^/]+)$/);
  if (m?.[1] === 'c') await category(holder, ctx, g, decodeURIComponent(m[2]));
  else if (m?.[1] === 'w') await photo(holder, ctx, g, decodeURIComponent(m[2]));
  else await home(holder, ctx, g);
}
