// A person's own record of the five prayers and the fast of each day, and what is still to be made up (qaza).
// Kept on this device (localStorage); for signed-in members also with their account (migration 030, worship_sync): for each
// day, and for the list of missed ones, the newest change wins. Nobody else can read it.
import { S } from './store.js';
import { dayKey, today } from './dailydata.js';

const KEY = 'alfrzo.worship', OFF = 'alfrzo.worship.off', OFF_MS = 3600e3, KEEP = 400;
export const SLOTS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'fast'];            // the six letters of a day
export const OWED = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'witr', 'fast'];      // the seven numbers to make up
const EMPTY = '------', MARKS = /^[pmx-]{5}[fmx-]$/, KEYS = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, MAX = 50000;
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: for this visit only */ } };
const okCounts = c => Array.isArray(c) && c.length === 7 && c.every(n => Number.isInteger(n) && n >= 0 && n <= MAX);

let mem = null;
// { days: { 'YYYY-MM-DD': [marks, time] }, owed: { c: [7 numbers], t }, owner, sent }
export function record() {
  if (mem) return mem;
  const x = read(KEY) || {}, days = {};
  for (const [k, v] of Object.entries(x.days || {})) if (KEYS.test(k) && Array.isArray(v) && MARKS.test(v[0]) && Number.isFinite(v[1])) days[k] = [v[0], v[1]];
  mem = { days, owed: okCounts(x.owed?.c) ? { c: x.owed.c, t: +x.owed.t || 0 } : { c: [0, 0, 0, 0, 0, 0, 0], t: 0 }, owner: typeof x.owner === 'string' ? x.owner : null, sent: +x.sent || 0 };
  return mem;
}
function save() {
  const r = record(), keys = Object.keys(r.days).sort().slice(-KEEP);
  r.days = Object.fromEntries(keys.map(k => [k, r.days[k]])); put(KEY, r);
}
export const marksOf = k => record().days[k]?.[0] || EMPTY;
export const prayedOn = k => [...marksOf(k).slice(0, 5)].filter(x => x === 'p').length;
// excused prayers are not made up; an excused fast (illness, travel ...) is (Quran 2:185)
const owes = (slot, x) => (slot === 5 ? x === 'm' || x === 'x' : x === 'm');
export function setMark(k, slot, x) {
  const r = record(), old = marksOf(k), was = old[slot], now = was === x ? '-' : x;   // the same again: taken back
  r.days[k] = [old.slice(0, slot) + now + old.slice(slot + 1), Date.now()];
  const d = owes(slot, now) - owes(slot, was), at = slot === 5 ? 6 : slot;
  if (d) { r.owed.c[at] = Math.max(0, Math.min(MAX, r.owed.c[at] + d)); r.owed.t = Date.now(); }
  save(); syncSoon(); return now;
}
export function setOwed(at, n) { const r = record(); r.owed.c[at] = Math.max(0, Math.min(MAX, Math.round(n) || 0)); r.owed.t = Date.now(); save(); syncSoon(); }
export function addOwedDays(n) { const r = record(); for (let i = 0; i < 6; i++) r.owed.c[i] = Math.max(0, Math.min(MAX, r.owed.c[i] + n)); r.owed.t = Date.now(); save(); syncSoon(); }
export const shiftKey = (k, n) => { const [y, m, d] = k.split('-').map(Number), g = new Date(Date.UTC(y, m - 1, d + n, 12)); return dayKey({ y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() }); };
// days in a row with all five prayers prayed (or excused); today counts once it is complete
export function prayerStreak(t0 = dayKey(today())) {
  const full = k => /^[px]{5}/.test(marksOf(k)); let n = 0, k = full(t0) ? t0 : shiftKey(t0, -1);
  while (full(k) && n < KEEP) { n++; k = shiftKey(k, -1); }
  return n;
}

// ---- the same on every device of a signed-in member
let off = (() => { const x = Number(read(OFF)); return x > 0 && Date.now() - x < OFF_MS; })(), busy = null, timer = null, dirty = false;
const missing = e => /does not exist|schema cache|PGRST202|404/.test(`${e?.message || ''} ${e?.code || ''}`);
export const worshipSyncs = () => !off && !!(S.sb && S.user);
export function syncWorship() {
  if (!worshipSyncs()) return Promise.resolve('off');
  if (busy) { dirty = true; return busy; }
  dirty = false;
  busy = (async () => {
    const me = S.user.id, r = record(), other = !!r.owner && r.owner !== me, body = {}, since = r.owner === me ? r.sent : 0, from = shiftKey(dayKey(today()), -KEEP + 1);
    if (!other) {   // this device's record belongs to another account: send nothing, show this account's instead
      const days = Object.fromEntries(Object.entries(r.days).filter(([k, v]) => k >= from && v[1] > since)); if (Object.keys(days).length) body.days = days;
      if (r.owed.t > since) body.owed = r.owed;
    }
    const at = Date.now(); let res;
    try { res = await S.sb.rpc('worship_sync', { p: body }); } catch { return 'error'; }
    if (res.error) { if (missing(res.error)) { off = true; put(OFF, Date.now()); } return off ? 'off' : 'error'; }
    if (S.user?.id !== me) return 'off';
    const before = JSON.stringify([r.days, r.owed.c]);
    if (other) { r.days = {}; r.owed = { c: [0, 0, 0, 0, 0, 0, 0], t: 0 }; }
    // what was changed here after the call was sent stays and is sent next time
    for (const [k, v] of Object.entries(res.data?.days || {})) if (KEYS.test(k) && MARKS.test(v?.[0]) && !(r.days[k]?.[1] > at)) r.days[k] = [v[0], Number(v[1]) || 0];
    const o = res.data?.owed; if (o && okCounts(o.c) && !(r.owed.t > at)) r.owed = { c: o.c, t: Number(o.t) || 0 };
    r.owner = me; r.sent = at; save();
    if (Object.values(r.days).some(v => v[1] > at) || r.owed.t > at) dirty = true;
    if (before !== JSON.stringify([r.days, r.owed.c])) try { dispatchEvent(new Event('alfrzo:worship')); } catch { /* old browser */ }
    return 'ok';
  })().finally(() => { busy = null; if (dirty) syncSoon(); });
  return busy;
}
export function syncSoon(ms = 2500) { if (!worshipSyncs()) return; clearTimeout(timer); timer = setTimeout(() => { timer = null; syncWorship(); }, ms); }
export function worshipPending() { if (timer) { clearTimeout(timer); timer = null; return syncWorship(); } return Promise.resolve('off'); }
export const forgetMem = () => { mem = null; };   // (tests)
