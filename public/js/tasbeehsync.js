// Tasbeeh counts kept with the account (migration 025): the same numbers on every device of a signed-in member.
// The device sends its counts of the last 60 days; the server keeps the higher count per day and phrase and sends back
// the account's counts, which are merged in the same way (never added twice, never lowered).
// Without sign-in, or before 025 is applied, nothing is sent and the tasbeeh keeps working on this device only.
import { S } from './store.js';
import { tasbeeh, saveTasbeeh, today, dayKey } from './dailydata.js';

const PHRASES = ['subhan', 'hamd', 'akbar', 'tahlil', 'istighfar', 'salawat'];
const missing = e => /does not exist|schema cache|PGRST202|404/.test(`${e?.message || ''} ${e?.code || ''}`);
let off = false, busy = null, timer = null, dirty = false;

// the device's counts of the last 60 days (today included), only real numbers of the six phrases
export function recentDays(days, t0 = today()) {
  const base = Date.UTC(t0.y, t0.m - 1, t0.d), first = dayKey(dateOf(base - 59 * 864e5)), last = dayKey(t0), out = {};
  for (const [k, v] of Object.entries(days || {})) {
    if (k < first || k > last || !v) continue;
    const ok = Object.entries(v).filter(([p, n]) => PHRASES.includes(p) && Number.isInteger(n) && n > 0 && n <= 100000);
    if (ok.length) out[k] = Object.fromEntries(ok);
  }
  return out;
}
const dateOf = ms => { const g = new Date(ms); return { y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() }; };

// merge the account's counts into the device's: the higher count wins. Returns true when something changed.
// less: beads taken back on this device after they were counted, by day and phrase (the server keeps the higher number, so
// it may still hold them: they are not added again).
export function mergeDays(days, remote, less = {}) {
  let changed = false;
  for (const [k, v] of Object.entries(remote || {})) for (const [p, n] of Object.entries(v || {})) {
    if (!PHRASES.includes(p) || !Number.isInteger(n)) continue;
    const there = n - (less[k]?.[p] || 0); if (there <= 0) continue;
    days[k] ||= {};
    if ((days[k][p] || 0) < there) { days[k][p] = there; changed = true; }
  }
  return changed;
}

export const syncAvailable = () => !off && !!(S.sb && S.user);

// returns 'ok' (saved with the account), 'off' (not signed in / not available) or 'error' (try again later)
export function syncTasbeeh() {
  if (!syncAvailable()) return Promise.resolve('off');
  if (busy) { dirty = true; return busy; }
  dirty = false;
  busy = (async () => {
    const s = tasbeeh(), me = S.user.id;
    // counts left on this device by another account are not added to this one: start from this account's counts
    // (the device belongs to this account from now on, even if this sync fails: its new counts are not wiped again)
    if (s.owner && s.owner !== me) { s.days = {}; s.less = {}; s.counter = 0; s.owner = me; saveTasbeeh(); }
    let r;
    try { r = await S.sb.rpc('tasbeeh_sync', { p_days: recentDays(s.days) }); } catch { return 'error'; }
    if (r.error) { if (missing(r.error)) off = true; return off ? 'off' : 'error'; }
    if (S.user?.id !== me) return 'off';
    mergeDays(s.days, r.data, s.less); s.owner = me; saveTasbeeh();
    return 'ok';
  })().finally(() => { busy = null; if (dirty) syncSoon(); });
  return busy;
}
// after a tap: wait for a pause in counting, then send once
export function syncSoon(ms = 4000, done) {
  if (!syncAvailable()) return;
  clearTimeout(timer); timer = setTimeout(() => { timer = null; syncTasbeeh().then(done); }, ms);
}
// leaving the page / app: send what is still waiting
export function syncPending() { if (timer) { clearTimeout(timer); timer = null; return syncTasbeeh(); } return Promise.resolve('off'); }
