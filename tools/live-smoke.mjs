#!/usr/bin/env node
// READ-ONLY smoke test of a running Alfrzo Ilm site, as a signed-out visitor would see it.
//   node tools/live-smoke.mjs https://alfrzo-ilm.onrender.com [--shots DIR] [--json]
// What it does: opens public pages in Chromium (phone size), reads /api/health and the public /js/config.js, checks the
// security headers, and records page errors, failed requests and sideways scrolling. It infers which migrations are
// present from what the pages themselves request (017 articles, 018 profile/reviews, 021 search), and
// asks the database directly, as a visitor, for the members-only functions of 019 and 022 - 027 (each must exist and refuse
// visitors; the tables must refuse visitors too).
// What it never does: sign in, submit a form, click a button that changes something, or send any key of its own.
// The browser key is only checked for its TYPE (publishable / anon) and never printed. Exit code 1 if a check fails.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');
const args = process.argv.slice(2);
const base = (args.find(a => /^https?:\/\//.test(a)) || '').replace(/\/+$/, '');
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : '';
const asJson = args.includes('--json');
if (!base) { console.error('usage: node tools/live-smoke.mjs <site URL> [--shots DIR] [--json]'); process.exit(2); }
const u0 = new URL(base);
if (u0.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(u0.hostname)) { console.error('only https sites (or localhost)'); process.exit(2); }

const results = [];   // { level: 'ok' | 'warn' | 'fail', check, detail }
const ok = (check, detail = '') => results.push({ level: 'ok', check, detail });
const warn = (check, detail = '') => results.push({ level: 'warn', check, detail });
const fail = (check, detail = '') => results.push({ level: 'fail', check, detail });
const get = async (p, opts = {}) => { const r = await fetch(base + p, { redirect: 'manual', ...opts }); return { status: r.status, headers: r.headers, text: await r.text() }; };

// ---- server: health, headers, public config ----------------------------------------------------------------
const health = await get('/api/health').catch(e => ({ status: 0, text: e.message }));
let hj = {}; try { hj = JSON.parse(health.text); } catch {}
if (health.status === 200 && hj.ok) ok('health', `/api/health ok; supabase=${hj.supabase}; payments=${hj.payments}`); else fail('health', `/api/health -> ${health.status}`);
if (hj.supabase === false) fail('supabase configured', 'health says supabase=false');

const home = await get('/');
const hd = n => home.headers.get(n) || '';
const csp = hd('content-security-policy');
for (const [name, good] of [['content-security-policy', !!csp], ['strict-transport-security', u0.protocol !== 'https:' || /max-age=\d{7,}/.test(hd('strict-transport-security'))],
  ['x-content-type-options', hd('x-content-type-options') === 'nosniff'], ['frame-ancestors none', /frame-ancestors 'none'/.test(csp)],
  ['geolocation own site only (prayer times)', /geolocation=\(self\)/.test(hd('permissions-policy'))]]) (good ? ok : fail)('header: ' + name);

const cfgJs = await get('/js/config.js');
let pub = {}; try { pub = JSON.parse(cfgJs.text.match(/window\.ASKDEEN\s*=\s*(\{[\s\S]*\});/)[1]); } catch { fail('public config', 'cannot read /js/config.js'); }
const key = String(pub.SUPABASE_ANON_KEY || '');
const keyType = key.startsWith('sb_') ? key.split('_')[1] : (() => { try { return 'jwt role ' + JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role; } catch { return 'unknown'; } })();
if (/^(publishable|jwt role anon)$/.test(keyType)) ok('browser key is public', keyType); else fail('browser key is public', `type: ${keyType} (must be publishable / anon)`);
if (/service_role|sb_secret_|RAZORPAY_KEY_SECRET|LIVEKIT_API_SECRET/i.test(cfgJs.text)) fail('no secret in public config'); else ok('no secret in public config');
const lk = String(pub.LIVEKIT_URL || '');
if (!lk) warn('LiveKit', 'LIVEKIT_URL not set (in-app calls off)');
else if (/test/i.test(new URL(lk).hostname)) warn('LiveKit', `browser connects to ${new URL(lk).hostname} - looks like a TEST project`);
else ok('LiveKit', new URL(lk).hostname);
ok('payments in browser config', pub.PAYMENTS?.enabled ? 'enabled' : 'disabled');
// Phase 12: once Razorpay keys are set, the server, the browser config and the page rules must all agree
if (!!pub.PAYMENTS?.enabled !== !!hj.payments) fail('payments agree', `health payments=${hj.payments}, browser config enabled=${!!pub.PAYMENTS?.enabled}`);
if (pub.PAYMENTS?.enabled) {
  const p = pub.PAYMENTS;
  if (Number.isInteger(p.amountPaise) && p.amountPaise > 0 && p.days > 0 && p.currency === 'INR') ok('premium price', `${p.amountPaise / 100} ${p.currency} for ${p.days} days`);
  else fail('premium price', JSON.stringify(p));
  const rzCsp = /script-src[^;]*https:\/\/checkout\.razorpay\.com/.test(csp) && /frame-src[^;]*https:\/\/api\.razorpay\.com/.test(csp) && /connect-src[^;]*https:\/\/api\.razorpay\.com/.test(csp);
  (rzCsp ? ok : fail)('page rules allow Razorpay checkout');
}

// ---- pages, as a signed-out visitor on a phone ------------------------------------------------------------
const PAGES = ['/', '/explore', '/qa', '/scholars', '/ulama', '/categories', '/search', '/search?q=zakat', '/reels', '/premium', '/privacy', '/login', '/signup', '/call-test', '/hub', '/admin'];
const seen = new Map();          // "GET /rest/v1/x" -> last status
const cols = {};                 // view -> column names (from the pages' own responses)
let publicReel = false;          // a reel video was served from the PUBLIC bucket address (only possible before 015)
const browser = await chromium.launch();
const pageReport = [];
async function visit(lang, p) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message.slice(0, 140)));
  page.on('response', async r => {
    const u = new URL(r.url());
    if (r.ok() && /\/rest\/v1\/(categories|scholar_directory)$/.test(u.pathname) && !cols[u.pathname.split('/').pop()]) {
      try { const j = await r.json(); if (j?.[0]) cols[u.pathname.split('/').pop()] = Object.keys(j[0]); } catch {}
    }
    if (/\/storage\/v1\/object\/public\//.test(u.pathname) && r.status() < 400) publicReel = true;
    if (/\/(rest|storage)\/v1\//.test(u.pathname)) seen.set(`${r.request().method()} ${u.pathname.replace(/\/sign\/.*/, '/sign/…')}`, r.status());
    if (r.status() >= 400 && !/\/rest\/v1\//.test(u.pathname) && !/\/storage\/v1\/object\/sign\//.test(u.pathname)) errs.push(`${r.status()} ${u.host === u0.host ? '' : u.host}${u.pathname.replace(/\/sign\/.*/, '/sign/…')}`);
  });
  await page.goto(base + p, { waitUntil: 'load', timeout: 90000 }).catch(e => errs.push('navigation: ' + e.message.slice(0, 100)));
  // pages keep a realtime connection open, so "network idle" may never come: wait a little for the page's own requests
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const info = await page.evaluate(() => ({ path: location.pathname, h1: document.querySelector('main h1, h1')?.textContent?.trim() || '',
    hscroll: document.documentElement.scrollWidth > innerWidth + 1, tabs: document.querySelectorAll('.gs-tab').length,
    ulFilters: document.querySelectorAll('.ul-list') .length ? document.querySelectorAll('.chips .chip').length : -1, reelGone: document.querySelectorAll('.reel-gone').length })).catch(() => ({}));
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${lang}${p.replace(/[^a-z0-9]+/gi, '_')}.png`) }).catch(() => {}); }
  await ctx.close();
  pageReport.push({ lang, page: p, ...info, errors: errs });
  return info;
}
for (const p of PAGES) await visit('en', p);
// one category group page (it lists the group's articles when 017 is present)
{
  const b2 = await browser.newContext(); const pg = await b2.newPage();
  await pg.goto(base + '/categories', { waitUntil: 'load', timeout: 90000 }).catch(() => {});
  const g = await pg.waitForSelector('main a[href^="/c/"]', { timeout: 15000 }).then(a => a.getAttribute('href')).catch(() => null);
  await b2.close();
  if (g) await visit('en', g); else warn('category group page', 'no group link on /categories (category groups come with 016)');
}
for (const q of ['ज़कात', 'زکوٰۃ', 'زكاة', 'namaz']) await visit('hi', '/search?q=' + encodeURIComponent(q));
await browser.close();

for (const r of pageReport) {
  const where = `${r.lang} ${decodeURIComponent(r.page)}`;
  if (r.errors.length) (r.errors.some(e => /pageerror|navigation/.test(e)) ? fail : warn)(`page ${where}`, r.errors.join('; '));
  else ok(`page ${where}`, r.h1);
  if (r.hscroll) fail(`phone width ${where}`, 'sideways scrolling');
}
for (const p of ['/hub', '/admin']) { const r = pageReport.find(x => x.page === p); if (r && p === '/hub' && r.path !== '/login') fail('/hub needs login', `stayed on ${r.path}`); }
const reelGone = Math.max(0, ...pageReport.map(r => r.reelGone || 0));
if (reelGone) warn('reels', `${reelGone} published reel(s) without a playable video file (hide them in Admin -> Reels)`);

// ---- which migrations the site sees (from the pages' own requests) -------------------------------------------
const st = k => seen.get(k);
const has = (view, col) => cols[view] ? cols[view].includes(col) : null;
for (const [m, v] of [['014 scholar photo', has('scholar_directory', 'avatar_path')], ['016 category groups', has('categories', 'parent_id')]])
  v == null ? warn('migration ' + m, 'not seen by the visited pages') : v ? ok('migration ' + m, 'present') : warn('migration ' + m, 'NOT present on the database');
if (publicReel) warn('migration 015 trust & safety', 'NOT present: reel videos are still served from the public bucket address');
const mig = {
  '017 articles': st('GET /rest/v1/article_feed'),
  '021 search': st('POST /rest/v1/rpc/scholar_cities'),
};
for (const [m, s] of Object.entries(mig)) {
  if (s == null) warn('migration ' + m, 'not requested by the visited pages');
  else if (s === 404) warn('migration ' + m, 'NOT present on the database (the app shows the older screens)');
  else if (s < 400 || s === 401 || s === 403) ok('migration ' + m, s < 400 ? 'present' : `present (visitors are refused: ${s})`);
  else warn('migration ' + m, `answer ${s}`);
}
// members-only functions (019, 022 - 027): called as a visitor with the site's own public key and empty values. A function
// that exists refuses visitors ("permission denied"), so nothing runs; one that is missing is "not found" (PGRST202).
// Anything else means visitors may run it: a failure. Without the key nothing can be told, which is also a failure
// (an answer without a key is "no API key", not "refused").
const MEMBER_ONLY = [
  ['019 call now', 'call_request_state', { p_request: null }, 'call_requests'],
  ['022 phone alerts', 'push_subscribe', { p_endpoint: null, p_p256dh: null, p_auth: null }, 'push_subscriptions'],
  ['024 prayer reminders', 'prayer_reminder_set', { p_lat: null, p_lng: null, p_tz: null, p_method: null, p_asr: null, p_prayers: null, p_minutes: null }, 'prayer_reminders'],
  ['025 tasbeeh sync', 'tasbeeh_sync', { p_days: null }, 'tasbeeh_counts'],
  ['026 bookmarks sync', 'bookmarks_sync', { p_items: null }, 'bookmarks'],
  ['027 Quran progress sync', 'quran_progress_sync', { p: null }, 'quran_progress'],
];
const sbUrl = String(pub.SUPABASE_URL || '').replace(/\/+$/, '');
if (!key || !/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(sbUrl + '/')) fail('members-only functions', 'no database address / public key in /js/config.js: cannot check 019, 022 - 027');
else for (const [m, fn, body, table] of MEMBER_ONLY) {
  const h = { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json' };
  let r, j = {};
  try { r = await fetch(`${sbUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: h, body: JSON.stringify(body) }); j = await r.json().catch(() => ({})); }
  catch (e) { warn('migration ' + m, 'database not reachable: ' + e.message); continue; }
  if (r.status === 404 && j.code === 'PGRST202') { warn('migration ' + m, 'NOT present on the database (works on the device only)'); continue; }
  // only the database's own refusal counts: a function that visitors may run answers NOT_SIGNED_IN with the same code
  const refused = (res, body) => (res.status === 401 || res.status === 403) && body.code === '42501' && /^permission denied for /.test(String(body.message));
  if (!refused(r, j)) { fail('migration ' + m, `visitors are not refused: ${r.status} ${String(j.code || j.message || '').slice(0, 60)}`); continue; }
  const t = await fetch(`${sbUrl}/rest/v1/${table}?select=*&limit=0`, { headers: h }).catch(() => null);
  const tj = t ? await t.json().catch(() => ({})) : {};
  if (t && refused(t, tj)) ok('migration ' + m, 'present (visitors are refused: function and table)');
  else fail('migration ' + m, `table ${table} does not refuse visitors: ${t ? t.status : 'no answer'}`);
}

const ul = pageReport.find(r => r.page === '/ulama');
if (ul) (ul.ulFilters > 0 ? ok : warn)('migration 018 profile/reviews', ul.ulFilters > 0 ? 'present (filters shown)' : 'filters hidden (018 missing or no scholars)');

const counts = { ok: 0, warn: 0, fail: 0 }; results.forEach(r => counts[r.level]++);
if (asJson) console.log(JSON.stringify({ site: base, counts, results, pages: pageReport }, null, 2));
else {
  for (const r of results) console.log(`${r.level === 'ok' ? 'ok  ' : r.level === 'warn' ? 'WARN' : 'FAIL'}  ${r.check}${r.detail ? '  -  ' + r.detail : ''}`);
  console.log(`\n${base}: ${counts.ok} ok, ${counts.warn} warnings, ${counts.fail} failed`);
}
process.exit(counts.fail ? 1 : 0);
