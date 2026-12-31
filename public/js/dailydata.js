// Daily features (prayer times, Hijri calendar, tasbeeh): settings and counts kept on this device only
// (localStorage). Nothing here is sent to the server; js/tasbeehsync.js keeps the tasbeeh counts of signed-in members
// with their account (migration 025).
import { locale } from './i18n.js';
import { dayAt } from './prayer.js';

const KEY = 'az.daily.v1', TKEY = 'az.tasbeeh.v1';
const read = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: works for this visit only */ } };

export const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'; } catch { return 'Asia/Kolkata'; } };
const DEFAULTS = { place: null, method: 'karachi', asr: 'hanafi', hijriAdj: 0 };
let mem = null;
export function settings() { if (!mem) mem = { ...DEFAULTS, ...(read(KEY) || {}) }; return mem; }
export function saveSettings(patch) { mem = { ...settings(), ...patch }; write(KEY, mem); return mem; }

// Today's calendar day where the person is (their device), as { y, m, d } and as a key 'YYYY-MM-DD'.
export const today = (tz = deviceTz()) => dayAt(new Date(), tz);
export const dayKey = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// ---- tasbeeh: { phrase, target, vibrate, goal, days: { 'YYYY-MM-DD': { phraseId: count } }, counter, owner (account the days were last synced with), less }
const TDEF = { phrase: 'subhan', target: 33, vibrate: true, goal: 100, days: {}, counter: 0 };
let tmem = null;
export function tasbeeh() { if (!tmem) { tmem = { ...TDEF, ...(read(TKEY) || {}) }; tmem.days ||= {}; } return tmem; }
export function saveTasbeeh() {
  const s = tasbeeh(), keep = Object.keys(s.days).sort().slice(-60); // two months of history is enough
  s.days = Object.fromEntries(keep.map(k => [k, s.days[k]]));
  if (s.less) s.less = Object.fromEntries(keep.filter(k => s.less[k]).map(k => [k, s.less[k]])); // beads taken back (js/tasbeehsync.js)
  write(TKEY, s);
}
export const dayTotal = key => Object.values(tasbeeh().days[key] || {}).reduce((a, b) => a + b, 0);
// Days in a row (ending today, or yesterday when today has nothing yet) on which the daily goal was reached.
export function streak() {
  const s = tasbeeh(); let n = 0;
  const t0 = today(), base = Date.UTC(t0.y, t0.m - 1, t0.d);
  for (let i = 0; i < 400; i++) {
    const g = new Date(base - i * 864e5), k = dayKey({ y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() });
    if (dayTotal(k) >= s.goal) n++; else if (i > 0) break;
  }
  return n;
}

// Times and dates in the person's language. Latin digits everywhere (easier to read at a glance).
const loc = locale;
export const fmtTime = (date, tz) => date ? new Intl.DateTimeFormat(loc(), { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(date) : '–';
export const fmtDate = (date, tz = 'UTC', o = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) => new Intl.DateTimeFormat(loc(), { timeZone: tz, ...o }).format(date);
