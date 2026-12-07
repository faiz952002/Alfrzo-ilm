// Phone / desktop alerts (Web Push, migration 022) and "install the app".
//   pushState()  -> 'unsupported' | 'denied' | 'on' | 'off'   (this device, this account)
//   pushOn()     -> asks the browser's permission, signs this device up, saves it for the signed-in member
//   pushOff()    -> removes this device for the member and stops the browser's subscription
//   pushSync()   -> on app start: keeps the device's saved address current (new server key, other account)
// Only the browser's push address and its two PUBLIC encryption keys are saved - never anything secret.
import { S } from './store.js';

const ok = () => !!(S.cfg.PUSH?.enabled && S.cfg.PUSH?.key && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
export const pushSupported = ok;
const keyBytes = b64 => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
const sameKey = (sub, b64) => {
  const k = sub?.options?.applicationServerKey; if (!k) return true;   // browser does not tell: assume the same
  const a = new Uint8Array(k), b = keyBytes(b64); return a.length === b.length && a.every((x, i) => x === b[i]);
};
async function reg() {
  const r = await navigator.serviceWorker.getRegistration('/') || await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready.then(() => r).catch(() => r);
}
async function save(sub) {
  const j = sub.toJSON();
  const r = await S.sb.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
  if (r.error) throw r.error;
}
async function subscribe(r) {
  let sub = await r.pushManager.getSubscription();
  if (sub && !sameKey(sub, S.cfg.PUSH.key)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  return sub || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(S.cfg.PUSH.key) });
}

export async function pushState() {
  if (!ok() || !S.user) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  try {
    const sub = await (await reg()).pushManager.getSubscription();
    if (!sub) return 'off';
    const r = await S.sb.from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle();
    return r.data ? 'on' : 'off';
  } catch { return 'off'; }
}

export async function pushOn() {
  if (!ok() || !S.user) return 'unsupported';
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const sub = await subscribe(await reg());
  await save(sub);
  return 'on';
}

export async function pushOff() {
  if (!ok()) return 'unsupported';
  const sub = await (await reg()).pushManager.getSubscription();
  if (sub) {
    if (S.user) { const r = await S.sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); if (r.error) throw r.error; }
    await sub.unsubscribe().catch(() => {});
  }
  return 'off';
}

let synced = false;
export async function pushSync() {
  if (synced || !ok() || !S.user || Notification.permission !== 'granted') return;
  synced = true;
  try {
    const r = await navigator.serviceWorker.getRegistration('/'); if (!r) return;
    const sub = await r.pushManager.getSubscription(); if (!sub) return;
    await save(sameKey(sub, S.cfg.PUSH.key) ? sub : await subscribe(r));
  } catch { /* alerts stay as they were; the Settings switch shows the real state */ }
}
export const pushSignedIn = () => { synced = false; return pushSync(); };

// signing out on this device: stop its alerts first, so the next person using it gets none of this member's
export async function pushBeforeSignOut() {
  if (!ok()) return;
  const r = await navigator.serviceWorker.getRegistration('/'); if (!r) return;
  const sub = await r.pushManager.getSubscription(); if (!sub) return;
  try { await S.sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); } catch { /* still unsubscribed below */ }
  await sub.unsubscribe().catch(() => {});
}

// ---- install the app (Android / desktop Chrome, Edge; iPhone: Share -> Add to Home Screen) ----
let deferred = null; const waiters = new Set();
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canInstall = () => !!deferred;
export const onInstallChange = fn => { waiters.add(fn); return () => waiters.delete(fn); };
export function watchInstall() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; waiters.forEach(f => f()); });
  addEventListener('appinstalled', () => { deferred = null; waiters.forEach(f => f()); });
}
export async function install() {
  if (!deferred) return 'unavailable';
  const e = deferred; deferred = null;
  e.prompt();
  const c = await e.userChoice.catch(() => ({ outcome: 'dismissed' }));
  waiters.forEach(f => f());
  return c.outcome;
}
