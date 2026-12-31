// Service worker for Alfrzo Ilm (registered by js/app.js).
// Kept small, so nobody can ever be stuck on old app code or stale data:
//   * everything is fetched from the network first; a copy is used ONLY when there is no internet;
//   * reading offline: the Quran, hadith, dua and 99 Names pages and the articles of the library (and the app code they need)
//     keep a copy of what was opened, so a surah, book or article read once can be read again without internet. Nothing else is kept: no API answers,
//     no personal data, nothing from other sites;
//   * the daily tools that work on the phone alone (prayer times, Hijri calendar, tasbeeh, Qibla, zakat) open offline
//     too: they need only the app page and its code, kept the same way;
//   * other pages show the small offline page when there is no internet;
//   * phone / desktop alerts (Web Push, migration 022): show the alert; a tap opens the right page. The alert of an
//     incoming call stays until it is answered or over, and open pages are told so that they ring at once.
const OFFLINE = 'alfrzo-offline-v2';
const OFFLINE_FILES = ['/offline.html', '/icons/icon-192.png?v=4'];
const READ = 'alfrzo-read-v1';
const READ_PAGES = /^\/(quran|hadith|dua|asma-ul-husna|rulings|daily|prayer|calendar|tasbeeh|qibla|zakat)(\/|$)|^\/articles\/[a-z][a-z-]*$/;   // pages that work offline
const READ_FILES = /^\/(data\/(quran(?!\/pack\/)|hadith|dua|names|rulings|lang|articles)\/|img\/(rulings|quran|qibla|articles|tasbeeh|zakat)\/|fonts\/|js\/|css\/)/;      // what they need (code, styles, texts); not the packs of the Quran download: js/quranoffline.js keeps their files one by one
const SHELL = '/__read-shell';                                              // the app page itself (the same for every route)

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([caches.open(OFFLINE).then(c => c.addAll(OFFLINE_FILES)).catch(() => {}), keepShell()]).then(() => self.skipWaiting()));
});
// the first visit loads the page and its code before this worker runs, and later pages open inside the app (no page
// load): so the app page and the code and styles it names are kept here, at install, for reading offline later
async function keepShell() {
  try {
    const res = await fetch('/', { credentials: 'same-origin' });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return;
    const html = await res.clone().text();
    await keep(SHELL, res);
    for (const m of html.matchAll(/(?:src|href)="(\/(?:js|css)\/[^"]+)"/g)) {
      const r = await fetch(m[1]); if (r.ok && r.type === 'basic') await keep(m[1], r);
    }
  } catch { /* no network or storage: kept on a later page load */ }
}
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== OFFLINE && k !== READ).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function keep(key, res) {
  try {
    const c = await caches.open(READ);
    // only one version of the JavaScript bundle is kept (its address carries the version)
    const own = new URL(key, self.location.origin).pathname;     // the same for the app's Urdu and Arabic texts
    if (own === '/js/app.bundle.js' || own.startsWith('/data/lang/')) for (const r of await c.keys()) if (new URL(r.url).pathname === own) await c.delete(r);
    await c.put(key, res);
  } catch { /* storage full or not allowed: just not kept */ }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    const reading = READ_PAGES.test(url.pathname);
    event.respondWith(fetch(req).then(res => {
      // the app page is the same for every address: any page load refreshes the copy (used offline for reading pages only)
      if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) event.waitUntil(keep(SHELL, res.clone()));
      return res;
    }).catch(async () => (reading && await caches.match(SHELL, { cacheName: READ })) || (await caches.match('/offline.html', { cacheName: OFFLINE })) || Response.error()));
    return;
  }
  if (!READ_FILES.test(url.pathname)) return;           // everything else: straight to the network, as before
  event.respondWith(fetch(req).then(res => {
    if (res.ok && res.type === 'basic') event.waitUntil(keep(req.url, res.clone()));
    return res;
  }).catch(async () => (await caches.match(req.url, { cacheName: READ })) ||
    // the bundle kept may be a newer version than the page kept asks for: the newest one is used
    ((url.pathname === '/js/app.bundle.js' || url.pathname.startsWith('/data/lang/')) && await caches.match(req.url, { cacheName: READ, ignoreSearch: true })) || Response.error()));
});

// a path on this site only: not "//host" or "/\host" (browsers read a backslash as a slash)
const safeUrl = u => (typeof u === 'string' && /^\/(?![/\\])/.test(u) ? u : '/notifications');

// the alerts of calls that are over
const dropOld = async () => { try { for (const n of await self.registration.getNotifications()) if (n.data?.call && n.data.call <= Date.now()) n.close(); } catch { /* not supported */ } };
async function callAlert(title, o, until) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const seen = wins.some(w => w.visibilityState === 'visible');             // the open page rings itself
  for (const w of wins) w.postMessage({ type: 'ring' });
  const end = Math.min(Date.now() + 120_000, Number(until) || 0);
  await self.registration.showNotification(title, { ...o, data: { ...o.data, call: end }, requireInteraction: true, renotify: true, ...(seen ? { silent: true } : { vibrate: [500, 200, 500, 700, 500, 200, 500, 700, 500, 200, 500] }) });
  await new Promise(r => setTimeout(r, Math.max(0, Math.min(80_000, end - Date.now()))));
  await dropOld();
}

// a page that was closed during a call: hang up for it (public/js/call.js); the login token is used once and not kept
self.addEventListener('message', event => {
  const { leave, token } = event.data || {};
  if (!/^[0-9a-f-]{36}$/.test(String(leave)) || typeof token !== 'string') return;
  event.waitUntil(fetch('/api/v1/calls/leave', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ call_id: leave }) }).catch(() => {}));
});

self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = {}; }
  const title = typeof d.title === 'string' && d.title ? d.title.slice(0, 80) : 'Alfrzo Ilm';
  const o = {
    body: typeof d.body === 'string' ? d.body.slice(0, 240) : '',
    icon: '/icons/icon-192.png?v=4', badge: '/icons/badge-96.png',
    tag: typeof d.tag === 'string' ? d.tag.slice(0, 64) : undefined,
    data: { url: safeUrl(d.url) },
  };
  event.waitUntil(d.call && o.tag ? callAlert(title, o, d.call.until) : Promise.all([self.registration.showNotification(title, o), dropOld()]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(safeUrl(event.notification.data?.url), self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = wins.find(w => new URL(w.url).origin === self.location.origin);
    if (same) { try { await same.focus(); } catch { /* ignore */ } try { await same.navigate(url); return; } catch { /* fall through */ } }
    await self.clients.openWindow(url);
  })());
});

