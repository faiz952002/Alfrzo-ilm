// Speed 2: all JavaScript as one file (server/bundle.js), long browser caching of the versioned bundle and
// stylesheet, and the kill switch JS_BUNDLE=0. No network, no database, no browser
// (the browser check that every module keeps exactly its exports is tests/e2e/bundle.test.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { buildBundle, jsBundle } from '../server/bundle.js';
import { createServer } from '../server/server.js';
import { loadConfig } from '../server/config.js';

const PUB = new URL('../public/', import.meta.url).pathname;
const quiet = { log() {}, warn() {}, error() {} };

test('B1: every module the app can load is in the bundle, once; the result is valid JavaScript with a stable hash', () => {
  const a = buildBundle(PUB), b = buildBundle(PUB);
  assert.equal(a.hash, b.hash); assert.equal(a.code, b.code);
  assert.equal(new Set(a.modules).size, a.modules.length);
  for (const m of ['app.js', 'store.js', 'ui.js', 'callnow.js', 'pay.js']) assert.ok(a.modules.includes(m), m);
  // every page the router can open (app.js: import(`./pages/${...}.js`))
  for (const f of fs.readdirSync(path.join(PUB, 'js', 'pages'))) assert.ok(a.modules.includes('pages/' + f), f);
  assert.ok(!a.modules.includes('config.js'), 'config.js is made per server from the environment');
  assert.doesNotThrow(() => new vm.Script(a.code));
  assert.ok(!/^\s*(import|export)\s/m.test(a.code), 'no import/export statement is left');
  assert.match(a.code, /__azR\("app"\);\n$/);
});

test('B2: anything the bundler does not understand turns the bundle off (warning), it never makes a wrong file', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'azb-'));
  fs.mkdirSync(path.join(tmp, 'js'));
  const cases = {
    'export { a as b };': /unsupported export/,
    'export const A = 0.025, B = { x: 1 };': /one export const per line/,
    "import x from './b.js';": /unsupported import/,
    "import * as x from './b.js';": /unsupported import/,
    "import { a } from './missing.js';": /missing file/,
    'const u = import.meta.url;': /import\.meta/,
    'const m = await import(name);': /computed path/,
    'export default () => 1;': /unsupported export/,
  };
  for (const [src, why] of Object.entries(cases)) {
    fs.writeFileSync(path.join(tmp, 'js', 'app.js'), src + '\n');
    fs.writeFileSync(path.join(tmp, 'js', 'b.js'), 'export const a = 1;\n');
    const warns = [];
    assert.equal(jsBundle(tmp, { warn: w => warns.push(w) }), null, src);
    assert.match(warns.join(' '), why, src);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('B3: imports, renamed imports, default exports and import() behave as before', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'azb-'));
  fs.mkdirSync(path.join(tmp, 'js', 'pages'), { recursive: true });
  const w = (f, s) => fs.writeFileSync(path.join(tmp, 'js', f), s);
  w('app.js', [
    "import { one, two as deux } from './lib.js';",
    "import './side.js';",
    'export function run(name) { return import(`./pages/${name}.js`).then(async m => (await m.default()) + one + deux()); }',
    'globalThis.out.app = run;',
  ].join('\n'));
  w('lib.js', "globalThis.out.order.push('lib');\nexport const one = 1;\nexport function two() { return 2; }\n");
  w('side.js', "import { one } from './lib.js';\nglobalThis.out.order.push('side' + one);\n");
  w('pages/home.js', "import { one } from '../lib.js';\nexport default async function home() { return 'home' + one; }\n");
  const b = buildBundle(tmp);
  const out = { order: [] }; vm.runInNewContext(b.code, { out, setTimeout });
  assert.deepEqual(out.order, ['lib', 'side1'], 'a module runs once, its imports first');
  fs.rmSync(tmp, { recursive: true, force: true });
  // like a real import(), the page arrives in a later task: a run of promise steps alone never delivers it
  let got = false; const first = out.app('home').then(v => { got = true; return v; });
  for (let i = 0; i < 50; i++) await Promise.resolve();
  assert.equal(got, false, 'import() must not resolve within the current task');
  return Promise.all([
    first.then(v => assert.equal(v, 'home112')),
    out.app('nope').then(() => assert.fail('should reject'), e => assert.match(e.message, /Module not found: pages\/nope/)),
  ]);
});

let on, off, baseOn, baseOff;
before(async () => {
  on = createServer(loadConfig({}), quiet); off = createServer(loadConfig({ JS_BUNDLE: '0' }), quiet);
  await Promise.all([on, off].map(s => new Promise(r => s.listen(0, '127.0.0.1', r))));
  baseOn = `http://127.0.0.1:${on.address().port}`; baseOff = `http://127.0.0.1:${off.address().port}`;
});
after(() => { on?.close(); off?.close(); });

test('B4: pages load the one versioned bundle and stylesheet; the browser may keep both for a year', async () => {
  const html = await (await fetch(baseOn + '/scholars')).text();
  const [, js] = html.match(/<script type="module" src="(\/js\/app\.bundle\.js\?v=[\w-]{12})"><\/script>/) || [];
  assert.ok(js, 'bundle script tag');
  assert.ok(html.includes(`<link rel="modulepreload" href="${js}">`));
  assert.ok(!/modulepreload" href="\/js\/pages\//.test(html), 'no separate module list');
  assert.ok(html.includes('<script src="/js/config.js"></script>'), 'public config stays a separate, uncached file');
  const [, css] = html.match(/<link rel="stylesheet" href="(\/css\/app\.css\?v=[\w-]{12})">/) || [];
  assert.ok(css, 'versioned stylesheet');

  const r = await fetch(baseOn + js, { headers: { 'Accept-Encoding': 'br' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(r.headers.get('content-type'), 'text/javascript; charset=utf-8');
  assert.equal(r.headers.get('vary'), 'Accept-Encoding');
  assert.equal(r.headers.get('content-encoding'), 'br');
  const code = await r.text();   // (fetch undoes the compression itself)
  assert.equal(code, buildBundle(PUB).code);
  const g = await fetch(baseOn + js, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(g.headers.get('content-encoding'), 'gzip'); assert.equal(await g.text(), code);
  assert.equal((await fetch(baseOn + js, { headers: { 'If-None-Match': r.headers.get('etag') } })).status, 304);
  // an old or missing version is still answered (with the current code) but must be checked again every time
  const old = await fetch(baseOn + '/js/app.bundle.js?v=old', { headers: { 'Accept-Encoding': 'identity' } });
  assert.equal(old.headers.get('cache-control'), 'no-cache'); assert.equal(await old.text(), code);

  const c = await fetch(baseOn + css); await c.text();
  assert.equal(c.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  const plain = await fetch(baseOn + '/css/app.css?v=wrong'); await plain.text();
  assert.equal(plain.headers.get('cache-control'), 'public, max-age=300');
  // the separate files are still there (pages already open in a browser keep working after a deploy)
  const app = await fetch(baseOn + '/js/app.js'); assert.equal(app.status, 200); assert.equal(app.headers.get('cache-control'), 'public, max-age=300'); await app.text();
});

test('B5: JS_BUNDLE=0 brings back the separate files and per-page list exactly as before', async () => {
  const html = await (await fetch(baseOff + '/scholars')).text();
  assert.ok(html.includes('<script type="module" src="/js/app.js"></script>'));
  assert.match(html, /<link rel="modulepreload" href="\/js\/pages\/scholars\.js">/);
  assert.ok(!html.includes('app.bundle.js'));
  const r = await fetch(baseOff + '/js/app.bundle.js'); assert.equal(r.status, 404); await r.text();
});

test('B6: a file read once is served from memory, and a changed file is read again', async () => {
  const f = path.join(PUB, 'img', '__bundle-test.txt');
  try {
    fs.writeFileSync(f, 'one');
    assert.equal(await (await fetch(baseOn + '/img/__bundle-test.txt')).text(), 'one');
    fs.writeFileSync(f, 'two!'); const t = new Date(Date.now() + 5000); fs.utimesSync(f, t, t);
    assert.equal(await (await fetch(baseOn + '/img/__bundle-test.txt')).text(), 'two!');
  } finally { fs.rmSync(f, { force: true }); }
});
