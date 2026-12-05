import { S } from './store.js';
// Recently viewed and saved categories - kept on this phone / browser only (localStorage, by slug).
// Nothing is sent to the server; when storage is blocked both lists are simply empty.
const RKEY = 'alfrzo.cats.recent', SKEY = 'alfrzo.cats.saved';
const read = k => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; } catch { return []; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };
const known = slugs => slugs.map(s => S.cats.find(c => c.slug === s)).filter(Boolean);

export const recentCats = () => known(read(RKEY));
export const savedCats = () => known(read(SKEY));
export const isSaved = c => read(SKEY).includes(c.slug);
export function rememberCat(c) { write(RKEY, [c.slug, ...read(RKEY).filter(s => s !== c.slug)].slice(0, 10)); }
export function clearRecent() { write(RKEY, []); }
export function toggleSaved(c) {
  const list = read(SKEY), on = !list.includes(c.slug);
  write(SKEY, on ? [c.slug, ...list].slice(0, 40) : list.filter(s => s !== c.slug));
  return on;
}
