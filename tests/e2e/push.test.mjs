// Browser tests for Phase 9: installable app + phone / desktop alerts (Web Push, migration 022).
// Real Chromium -> our server -> real PostgREST -> real PostgreSQL with RLS (disposable test database only; see harness.mjs).
// Headless Chromium has no connection to a real push service, so ONLY the browser's PushManager is replaced by a
// stand-in that returns a subscription with real P-256 keys made by this test; everything else is real: the Settings
// switch, push_subscribe under RLS, the queue trigger, the server worker reading the queue through PostgREST with the
// service role, RFC 8291 encryption (decrypted here with the device's private key), the service worker showing the
// alert (delivered through the DevTools protocol) and opening the right page, sign-out removing the device,
// the offline page, the manifest and icons, and the Install button.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { startStack, sql, SERVICE } from './harness.mjs';
import { supabaseClient } from '../../server/upstream.js';
import { pushWorker } from '../../server/push/worker.js';
import { encrypt } from '../../server/push/webpush.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser, ctx, page; const errors = [];
const PW = 'Passw0rd!x';
const shot = async name => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const go = p => page.goto(stack.url + p);
const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const AUTH = crypto.randomBytes(16);
const EP = 'https://fcm.googleapis.com/fcm/send/e2e-device:APA91b_test';
let UID;
const poll = async fn => { for (let i = 0; i < 40; i++) { const v = await page.evaluate(fn); if (v) return v; await page.waitForTimeout(200); } return null; };

function decrypt(body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ua.computeSecret(asPublic), AUTH, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic]), 32));
  const key = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', key, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return JSON.parse(out.subarray(0, out.length - 1).toString());
}

before(async () => {
  stack = await startStack({ appCfg: { SUPABASE_SERVICE_ROLE_KEY: SERVICE } });
  // the full Chromium in headless mode: the old headless shell always reports notifications as 'denied'
  browser = await chromium.launch({ channel: 'chromium' });
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  await ctx.grantPermissions(['notifications'], { origin: stack.url });
  await ctx.addInitScript(({ ep, p256dh, auth }) => {
    try { localStorage.setItem('askdeen.lang', 'en'); } catch {}
    // stand-in for the browser's push service connection (see the file header)
    const state = window.__push = { sub: null, unsubscribed: 0, subscribeCalls: 0, key: null };
    const make = key => ({ endpoint: ep, options: { applicationServerKey: key },
      toJSON: () => ({ endpoint: ep, expirationTime: null, keys: { p256dh, auth } }),
      unsubscribe: async () => { state.unsubscribed++; state.sub = null; try { localStorage.removeItem('__pushsub'); } catch {} return true; } });
    try { if (localStorage.getItem('__pushsub')) state.sub = make(null); } catch {}
    PushManager.prototype.getSubscription = async () => state.sub;
    PushManager.prototype.subscribe = async opts => { state.subscribeCalls++; state.key = btoa(String.fromCharCode(...new Uint8Array(opts.applicationServerKey))); state.sub = make(opts.applicationServerKey.buffer || opts.applicationServerKey); try { localStorage.setItem('__pushsub', '1'); } catch {} return state.sub; };
  }, { ep: EP, p256dh: ua.getPublicKey().toString('base64url'), auth: AUTH.toString('base64url') });
  page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await go('/signup');
  await page.fill('#nm', 'Push Member'); await page.fill('#em', 'push@example.com'); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
  UID = sql(`select id from auth.users where email='push@example.com'`);
  sql(`update profiles set language='en' where id='${UID}'`);
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('A1: manifest, PNG icons and the offline page are served; the page links them', async () => {
  const m = await fetch(stack.url + '/manifest.webmanifest');
  assert.equal(m.headers.get('content-type'), 'application/manifest+json');
  assert.equal(m.headers.get('cache-control'), 'no-cache', 'a new icon is seen at once, not a day later');
  const man = await m.json();
  assert.equal(man.display, 'standalone'); assert.equal(man.id, '/'); assert.equal(man.start_url, '/');
  const sizes = man.icons.filter(i => i.type === 'image/png').map(i => `${i.sizes}:${i.purpose}`).sort();
  assert.deepEqual(sizes, ['192x192:any', '192x192:maskable', '512x512:any', '512x512:maskable']);
  assert.ok([...man.icons, ...man.shortcuts.flatMap(s => s.icons)].every(i => i.src.endsWith('.png?v=4')), 'the new pictures, not a copy the phone kept');
  for (const ic of [...man.icons, { src: '/icons/apple-touch-icon.png' }, { src: '/icons/badge-96.png' }]) {
    const r = await fetch(stack.url + ic.src); assert.equal(r.status, 200, ic.src);
    if (ic.src.split('?')[0].endsWith('.png')) {
      const b = Buffer.from(await r.arrayBuffer()); assert.equal(b.subarray(1, 4).toString(), 'PNG');
      if (ic.sizes) assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, ic.sizes, ic.src);
    }
  }
  assert.equal((await fetch(stack.url + '/offline.html')).status, 200);
  assert.equal(await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), '/icons/apple-touch-icon.png?v=4');
  assert.ok(man.shortcuts.some(s => s.url === '/ask'));
});

test('A2: the server gives browsers the PUBLIC alert key only', async () => {
  const cfg = await page.evaluate(() => window.ASKDEEN.PUSH);
  assert.equal(cfg.enabled, true); assert.equal(cfg.key, stack.cfg.push.vapid.publicKey);
  const js = await (await fetch(stack.url + '/js/config.js')).text();
  assert.ok(!js.includes(SERVICE)); assert.ok(!js.includes(stack.cfg.push.vapid.key.export({ format: 'jwk' }).d));
});

test('A3: Settings - switching phone alerts on saves this device for this member only (with the server key)', async () => {
  await go('/settings'); await page.waitForSelector('#push-sw');
  await page.waitForFunction(() => !document.querySelector('#push-sw').disabled);
  assert.equal(await page.isChecked('#push-sw'), false);
  await shot('a3-settings-off');
  await page.click('label.switch:has(#push-sw)');
  await page.waitForSelector('#toasts .toast:has-text("Alerts are on")');
  assert.equal(await page.isChecked('#push-sw'), true);
  assert.equal(await page.evaluate(() => window.__push.key.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')), stack.cfg.push.vapid.publicKey);
  assert.equal(sql(`select user_id||'|'||endpoint from push_subscriptions`), `${UID}|${EP}`);
  await go('/settings'); await page.waitForFunction(() => document.querySelector('#push-sw')?.checked === true, null, { timeout: 8000 });
  await page.locator('#notifications').scrollIntoViewIfNeeded(); await shot('a3-settings-on');
});

test('A4: a new notification reaches the device: queued, sent by the server worker, readable only with the device key', async () => {
  const q = sql(`insert into questions(user_id,category_id,title,body,status) values ('${UID}',(select id from categories where slug='zakat'),'Zakat on savings for one year?','Test body','open') returning id`).split('\n')[0];
  sql(`insert into notifications(user_id,type,data,link) values ('${UID}','answer','{"scholar":"Mufti Push"}','/q/${q}')`);
  assert.equal(sql(`select count(*) from push_outbox`), '1');
  const sent = [];
  const sb = supabaseClient({ ...stack.cfg, serviceKey: SERVICE });
  const w = pushWorker(stack.cfg, { sb, vapid: stack.cfg.push.vapid, log: { warn: m => errors.push(m) },
    send: async (dev, payload) => { sent.push({ dev, body: encrypt(JSON.stringify(payload), dev) }); return { status: 201 }; } });
  const st = await w.round();
  assert.equal(st.sent, 1); assert.equal(sent[0].dev.endpoint, EP);
  assert.deepEqual(decrypt(sent[0].body), { title: 'Alfrzo Ilm', body: 'Mufti Push answered your question.', url: `/q/${q}`, tag: sent[0].dev && decrypt(sent[0].body).tag });
  assert.match(decrypt(sent[0].body).tag, /^n-[0-9a-f-]{36}$/);
  assert.equal(sql(`select count(*) from push_outbox`), '0');
  assert.equal((await w.round()).sent, 1, 'nothing new: nothing sent again');
  // a device the push service reports as gone is removed
  sql(`insert into notifications(user_id,type,data) values ('${UID}','system','{}')`);
  const w2 = pushWorker(stack.cfg, { sb, vapid: stack.cfg.push.vapid, log: {}, send: async () => ({ status: 410 }) });
  assert.equal((await w2.round()).dropped, 1);
  assert.equal(sql(`select count(*) from push_subscriptions`), '0');
  await page.evaluate(() => { window.__push.sub = null; try { localStorage.removeItem('__pushsub'); } catch {} });
});

test('A5: the service worker shows the alert with links to this site only (a link to another site is replaced)', async () => {
  await go('/settings'); await page.waitForSelector('#push-sw');
  await page.waitForFunction(() => !document.querySelector('#push-sw').disabled);
  assert.equal(await page.isChecked('#push-sw'), false, 'the removed device shows as off');
  await page.click('label.switch:has(#push-sw)'); await page.waitForSelector('#toasts .toast:has-text("Alerts are on")');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  const regs = []; cdp.on('ServiceWorker.workerRegistrationUpdated', e => regs.push(...e.registrations));
  await page.waitForTimeout(500);
  const reg = regs.find(r => r.scopeURL.startsWith(stack.url)); assert.ok(reg, 'service worker registered on this site');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: stack.url, registrationId: reg.registrationId, data: JSON.stringify({ title: 'Alfrzo Ilm', body: 'You have a new message.', url: '/notifications', tag: 'n-x' }) });
  const shown = await poll(async () => {
    const n = await (await navigator.serviceWorker.ready).getNotifications(); return n.length ? { title: n[0].title, body: n[0].body, tag: n[0].tag, url: n[0].data?.url, icon: n[0].icon } : null;
  });
  assert.deepEqual({ ...shown, icon: new URL(shown.icon).pathname }, { title: 'Alfrzo Ilm', body: 'You have a new message.', tag: 'n-x', url: '/notifications', icon: '/icons/icon-192.png' });
  // a link to another site in an alert is never followed
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: stack.url, registrationId: reg.registrationId, data: JSON.stringify({ body: 'x', url: 'https://evil.example/', tag: 'n-y' }) });
  const url2 = await poll(async () => {
    const n = (await (await navigator.serviceWorker.ready).getNotifications()).find(x => x.tag === 'n-y'); return n ? n.data.url : null;
  });
  assert.equal(url2, '/notifications');
  // nor "/\\host" (a browser reads the backslash as a slash: another site)
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: stack.url, registrationId: reg.registrationId, data: JSON.stringify({ body: 'x', url: '/\\evil.example/', tag: 'n-z' }) });
  const url3 = await poll(async () => {
    const n = (await (await navigator.serviceWorker.ready).getNotifications()).find(x => x.tag === 'n-z'); return n ? n.data.url : null;
  });
  assert.equal(url3, '/notifications');
  // the alert of an incoming call: it stays on the screen, open pages are told to ring at once, and it goes when the call is over
  await page.evaluate(() => { window.__told = 0; navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'ring') window.__told++; }); });
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: stack.url, registrationId: reg.registrationId, data: JSON.stringify({ title: 'Incoming voice call', body: 'Ali', url: '/calls', tag: 'call-1', call: { until: Date.now() + 2500 } }) });
  const ring = await poll(async () => { const n = (await (await navigator.serviceWorker.ready).getNotifications()).find(x => x.tag === 'call-1'); return n ? { url: n.data.url, stays: n.requireInteraction, silent: n.silent } : null; });
  assert.deepEqual(ring, { url: '/calls', stays: true, silent: true }, 'silent only because the page in front rings itself'); assert.equal(await page.evaluate(() => window.__told), 1);
  await page.waitForFunction(async () => !(await (await navigator.serviceWorker.ready).getNotifications()).some(x => x.tag === 'call-1'), null, { timeout: 8000 });
});

test('A6: switching alerts off removes the device; signing out also removes it (shared phone)', async () => {
  await go('/settings'); await page.waitForFunction(() => document.querySelector('#push-sw')?.checked === true, null, { timeout: 8000 });
  await page.click('label.switch:has(#push-sw)'); await page.waitForSelector('#toasts .toast:has-text("Alerts are off")');
  assert.equal(sql(`select count(*) from push_subscriptions`), '0');
  assert.ok(await page.evaluate(() => window.__push.unsubscribed) >= 1);
  await page.click('label.switch:has(#push-sw)'); await page.waitForSelector('#toasts .toast:has-text("Alerts are on")');
  assert.equal(sql(`select count(*) from push_subscriptions where user_id='${UID}'`), '1');
  await go('/profile'); await page.click('button.btn:has-text("Log out")');
  await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
  for (let i = 0; i < 20 && sql(`select count(*) from push_subscriptions`) !== '0'; i++) await page.waitForTimeout(150);
  assert.equal(sql(`select count(*) from push_subscriptions`), '0', 'the next person on this phone gets none of this member\'s alerts');
});

test('A7: Install - button when the browser offers it; otherwise how-to text', async () => {
  await go('/login'); await page.fill('#em', 'push@example.com'); await page.fill('#pw', PW);
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname !== '/login', null, { timeout: 8000 });
  await go('/settings'); await page.waitForSelector('#app');
  assert.match(await page.locator('#app').innerText(), /Install app|Add to Home screen/);
  assert.equal(await page.locator('#install-app').count(), 0);
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' });
    dispatchEvent(e);
  });
  await page.waitForSelector('#install-app');
  await page.locator('#app').scrollIntoViewIfNeeded(); await shot('a7-install');
  await page.click('#install-app');
  assert.equal(await page.evaluate(() => window.__prompted), true);
  await page.waitForFunction(() => !document.querySelector('#install-app'));
});

test('A8: without internet a page load shows the offline page (only app code is kept besides it - no API answers, no personal data)', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(k + ' ' + new URL(r.url).pathname); return out.sort(); });
  assert.deepEqual(cached.filter(x => x.startsWith('alfrzo-offline-v2 ')), ['alfrzo-offline-v2 /icons/icon-192.png', 'alfrzo-offline-v2 /offline.html']);
  // no reading page opened yet: the reading copy holds only the app page itself, its code and styles, the pictures of the
  // design (the same public files for everyone, on every page: js/night.js) and the public Quran files of the verse of the
  // day that Home shows (js/pages/home.js), the three small fonts of Home, and the list and small photos of the newest articles that Home shows -
  // never an API answer or anything personal
  assert.deepEqual(cached.filter(x => !x.startsWith('alfrzo-offline-v2 ') && !/^alfrzo-read-v1 \/(js|css)\//.test(x) && !/^alfrzo-read-v1 \/img\/quran\/[a-z-]+\.webp$/.test(x) && x !== 'alfrzo-read-v1 /__read-shell'
    && !/^alfrzo-read-v1 \/fonts\/(Carlito-[47]00|Caladea-700)\.woff2$/.test(x)
    && !/^alfrzo-read-v1 \/(data\/articles\/index\.json\.gz|img\/articles\/[a-z-]+-s\.webp)$/.test(x)
    && !/^alfrzo-read-v1 \/data\/quran\/(\d+\.json\.gz|index\.json|tr\/index\.json|tr\/[a-z_]+\/\d+\.json\.gz)$/.test(x)), []);
  await ctx.setOffline(true);
  await page.goto(stack.url + '/scholars').catch(() => {});
  await page.waitForSelector('text=You are offline', { timeout: 8000 });
  await shot('a8-offline');
  await ctx.setOffline(false);
  await page.goto(stack.url + '/scholars'); await page.waitForSelector('#root .topbar', { timeout: 8000 });
  assert.deepEqual(errors, []);
});

test('A10: first visit at Home, then the Quran opened inside the app (no page load): it can be read offline', async () => {
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p2 = await c2.newPage();
  p2.on('pageerror', e => errors.push('A10: ' + e.message));
  await p2.goto(stack.url + '/'); await p2.evaluate(() => navigator.serviceWorker.ready);
  await p2.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 });
  await p2.click('nav.bottomnav a[href="/quran"]'); await p2.waitForSelector('.qr-row'); await p2.click('.qn-all');
  await p2.click('.qr-row[data-n="112"]'); await p2.waitForSelector('.qr-aya');
  await c2.setOffline(true);
  await p2.reload(); await p2.waitForSelector('.qr-aya', { timeout: 8000 });
  assert.equal(await p2.locator('.qr-aya').count(), 4);
  await c2.setOffline(false); await c2.close();
  assert.deepEqual(errors, []);
});

test('A9: a surah or hadith book read once can be read again without internet, the daily tools open offline; other pages still show the offline page', async () => {
  const { readFileSync } = await import('node:fs'); const { gunzipSync } = await import('node:zlib');
  const s112 = JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/quran/112.json.gz', import.meta.url))));
  await page.evaluate(() => navigator.serviceWorker.ready);
  await go('/quran'); await page.waitForSelector('.qr-row');
  await go('/quran/112'); await page.waitForSelector('.qr-aya');
  await go('/hadith/nawawi/1'); await page.waitForSelector('.hd-card');
  const kept = await page.evaluate(async () => (await (await caches.open('alfrzo-read-v1')).keys()).map(r => new URL(r.url).pathname));
  for (const f of ['/__read-shell', '/data/quran/index.json', '/data/quran/112.json.gz', '/data/hadith/nawawi/1.json.gz']) assert.ok(kept.includes(f), f);
  assert.ok(kept.every(p => /^\/(__read-shell|js\/|css\/|fonts\/|img\/quran\/|data\/(quran|hadith|dua|names)\/|data\/articles\/index\.json\.gz$|img\/articles\/[a-z-]+-s\.webp$)/.test(p)), 'nothing else is kept: ' + kept.join(' '));

  await ctx.setOffline(true);
  await page.goto(stack.url + '/quran/112'); await page.waitForSelector('.qr-aya', { timeout: 8000 });
  assert.equal(await page.locator('.qr-aya').count(), s112.length);
  assert.equal(await page.$eval('#v-1 .qr-ar', e => e.childNodes[0].nodeValue), s112[0]);
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-row', { timeout: 8000 });
  await page.waitForSelector('.mq-wait.bad button', { timeout: 8000 });   // the page of 112 in the Mushaf was not opened before: said so, with "try again"
  await page.goto(stack.url + '/quran?p=1'); await page.waitForSelector('.mq.ready .mq-page', { timeout: 8000 });   // a page seen before opens, with its own font
  assert.equal(await page.evaluate(() => [...document.fonts].some(f => f.family.includes('UthmanicHafs') && f.status === 'loaded')), true);
  await page.goto(stack.url + '/hadith/nawawi/1'); await page.waitForSelector('.hd-card', { timeout: 8000 });
  await shot('a9-offline-hadith');
  // a surah not read yet: the page says it could not be loaded (and offers to try again)
  await page.goto(stack.url + '/quran/113'); await page.waitForSelector('text=The Quran could not be loaded', { timeout: 8000 });
  // the daily tools work on the phone alone: they open offline too (prayer times, calendar, tasbeeh, Qibla, zakat)
  await page.evaluate(() => localStorage.setItem('az.daily.v1', JSON.stringify({ place: { name: 'Dhanbad', lat: 23.7957, lng: 86.4304, tz: 'Asia/Kolkata' } })));
  for (const [p, sel] of [['/daily', '.dy-links a'], ['/prayer', '.dy-times li'], ['/calendar', '.dy-cal'], ['/tasbeeh', '.tb-num'], ['/qibla', '.qb-dial'], ['/zakat', '.zk-pill']]) {
    await page.goto(stack.url + p).catch(() => {}); await page.waitForSelector(sel, { timeout: 8000 });
  }
  assert.equal(await page.locator('text=You are offline').count(), 0);
  await page.goto(stack.url + '/prayer'); await page.waitForSelector('.dy-times li'); assert.equal(await page.locator('.dy-times li').count() >= 5, true);
  await shot('a9-offline-prayer');
  // any other page: the offline page, as before
  await page.goto(stack.url + '/scholars').catch(() => {}); await page.waitForSelector('text=You are offline', { timeout: 8000 });
  await ctx.setOffline(false);
  await go('/quran/113'); await page.waitForSelector('.qr-aya');
  assert.deepEqual(errors, []);
});
