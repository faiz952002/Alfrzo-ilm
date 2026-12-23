// A tab (or the installed app) can stay open for days and would keep running the code it was opened with. Seen live on
// 2026-12-23: a scholar's phone took a video call with the code from before that day's camera fix. So the page asks the
// server now and then which version it serves (HEAD of the bundle: no download, the ETag carries the hash) and takes the
// new one at a quiet moment:
//   - the next change of page is a full page load instead of an in-app one;
//   - a page where people wait (dashboard, bookings, ...) is loaded again when they come back to it, or after a pause.
// Never during a call, a dialog, a payment (Razorpay's iframe), while sound or video plays, while a message (toast) is
// still to be read, or over text that was typed.
const FILE = '/js/app.bundle.js';
const WAIT_PAGES = /^\/(dashboard|consultations|calls|notifications)?\/?$/;
const MINUTE = 60_000;
const mine = (() => { try { return new URL(document.querySelector(`script[src^="${FILE}?v="]`).src).searchParams.get('v'); } catch { return null; } })();   // null: separate files, nothing to compare
let newer = '', asked = Date.now(), touched = Date.now(), typed = false;

const busy = () => !!document.querySelector('[role=dialog],[role=alertdialog],iframe,#toasts > *') || [...document.querySelectorAll('audio,video')].some(m => !m.paused && !m.muted);
// each new version is taken once: while a deploy is under way old and new servers may answer in turn
const once = () => { try { if (sessionStorage.getItem('alfrzo.fresh') === newer) return false; sessionStorage.setItem('alfrzo.fresh', newer); return true; } catch { return false; } };

async function ask() {
  if (!mine || newer || document.hidden || Date.now() - asked < MINUTE) return;
  asked = Date.now();
  try {
    const r = await fetch(FILE, { method: 'HEAD', cache: 'no-store' });
    const v = r.ok && /"b-([\w-]+)"/.exec(r.headers.get('etag') || '')?.[1];
    if (v && v !== mine) newer = v;
  } catch { /* offline: asked again later */ }
}
const reload = idle => { if (newer && !document.hidden && !typed && !busy() && WAIT_PAGES.test(location.pathname) && Date.now() - touched >= idle && once()) location.reload(); };

// app.js asks before an in-app change of page: true = this one is a full page load with the new version
export function freshLoad(path, replace) {
  typed = false;
  if (!newer || busy() || !once()) return false;
  location[replace ? 'replace' : 'assign'](path);
  return true;
}
export function watchVersion() {
  if (!mine) return;
  for (const ev of ['input', 'change']) document.addEventListener(ev, () => { typed = true; touched = Date.now(); }, true);
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove']) document.addEventListener(ev, () => { touched = Date.now(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', async () => { if (document.hidden) return; await ask(); reload(0); });
  setInterval(async () => { await ask(); reload(MINUTE); }, 5 * MINUTE);
}
