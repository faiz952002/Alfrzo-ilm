// Service worker for Alfrzo Ilm (registered by js/app.js).
// Deliberately small, so nobody can ever be stuck on old app code or stale data:
//   * pages, code and data always come from the network - nothing of the app is cached;
//   * ONLY the small offline page (and its icon) is kept, shown when a page cannot be loaded without internet;
//   * phone / desktop alerts (Web Push, migration 022): show the alert; a tap opens the right page.
const OFFLINE = 'alfrzo-offline-v1';
const OFFLINE_FILES = ['/offline.html', '/icons/icon-192.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(OFFLINE).then(c => c.addAll(OFFLINE_FILES)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== OFFLINE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// only page loads (navigation) are looked at; when the network fails, the offline page is shown instead of the
// browser's error page. Everything else goes straight to the network as if there were no service worker.
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.mode !== 'navigate' || req.method !== 'GET') return;
  event.respondWith(fetch(req).catch(async () => (await caches.match('/offline.html', { cacheName: OFFLINE })) || Response.error()));
});

const safeUrl = u => (typeof u === 'string' && /^\/(?!\/)/.test(u) ? u : '/notifications');

self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = {}; }
  const title = typeof d.title === 'string' && d.title ? d.title.slice(0, 80) : 'Alfrzo Ilm';
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === 'string' ? d.body.slice(0, 240) : '',
    icon: '/icons/icon-192.png', badge: '/icons/badge-96.png',
    tag: typeof d.tag === 'string' ? d.tag.slice(0, 64) : undefined,
    data: { url: safeUrl(d.url) },
  }));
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

