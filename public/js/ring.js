// The ring of an incoming call or call request (js/call.js, js/callnow.js): the ringtone chosen in Settings
// (js/ringtones.js, made in the browser, or a piece of an own file, js/ringown.js) sounds in a loop until the call is answered, declined or over; a phone that can
// vibrate vibrates too, and the title of the tab says it. A browser allows sound only after the page was touched once: the
// first touch after opening is used for that; a ring that is still held back begins with the next touch.
// The choice is kept on this device. With several tabs open only one of them sounds.
import { t } from './i18n.js';
import { DEFAULT_TONE, RATE, render, toneOf } from './ringtones.js';
import { isOwn, ownBuffer } from './ringown.js';

const KEY = 'alfrzo.ring';
export function ringPrefs() {
  let p = null; try { p = JSON.parse(localStorage.getItem(KEY)); } catch { /* not readable */ } p = p && typeof p === 'object' ? p : {};
  return { id: isOwn(p.id) ? p.id : toneOf(p.id), vol: Number.isFinite(p.vol) ? Math.min(1, Math.max(0.1, p.vol)) : 0.8, vib: p.vib !== false, on: p.on !== false };
}
export function setRing(patch) { try { localStorage.setItem(KEY, JSON.stringify({ ...ringPrefs(), ...patch })); } catch { /* private mode */ } }

let ac = null, made = null;
const rest = () => { if (ac?.state === 'running' && !sound && !trying) ac.suspend().catch(() => {}); };   // the loudspeaker is not kept awake
const audio = () => (ac ||= new (window.AudioContext || window.webkitAudioContext)());
// an own ringtone is read from the device first; if it is gone, the usual one rings
const own = async id => { if (made?.id === id) return true; const b = await ownBuffer(id).catch(() => null); if (b) made = { id, b }; return !!b; };
function loop(id, vol) {   // -> stop()
  if (isOwn(id) && made?.id !== id) { let stop = null, over = false; own(id).then(ok => { if (!over) stop = loop(ok ? id : DEFAULT_TONE, vol); }).catch(() => {}); return () => { over = true; stop?.(); }; }
  const a = audio(); if (made?.id !== id) { const d = render(id), b = a.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); made = { id, b }; }
  const src = a.createBufferSource(), g = a.createGain(); src.buffer = made.b; src.loop = true; g.gain.value = vol * vol; src.connect(g).connect(a.destination);   // squared: loudness as the ear hears it
  if (a.state !== 'running') a.resume().catch(() => {}); src.start();
  return () => { try { g.gain.setTargetAtTime(0, a.currentTime, 0.015); src.stop(a.currentTime + 0.08); } catch { /* already over */ } setTimeout(rest, 500); };
}

// the first touch of the page lets this page make sound later (called after login)
let waits = false;
export function readyToRing() {
  if (waits) return; waits = true;
  const { id } = ringPrefs(); if (isOwn(id)) own(id);   // at hand when a call comes
  const touch = () => {
    try { const a = audio(); if (a.state !== 'running') a.resume().catch(() => {}).then(rest); } catch { /* no sound on this device */ }
    if (!sound && !trying) for (const e of ['pointerup', 'keydown']) window.removeEventListener(e, touch, true);
  };
  for (const e of ['pointerup', 'keydown']) window.addEventListener(e, touch, true);
}

const rings = new Set(); let sound = null, trying = null, buzz = 0, blink = 0, title = '', free = null;
function begin() {
  const p = ringPrefs(); stopTry();
  if (p.on) try { sound = loop(p.id, p.vol); } catch { sound = null; }
  if (p.vib && navigator.vibrate) { const v = () => { try { navigator.vibrate([500, 200, 500]); } catch { /* not allowed */ } }; v(); buzz = setInterval(v, 2400); }
}
const wake = () => { if (rings.size && ac && ac.state !== 'running') ac.resume().catch(() => {}); };
export function startRing(key) {
  rings.add(key); if (rings.size > 1) return;
  title = document.title; let on = false; const say = '📞 ' + t('ring.title'), flip = () => { if (document.title !== say) title = document.title; on = !on; document.title = on ? say : title; }; flip(); blink = setInterval(flip, 1000);
  for (const e of ['pointerup', 'keydown']) window.addEventListener(e, wake, true);
  // one tab sounds: the one in front asks first
  const ask = () => { if (!rings.size) return; if (!navigator.locks) return begin(); navigator.locks.request('alfrzo-ring', { ifAvailable: true }, lock => (lock && rings.size ? new Promise(r => { free = r; begin(); }) : null)).catch(() => {}); };
  if (document.hidden) setTimeout(ask, 500); else ask();
}
export function stopRing(key) {   // without a key: everything is silent
  if (key === undefined) rings.clear(); else rings.delete(key);
  if (rings.size || !blink) return;
  sound?.(); sound = null; clearInterval(buzz); if (buzz) { buzz = 0; try { navigator.vibrate(0); } catch { /* fine */ } }
  clearInterval(blink); blink = 0; document.title = title; free?.(); free = null; for (const e of ['pointerup', 'keydown']) window.removeEventListener(e, wake, true);
  // the phone's own alert of this call (public/sw.js) goes too
  navigator.serviceWorker?.getRegistration?.('/').then(r => r?.getNotifications?.()).then(l => { for (const n of l || []) if (n.data?.call) n.close(); }).catch(() => {});
}
export const ringing = () => rings.size > 0;

// listening to a ringtone in Settings: about two rounds (an own one: 12 s), or until stopped
export function tryRing(id, done = () => {}) {
  stopTry(); let stop; try { stop = loop(id, ringPrefs().vol); } catch { return done(); }
  const time = setTimeout(stopTry, isOwn(id) ? 12000 : Math.max(3500, Math.min(7000, made.b.duration * 2000))); trying = () => { clearTimeout(time); stop(); done(); };
}
export function stopTry() { const f = trying; trying = null; f?.(); }

// May the page ask the server for calls now? In front always; behind another page or app every third time, for half an
// hour, so that a page left open still rings. Afterwards the phone alert (server/calls/ring.js) is what is left.
let since = document.hidden ? Date.now() : 0;
document.addEventListener('visibilitychange', () => { since = document.hidden ? Date.now() : 0; });
export const mayAsk = n => !document.hidden || (n % 3 === 0 && Date.now() - since < 1_800_000);
// `ask` runs when the page comes to the front, and at once when the phone alert of a call arrives
export function askWhen(ask) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
  navigator.serviceWorker?.addEventListener?.('message', e => { if (e.data?.type === 'ring') ask(); });
}
