// Quran, hadith and dua bookmarks kept with the account (migration 026): the same bookmarks on every device of a
// signed-in member. Each bookmark change on this device is noted with its time; the device sends its bookmarks and
// those changes, the server keeps the NEWEST change per bookmark and sends back the account's bookmarks, which become
// this device's lists (a change made here that is newer still wins). A bookmark removed on one device is removed on
// the others too; one added on a device that never synced is added to the account.
// Without sign-in, or before 026 is applied, nothing is sent and the bookmarks keep working on this device only.
import { S } from './store.js';

const SYNC = 'alfrzo.marks.sync', MAX = 300, MAX_LOG = 600;
const KINDS = ['quran', 'hadith', 'dua'];
const LISTS = { quran: 'alfrzo.quran.marks', hadith: 'alfrzo.hadith.marks', dua: 'alfrzo.dua.marks' };
// the same rules as the database (bookmark_ref_ok): a bad item would make the server refuse the whole call
const RE = {
  quran: /^[1-9][0-9]{0,2}:[1-9][0-9]{0,2}$/,
  hadith: /^(bukhari|muslim|abudawud|tirmidhi|nasai|ibnmajah|nawawi|qudsi):[0-9]{1,3}:[1-9][0-9]{0,4}$/,
  dua: /^(morning-dhikr|evening-dhikr|dhikr-after-salah|daily-dua|selected-dua):[1-9][0-9]{0,2}$/,
};
export const okRef = (k, r) => typeof r === 'string' && r.length <= 40 && !!RE[k]?.test(r);
const fromRef = (k, r) => { const p = r.split(':'); return k === 'quran' ? [+p[0], +p[1]] : k === 'hadith' ? [p[0], +p[1], +p[2]] : [p[0], +p[1]]; };
const missing = e => /does not exist|schema cache|PGRST202|404/.test(`${e?.message || ''} ${e?.code || ''}`);
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

// { owner: the account these bookmarks belong to (null: never synced), log: { "kind|ref": { on, t, u } } }
function state() {
  const x = read(SYNC), log = {};
  if (x?.log && typeof x.log === 'object' && !Array.isArray(x.log)) {
    for (const [key, v] of Object.entries(x.log)) {
      const i = key.indexOf('|'), k = key.slice(0, i), r = key.slice(i + 1);
      if (okRef(k, r) && typeof v?.on === 'boolean' && Number.isFinite(v.t) && v.t >= 0) log[key] = { on: v.on, t: Math.floor(v.t), u: typeof v.u === 'string' ? v.u : null };
    }
  }
  return { owner: typeof x?.owner === 'string' ? x.owner : null, log };
}
const localRefs = k => { const a = read(LISTS[k]); return Array.isArray(a) ? a.filter(Array.isArray).map(m => m.join(':')).filter(r => okRef(k, r)) : []; };

// before 026 is run the server has no sync function: remembered for an hour, so each page load does not ask again
const OFF = 'alfrzo.marks.off', OFF_MS = 3600e3;
let off = (() => { const x = Number(read(OFF)); return x > 0 && Date.now() - x < OFF_MS; })(), busy = null, timer = null, dirty = false;
export const syncAvailable = () => !off && !!(S.sb && S.user);

// a bookmark was added or removed on this device (m: [surah, verse] / [collection, book, number] / [section, number])
export function noteMark(k, m, on) {
  const r = Array.isArray(m) ? m.join(':') : '';
  if (!okRef(k, r)) return;
  const s = state();
  s.log[`${k}|${r}`] = { on: !!on, t: Date.now(), u: S.user?.id || null };
  const keys = Object.keys(s.log);
  if (keys.length > MAX_LOG) keys.sort((a, b) => s.log[b].t - s.log[a].t).slice(MAX_LOG).forEach(key => delete s.log[key]);
  write(SYNC, s);
  syncSoon();
}

// the account's rows (newest first) with this device's newer changes on top become this device's lists
function apply(me, rows, other, sent) {
  const s = state(), fin = new Map();
  for (const x of Array.isArray(rows) ? rows : []) {
    if (x && okRef(x.k, x.r)) fin.set(`${x.k}|${x.r}`, { on: !!x.on, t: Number(x.t) || 0 });
  }
  for (const [key, v] of Object.entries(s.log)) {
    // bookmarks of another account (or of nobody) on this device are not added to this one
    if (other && v.u !== me) { delete s.log[key]; continue; }
    const f = fin.get(key);
    if (!f || v.t > f.t) fin.set(key, { on: v.on, t: v.t });
    if (sent.get(key) === v.t) delete s.log[key];   // the server has this change now
  }
  let changed = false;
  for (const k of KINDS) {
    const before = other ? [] : localRefs(k), pos = r => { const i = before.indexOf(r); return i < 0 ? 1e9 : i; };
    const list = [...fin].filter(([key, v]) => v.on && key.startsWith(k + '|')).map(([key, v]) => ({ r: key.slice(k.length + 1), t: v.t }))
      .sort((a, b) => b.t - a.t || pos(a.r) - pos(b.r)).slice(0, MAX).map(x => fromRef(k, x.r));
    if (JSON.stringify(list) !== JSON.stringify(read(LISTS[k]) || [])) { write(LISTS[k], list); changed = true; }
  }
  s.owner = me;
  write(SYNC, s);
  if (Object.keys(s.log).length) dirty = true;
  // an open bookmark list shows the new bookmarks (app.js)
  if (changed) try { dispatchEvent(new Event('alfrzo:marks')); } catch { /* old browser */ }
}

// returns 'ok' (same as the account now), 'off' (not signed in / not available) or 'error' (try again later)
export function syncMarks() {
  if (!syncAvailable()) return Promise.resolve('off');
  if (busy) { dirty = true; return busy; }
  dirty = false;
  busy = (async () => {
    const me = S.user.id, s = state();
    // this device's bookmarks belong to another account: send nothing, show this account's bookmarks instead
    const other = !!s.owner && s.owner !== me, items = [], sent = new Map();
    if (!other) {
      for (const [key, v] of Object.entries(s.log)) {
        const i = key.indexOf('|');
        items.push({ k: key.slice(0, i), r: key.slice(i + 1), on: v.on, t: v.t }); sent.set(key, v.t);
      }
      // bookmarks kept here before (signed out, or before sync existed): time 0, so a removal on another device wins
      for (const k of KINDS) for (const r of localRefs(k)) if (!sent.has(`${k}|${r}`)) items.push({ k, r, on: true, t: 0 });
    }
    let res;
    try { res = await S.sb.rpc('bookmarks_sync', { p_items: items.slice(0, 1200) }); } catch { return 'error'; }
    if (res.error) { if (missing(res.error)) { off = true; write(OFF, Date.now()); } return off ? 'off' : 'error'; }
    if (S.user?.id !== me) return 'off';
    apply(me, res.data, other, sent);
    return 'ok';
  })().finally(() => { busy = null; if (dirty) syncSoon(); });
  return busy;
}
// after a change: wait a moment (several taps are sent together)
export function syncSoon(ms = 2000) {
  if (!syncAvailable()) return;
  clearTimeout(timer); timer = setTimeout(() => { timer = null; syncMarks(); }, ms);
}
// leaving the page / app: send what is still waiting
export function syncPending() { if (timer) { clearTimeout(timer); timer = null; return syncMarks(); } return Promise.resolve('off'); }
