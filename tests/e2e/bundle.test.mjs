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
