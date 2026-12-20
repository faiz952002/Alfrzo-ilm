// Quran reading progress kept with the account (migration 027): the same "continue reading" verse and khatam progress
// on every device of a signed-in member. Each change on this device is noted with its time; the device sends its verse
// and khatam progress, the server keeps the NEWEST of each and sends back the account's, which this device then shows
// (a change made here while the answer was on its way still wins).
// Without sign-in, or before 027 is applied, nothing is sent and the progress stays on this device only.
import { S } from './store.js';

const SYNC = 'alfrzo.quran.sync', OFF = 'alfrzo.quran.syncoff', OFF_MS = 3600e3;
const KEYS = { last: 'alfrzo.quran.last', khatam: 'alfrzo.quran.khatam' };
const PARTS = ['last', 'khatam'];
const missing = e => /does not exist|schema cache|PGRST202|404/.test(`${e?.message || ''} ${e?.code || ''}`);
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

// this device's values, checked like the database checks them (a bad value would make the server refuse the call)
const local = {
  last() { const x = read(KEYS.last); return x && int(x.s, 1, 114) && int(x.v, 1, 286) ? { s: x.s, v: x.v } : null; },
  khatam() {
    const x = read(KEYS.khatam); if (!x || typeof x !== 'object') return null;
    const r = Array.isArray(x.read) ? [...new Set(x.read.filter(j => int(j, 1, 30)))].sort((a, b) => a - b) : [];
    return { read: r, done: int(x.done, 0, 100000) ? x.done : 0 };
  },
};
// { owner, last: { t, u }, khatam: { t, u } }: when each part last changed here, and who was signed in then
function state() {
  const x = read(SYNC) || {}, out = { owner: typeof x.owner === 'string' ? x.owner : null };
  for (const p of PARTS) out[p] = x[p] && Number.isFinite(x[p].t) && x[p].t >= 0 ? { t: Math.floor(x[p].t), u: typeof x[p].u === 'string' ? x[p].u : null } : null;
  return out;
}

let off = (() => { const x = Number(read(OFF)); return x > 0 && Date.now() - x < OFF_MS; })(), busy = null, timer = null, dirty = false;
export const syncAvailable = () => !off && !!(S.sb && S.user);

// the last verse or the khatam progress was changed on this device (quran.js saves the value first)
export function noteProgress(part) {
  if (!PARTS.includes(part)) return;
  const s = state(); s[part] = { t: Date.now(), u: S.user?.id || null };
  write(SYNC, s);
  syncSoon(part === 'last' ? 5000 : 2000);   // the verse changes while scrolling: wait for a pause
}

// returns 'ok' (same as the account now), 'off' (not signed in / not available) or 'error' (try again later)
export function syncProgress() {
  if (!syncAvailable()) return Promise.resolve('off');
  if (busy) { dirty = true; return busy; }
  dirty = false;
  busy = (async () => {
    const me = S.user.id, s = state();
    // this device's progress belongs to another account: send nothing, show this account's instead
    const other = !!s.owner && s.owner !== me, body = {};
    if (!other) for (const p of PARTS) { const v = local[p](); if (v) body[p] = { ...v, t: s[p]?.t || 0 }; }
    let res;
    try { res = await S.sb.rpc('quran_progress_sync', { p: body }); } catch { return 'error'; }
    if (res.error) { if (missing(res.error)) { off = true; write(OFF, Date.now()); } return off ? 'off' : 'error'; }
    if (S.user?.id !== me) return 'off';
    const now = state(); let changed = false;
    for (const p of PARTS) {
      const mineNow = now[p], server = res.data?.[p] || null;
      // a change made here after the call was sent (by this member) is kept and sent next time
      const newer = mineNow && (other ? mineNow.u === me : mineNow.t !== body[p]?.t);
      if (newer) { dirty = true; continue; }
      if (!server && !other) continue;
      const val = server ? (p === 'last' ? { s: server.s, v: server.v } : { read: server.read, done: server.done }) : null;
      if (JSON.stringify(val) !== JSON.stringify(local[p]())) { write(KEYS[p], val); changed = true; }
      now[p] = server ? { t: Number(server.t) || 0, u: me } : null;
    }
    now.owner = me; write(SYNC, now);
    if (changed) try { dispatchEvent(new Event('alfrzo:quran')); } catch { /* old browser */ }   // /quran shows it (app.js)
    return 'ok';
  })().finally(() => { busy = null; if (dirty) syncSoon(); });
  return busy;
}
export function syncSoon(ms = 2000) {
  if (!syncAvailable()) return;
  clearTimeout(timer); timer = setTimeout(() => { timer = null; syncProgress(); }, ms);
}
// leaving the page / app: send what is still waiting
export function syncPending() { if (timer) { clearTimeout(timer); timer = null; return syncProgress(); } return Promise.resolve('off'); }
