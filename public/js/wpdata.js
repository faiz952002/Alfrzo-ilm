// Photo wallpapers: where the list comes from, favourites, recently viewed, and the two counters.
// The list is read from Supabase (migration 031: wallpaper_categories, wallpapers). Before 031 is applied, or when the
// database cannot be reached, the same published photos are read from /data/wallpapers.json, which is shipped with the
// site, so the gallery always works. Every photo carries its source, photographer and licence.
// The large second set (/data/wallpapers-more.json, a short form written by tools/wallpapers/build_more.py) is always
// read from the site and added to either list; a database row with the same id wins. Its photos are not in the database,
// so their favourites stay on this device and their views and downloads are not counted.
import { S } from './store.js';
import { t, getLang } from './i18n.js';

let cache = null, fromDb = false;
const LS = { fav: 'az.wp.fav', recent: 'az.wp.recent', seen: 'az.wp.seen' };
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: kept for this visit only */ } };

// one row in the shape the pages use, whether it came from the database or from the file
const fromRow = w => ({
  id: w.id, cat: w.category, title: w.title, desc: w.description || '', full: w.full_url, thumb: w.thumb_url, w: w.width, h: w.height,
  src: w.source_url || '', by: w.photographer || '', lic: w.license || '', licUrl: w.license_url || '', attr: w.attribution || '',
  featured: !!w.featured, views: Number(w.views || 0), downloads: Number(w.downloads || 0), at: w.published_at || w.created_at || '',
});
const catRow = c => ({ slug: c.slug, name: c.name, hi: c.name_hi, ur: c.name_ur, ar: c.name_ar, blurb: c.blurb || '', layout: c.layout || 'grid', accent: c.accent || '#0a5c47', order: c.sort_order ?? 100 });

async function fromFile() {
  const r = await fetch('/data/wallpapers.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('wallpapers ' + r.status);
  const d = await r.json();
  return { cats: d.categories.map(catRow), items: d.wallpapers.map(fromRow) };
}

// the second set: { size, names: [[en, hi, ur, ar]], by: [photographer], photos: [[id, category, name, photographer, licence, Commons file, featured]] }
const LICENCE = { 'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'Public domain': '' };
const licenceUrl = l => LICENCE[l] ?? 'https://creativecommons.org/licenses/' + l.slice(3).toLowerCase().replace(' ', '/') + '/';   // "CC BY-SA 4.0"
export const moreRows = d => d.photos.map(([id, cat, n, p, lic, file, featured]) => ({
  id: '00000000-0000-4000-8000-' + id, cat, title: d.names[n][0], names: d.names[n].slice(1), desc: '', full: `/wallpapers/${cat}/${id}.webp`, thumb: `/wallpapers/${cat}/${id}-t.webp`, w: d.size[0], h: d.size[1],
  src: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_')), by: d.by[p], lic, licUrl: licenceUrl(lic), attr: `${d.by[p]} / ${file} / Wikimedia Commons / ${lic} (cropped and resized)`,
  featured: !!featured, views: 0, downloads: 0, at: d.at, site: true,
}));
let more = null;
async function loadMore() {
  if (more) return;
  try { const r = await fetch('/data/wallpapers-more.json', { cache: 'no-cache' }); if (r.ok) more = moreRows(await r.json()); } catch { /* the first set alone; asked again on the next page */ }
}

// Names of the photos and the categories' short texts in Hindi, Urdu and Arabic (/data/wallpaper-names.json). They are
// found by the English text, so a photo that an admin adds or renames simply shows the name it was given.
const NAME_AT = { hi: 0, ur: 1, ar: 2 };
let names = null;
async function loadNames() {
  if (names || !(getLang() in NAME_AT)) return;
  try { const r = await fetch('/data/wallpaper-names.json', { cache: 'no-cache' }); if (r.ok) names = await r.json(); } catch { /* the English names stay */ }
}
export const photoName = w => (w.names || names?.titles[w.title])?.[NAME_AT[getLang()]] || w.title;
export const catBlurb = c => names?.blurbs[c.blurb]?.[NAME_AT[getLang()]] || c.blurb;

async function fromDatabase() {
  try {
    const [c, w] = await Promise.all([
      S.sb.from('wallpaper_categories').select('*').order('sort_order').order('slug'),
      S.sb.from('wallpapers').select('id,category,title,description,full_url,thumb_url,width,height,source_url,photographer,license,license_url,attribution,featured,views,downloads,published_at,created_at')
        .eq('published', true).order('published_at', { ascending: false }).limit(2000),
    ]);
    if (!c.error && !w.error && c.data.length) return { cats: c.data.map(catRow), items: w.data.map(fromRow) };
  } catch { /* not reachable: the shipped list */ }
  return null;
}

function keep(out, db) {
  if (more) { const has = new Set(out.items.map(w => w.id)); out.items = [...out.items, ...more.filter(w => !has.has(w.id))]; }
  out.cats.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  const order = new Map(out.cats.map((c, i) => [c.slug, i]));
  out.items = out.items.filter(w => order.has(w.cat));
  out.byId = new Map(out.items.map(w => [w.id, w]));
  out.catOf = slug => out.cats.find(c => c.slug === slug);
  fromDb = db; cache = out;
  return out;
}

/** Everything published: { cats, items }. Read once per visit (a few hundred small rows). */
const DB_WAIT = 6000;   // a database that does not answer must not hold the page: the shipped list is shown, and the database's answer is used from the next page on
export async function loadGallery(force = false) {
  const named = Promise.all([loadNames(), loadMore()]);
  if (cache && !force) { await named; return cache; }
  const db = S.sb ? fromDatabase() : null, late = Symbol('late');
  await named;
  let timer; const got = db ? await Promise.race([db, new Promise(r => { timer = setTimeout(r, DB_WAIT, late); })]) : null; clearTimeout(timer);
  const out = got && got !== late ? keep(got, true) : keep(await fromFile(), false);
  if (got === late) db.then(r => { if (r) keep(r, true); });
  return out;
}
export const usingDb = () => fromDb;

export function catName(c) {
  if (!c) return '';
  const l = getLang();
  return (l === 'hi' && c.hi) || (l === 'ur' && c.ur) || (l === 'ar' && c.ar) || t('wpg.cat.' + c.slug) !== 'wpg.cat.' + c.slug && t('wpg.cat.' + c.slug) || c.name;
}

// ---------- lists ----------
export const latest = g => [...g.items].sort((a, b) => String(b.at).localeCompare(String(a.at)));
export const popular = g => [...g.items].sort((a, b) => b.views - a.views || b.downloads - a.downloads);
export const mostDownloaded = g => [...g.items].sort((a, b) => b.downloads - a.downloads || b.views - a.views);
export const inCat = (g, slug) => g.items.filter(w => w.cat === slug);
// accents, the nuqta and Arabic vowel signs do not matter: काबा / क़ुबा / कुबा, चाँद / चांद, القبّة / القبة
const plain = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u093c\u064b-\u065f\u0670]/g, '').replace(/\u0901/g, '\u0902');
export function search(g, q) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return g.items.filter(w => {
    const c = g.catOf(w.cat);
    const hay = plain([w.title, ...(w.names || names?.titles[w.title] || []), w.desc, c?.name, c?.hi, c?.ur, c?.ar, catName(c)].join(' '));
    return words.every(x => hay.includes(x));
  });
}
/** The same photo for everybody on one calendar day (India time), from all categories. */
export function daily(g, date = new Date()) {
  if (!g.items.length) return null;
  const day = Math.floor((date.getTime() + 5.5 * 3600e3) / 86400e3);
  const pool = [...g.items].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return pool[(day * 7919) % pool.length];
}
export function related(g, w, n = 8) {
  const same = inCat(g, w.cat).filter(x => x.id !== w.id);
  const other = g.items.filter(x => x.cat !== w.cat && x.id !== w.id);
  const seed = String(w.id).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  other.sort((a, b) => ((String(a.id).length + seed) % 7) - ((String(b.id).length + seed) % 7) || String(a.id).localeCompare(String(b.id)));
  return [...same, ...other].slice(0, n);
}

// ---------- recently viewed (this device) ----------
export const recentIds = () => read(LS.recent, []);
export function addRecent(id) { write(LS.recent, [id, ...recentIds().filter(x => x !== id)].slice(0, 30)); }

// ---------- favourites: with the account when signed in (031), otherwise on this device ----------
let favSet = null;
const onlyHere = id => !!cache?.byId.get(id)?.site;   // a photo of the second set: not in the database
export async function favourites() {
  if (favSet) return favSet;
  const local = read(LS.fav, []);
  favSet = new Set(local);
  if (S.user && S.sb && fromDb) {
    const r = await S.sb.from('wallpaper_favorites').select('wallpaper_id').order('created_at', { ascending: false }).limit(1000);
    if (!r.error) {
      const mine = new Set(r.data.map(x => x.wallpaper_id));
      // favourites saved on this device before signing in go to the account once
      const here = local.filter(onlyHere), add = local.filter(id => !mine.has(id) && !onlyHere(id) && cache?.byId.has(id));
      if (add.length) { const ins = await S.sb.from('wallpaper_favorites').insert(add.map(wallpaper_id => ({ wallpaper_id }))); if (!ins.error) write(LS.fav, here); }
      favSet = new Set([...here, ...mine, ...add]);
    }
  }
  return favSet;
}
export async function setFavourite(id, on) {
  const set = await favourites();
  if (S.user && S.sb && fromDb && !onlyHere(id)) {
    const r = on ? await S.sb.from('wallpaper_favorites').insert({ wallpaper_id: id }) : await S.sb.from('wallpaper_favorites').delete().eq('wallpaper_id', id);
    if (r.error && !/duplicate/i.test(r.error.message || '')) throw r.error;
  } else write(LS.fav, on ? [id, ...read(LS.fav, []).filter(x => x !== id)] : read(LS.fav, []).filter(x => x !== id));
  on ? set.add(id) : set.delete(id);
  return on;
}
export function forgetFavourites() { favSet = null; }

// ---------- counters (031): a view once a day per photo and device; every download ----------
export function countView(id) {
  if (!S.sb || !fromDb || onlyHere(id)) return;
  const seen = read(LS.seen, {}), today = new Date().toISOString().slice(0, 10);
  if (seen[id] === today) return;
  for (const k of Object.keys(seen)) if (seen[k] !== today) delete seen[k];
  seen[id] = today; write(LS.seen, seen);
  S.sb.rpc('wallpaper_seen', { p_id: id }).then(() => {}, () => {});
}
export function countDownload(id) {
  if (!S.sb || !fromDb || onlyHere(id)) return;
  S.sb.rpc('wallpaper_downloaded', { p_id: id }).then(() => {}, () => {});
}

/** "1440 × 2560 · 9:16" */
export function sizeLabel(w) {
  const g = (a, b) => (b ? g(b, a % b) : a), d = g(w.w, w.h);
  let r = `${w.w / d}:${w.h / d}`;
  const k = w.w / w.h;
  if (Math.abs(k - 9 / 16) < 0.01) r = '9:16'; else if (Math.abs(k - 9 / 19.5) < 0.01) r = '9:19.5'; else if (Math.abs(k - 3 / 4) < 0.01) r = '3:4';
  return `${w.w} × ${w.h} · ${r}`;
}
