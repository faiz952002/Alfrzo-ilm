// Speed 2, in a real browser: the one-file bundle (server/bundle.js) gives every module exactly the same exports as
// its own file, and a page needs only two JavaScript requests (public config + bundle). No database is needed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from '../../server/server.js';
import { loadConfig } from '../../server/config.js';
const { chromium } = createRequire(import.meta.url)('playwright');

let server, base, browser;
before(async () => {
  server = createServer(loadConfig({}), { log() {}, warn() {}, error() {} });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

test('X1: every module in the bundle exports exactly the names (and kinds) of its own file', async () => {
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(base + '/__blank', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div><script src="/js/config.js"></script>' }));
  await page.goto(base + '/__blank');
  const url = (await (await fetch(base + '/')).text()).match(/src="(\/js\/app\.bundle\.js\?v=[^"]+)"/)[1];
  const code = await (await fetch(base + url)).text();
  // the bundle without its last line (which starts the app), plus a handle for this test
  await page.addScriptTag({ type: 'module', content: code.replace(/__azR\("app"\);\n$/, '') + '\nwindow.__az = { R: __azR, ids: [...__azD.keys()] };' });
  const res = await page.evaluate(async () => {
    const out = [];
    for (const id of window.__az.ids) {
      if (id === 'app') continue;   // the entry starts the app; nothing imports from it
      const shape = m => Object.keys(m).sort().map(k => k + ':' + typeof m[k]).join(',');
      out.push([id, shape(window.__az.R(id)), shape(await import(`/js/${id}.js`))]);
    }
    return out;
  });
  assert.ok(res.length >= 60, 'modules checked: ' + res.length);
  for (const [id, bundled, file] of res) assert.equal(bundled, file, id);
  assert.deepEqual(errors, []);
  await page.close();
});

test('X2: pages open from the bundle with two JavaScript requests and no errors', async () => {
  const page = await browser.newPage(); const errors = [], js = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { const u = new URL(r.url()); if (u.origin === base && u.pathname.startsWith('/js/')) js.push(u.pathname); });
  for (const p of ['/', '/privacy', '/categories', '/no-such-page']) {
    js.length = 0;
    await page.goto(base + p, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => !document.querySelector('.boot-fallback'));
    // two files. Once the service worker (offline reading) controls the page, Chromium may pass the preload and the
    // script through it separately (the versioned bundle then comes from the browser's cache, not a second download).
    assert.deepEqual([...new Set(js)].sort(), ['/js/app.bundle.js', '/js/config.js'], p);
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test('X3: a page that stays open takes a new version at a quiet moment, once, and never over a dialog or typed text', async () => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' }); const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let loads = 0; page.on('request', r => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) loads++; });
  // the server's answer to "which version do you serve?"
  let tag = null, asks = 0;
  await page.route(u => u.pathname === '/js/app.bundle.js', r => (r.request().method() !== 'HEAD' ? r.continue() : (asks++, tag ? r.fulfill({ status: 200, headers: { etag: `W/"b-${tag}"` } }) : r.continue())));
  await page.clock.install();
  await page.goto(base + '/'); await page.waitForFunction(() => !document.querySelector('.boot-fallback'));
  const back = async () => { await page.clock.fastForward(61_000); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await new Promise(r => setTimeout(r, 400)); };
  const inApp = p => page.evaluate(x => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, p);
  await back(); assert.equal(asks, 1, 'asked the server'); assert.equal(loads, 1, 'same version: nothing happens');
  await inApp('/privacy'); await page.waitForFunction(() => location.pathname === '/privacy'); assert.equal(loads, 1, 'in-app change of page');
  // a new version while a dialog (a call) is open: not touched, also not by a change of page
  tag = 'NEWVERSION01';
  await page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.id = 'call'; document.body.append(d); });
  await back(); assert.equal(loads, 1); await inApp('/'); await page.waitForFunction(() => location.pathname === '/'); assert.equal(loads, 1, 'a call is never cut off');
  // a message just before a change of page ("Payment received") stays readable: that change is an in-app one
  await page.evaluate(() => { document.getElementById('call').remove(); const d = document.createElement('div'); d.id = 'msg'; document.getElementById('toasts').append(d); });
  await inApp('/privacy'); await page.waitForFunction(() => location.pathname === '/privacy'); assert.equal(loads, 1, 'a message is not wiped away'); await page.evaluate(() => document.getElementById('msg').remove());
  // typed text: waits for the next change of page
  await page.evaluate(() => { document.body.dispatchEvent(new Event('input', { bubbles: true })); });
  await back(); assert.equal(loads, 1, 'typed text is not lost');
  await inApp('/terms'); await page.waitForURL(base + '/terms'); await page.waitForFunction(() => !document.querySelector('.boot-fallback')); assert.equal(loads, 2, 'the change of page loaded the new version');
  // the same new version again (old and new servers answering in turn): no second time
  await inApp('/'); await page.waitForFunction(() => location.pathname === '/'); await back(); assert.equal(loads, 2, 'once per version');
  // the next deploy: coming back to a waiting page is enough
  tag = 'NEWVERSION02'; await page.evaluate(() => sessionStorage.setItem('alfrzo.fresh', 'NEWVERSION01'));
  await page.goto(base + '/'); await page.waitForFunction(() => !document.querySelector('.boot-fallback')); loads = 0;
  await back(); await page.waitForFunction(() => sessionStorage.getItem('alfrzo.fresh') === 'NEWVERSION02'); assert.equal(loads, 1, 'loaded again by itself');
  assert.deepEqual(errors, []);
  await ctx.close();
});
