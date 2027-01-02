// Phase 12: the payment screens, end to end, before real Razorpay keys are switched on.
// Real app pages + the real server (server/payments.js, unchanged) + the disposable test database. Razorpay itself is
// a FAKE on this machine: a small HTTP server for its API (orders, payments) and a stand-in for its checkout window
// (checkout.razorpay.com is intercepted inside the test browser only). No real keys, no real money, no network.
// Covers: Premium purchase, closing the checkout, a failed payment, a payment not captured yet that the signed
// webhook confirms later, a paid consultation booking, and a forged confirmation from the browser.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startStack, sql, SERVICE } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
const KEY_ID = 'rzp_test_E2EONLY', KEY_SECRET = 'e2e-only-key-secret', WH_SECRET = 'e2e-only-webhook-secret';
const PW = 'Passw0rd!x';
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest('hex');
let stack, browser, rzSrv; const errors = [];

// ---------------- fake Razorpay API ----------------
const rz = { orders: new Map(), payments: new Map(), n: 0 };
const fakeRazorpay = () => http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')) return send(401, { error: { description: 'auth' } });
  if (req.method === 'POST' && req.url === '/v1/orders') {
    const o = JSON.parse(body); const id = 'order_E2E' + (++rz.n) + 'ABCDEFGH';
    rz.orders.set(id, o); return send(200, { id, amount: o.amount, currency: o.currency });
  }
  const m = /^\/v1\/payments\/(.+)$/.exec(req.url);
  if (m) { const p = rz.payments.get(decodeURIComponent(m[1])); return p ? send(200, p) : send(400, { error: { description: 'not found' } }); }
  send(404, {});
});

// the stand-in checkout window: records what the app asked for, then pays / fails / is closed as the test says
const CHECKOUT = `
window.Razorpay = function (o) { this.o = o; this.h = {}; };
Razorpay.prototype.on = function (e, f) { this.h[e] = f; };
Razorpay.prototype.open = async function () {
  const o = this.o; window.__rzpOpened = { key: o.key, order_id: o.order_id, amount: o.amount, currency: o.currency, name: o.name };
  const mode = await window.__rzpMode();
  if (mode === 'dismiss') return o.modal && o.modal.ondismiss && o.modal.ondismiss();
  if (mode === 'failed') return this.h['payment.failed'] && this.h['payment.failed']({ error: { code: 'BAD_REQUEST_ERROR' } });
  o.handler(await window.__rzpPay(o.order_id, mode));
};`;
let mode = 'captured';

const mk = async who => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  await ctx.route('https://checkout.razorpay.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: CHECKOUT }));
  await ctx.exposeFunction('__rzpMode', () => mode);
  await ctx.exposeFunction('__rzpPay', (orderId, m) => {
    const o = rz.orders.get(orderId); const id = 'pay_E2E' + crypto.randomBytes(6).toString('hex');
    rz.payments.set(id, { id, order_id: orderId, amount: o.amount, currency: o.currency, status: m === 'authorized' ? 'authorized' : 'captured' });
    return { razorpay_order_id: orderId, razorpay_payment_id: id, razorpay_signature: hmac(KEY_SECRET, `${orderId}|${id}`) };
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${who}] pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${who}] console: ${m.text()}`); });
  return page;
};
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); } };
const go = (page, p) => page.goto(stack.url + p);
const signup = async (page, name, email) => {
  await go(page, '/signup');
  await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
};
const uid = email => sql(`select id from auth.users where email='${email}'`);
const toastText = async page => (await page.locator('.toast').last().innerText().catch(() => '')) || '';

let A, B, C, aId, bId, cId;
const SCH = '12e00000-0000-4000-8000-0000000000a1';
before(async () => {
  rzSrv = fakeRazorpay(); await new Promise(r => rzSrv.listen(0, '127.0.0.1', r));
  stack = await startStack({ appCfg: { SUPABASE_SERVICE_ROLE_KEY: SERVICE, RAZORPAY_KEY_ID: KEY_ID, RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WH_SECRET,
    RAZORPAY_API_BASE: `http://127.0.0.1:${rzSrv.address().port}`, PREMIUM_PRICE_PAISE: '9900', PREMIUM_DAYS: '30' } });
  browser = await chromium.launch();
  A = await mk('a'); B = await mk('b'); C = await mk('c');
  await signup(A, 'Premium Buyer', 'pay-a@example.com'); await signup(B, 'Second Buyer', 'pay-b@example.com'); await signup(C, 'Booking Client', 'pay-c@example.com');
  aId = uid('pay-a@example.com'); bId = uid('pay-b@example.com'); cId = uid('pay-c@example.com');
  sql(`insert into auth.users(id,email,raw_user_meta_data) values ('${SCH}','pay-sch@example.com','{"display_name":"Mufti Paid"}')`);
  sql(`update profiles set role='scholar' where id='${SCH}'; insert into scholars(id,verified,verified_at,qualifications) values ('${SCH}',true,now(),'Ifta 2012')`);
  sql(`insert into scholar_services(scholar_id,kind,price_paise,duration_min) values ('${SCH}','video',29900,30)`);
  sql(`insert into scholar_slots(scholar_id,starts_at) values ('${SCH}', date_trunc('hour', now()) + interval '2 days')`);
});
after(async () => { await browser?.close(); await stack?.stop(); rzSrv?.close(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('Y1: the server says payments are on; the Premium page shows the price and a buy button', async () => {
  const h = await (await fetch(stack.url + '/api/health')).json();
  assert.deepEqual([h.ok, h.payments], [true, true]);
  const cfg = await A.evaluate(() => window.ASKDEEN.PAYMENTS);
  assert.deepEqual(cfg, { enabled: true, amountPaise: 9900, days: 30, currency: 'INR' });
  assert.ok(!JSON.stringify(await A.evaluate(() => window.ASKDEEN)).includes(KEY_SECRET), 'the secret never reaches the browser');
  await go(A, '/premium'); await A.waitForSelector('.premium button:has-text("Get Premium")');
  assert.match(await A.locator('main').innerText(), /99/);
  await shot(A, 'pay-premium');
});

test('Y2: buying Premium: order from the server, checkout with the right amount, confirmed, Premium active', async () => {
  mode = 'captured';
  // the buyer sees the terms and the refund policy right under the button
  assert.equal(await A.locator('.premium p:has-text("By paying you agree") a[href="/terms"]').count(), 1);
  assert.equal(await A.locator('.premium p:has-text("By paying you agree") a[href="/refund"]').count(), 1);
  await A.click('.premium button:has-text("Get Premium")');
  await A.waitForSelector('.notice.good:has-text("Your Premium is active")', { timeout: 10000 });
  const opened = await A.evaluate(() => window.__rzpOpened);
  assert.deepEqual([opened.key, opened.amount, opened.currency, opened.name], [KEY_ID, 9900, 'INR', 'Alfrzo Ilm']);
  assert.match(opened.order_id, /^order_E2E/);
  assert.equal(rz.orders.get(opened.order_id).notes.user_id, aId, 'the order belongs to the buyer');
  assert.equal(sql(`select status || '|' || amount_paise || '|' || purpose from payments where user_id='${aId}'`), 'paid|9900|premium');
  assert.equal(sql(`select status || '|' || (current_period_end between now() + interval '29 days' and now() + interval '31 days') from subscriptions where user_id='${aId}'`), 'active|true');
  assert.match(await toastText(A), /Payment confirmed/);
  await A.waitForSelector('main :text("99")');
  await shot(A, 'pay-premium-done');
});

test('Y3: closing the checkout or a failed card changes nothing', async () => {
  mode = 'dismiss';
  await go(B, '/premium'); await B.click('.premium button:has-text("Get Premium")');
  await B.waitForFunction(() => !!window.__rzpOpened);
  await B.waitForFunction(() => !document.querySelector('.premium button').disabled);
  assert.equal(await B.locator('.toast.bad').count(), 0, 'no error for a closed window');
  mode = 'failed';
  await B.click('.premium button:has-text("Get Premium")');
  await B.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /did not go through/.test(t.textContent)));
  assert.equal(sql(`select count(*) from payments where user_id='${bId}' and status='paid'`), '0');
  assert.equal(sql(`select count(*) from subscriptions where user_id='${bId}' and status='active'`), '0');
});

test('Y4: a payment the bank has not captured yet waits; the signed webhook activates Premium later', async () => {
  mode = 'authorized';
  await B.reload(); await B.click('.premium button:has-text("Get Premium")');
  await B.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /could not confirm the payment yet/.test(t.textContent)));
  assert.equal(sql(`select count(*) from subscriptions where user_id='${bId}' and status='active'`), '0');
  const orderId = await B.evaluate(() => window.__rzpOpened.order_id);
  const pay = [...rz.payments.values()].find(p => p.order_id === orderId);
  pay.status = 'captured';
  const ev = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: pay } } });
  const forged = await fetch(stack.url + '/api/payments/webhook', { method: 'POST', body: ev, headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': hmac('wrong-secret', ev) } });
  assert.equal(forged.status, 400, 'a webhook without the right signature is refused');
  assert.equal(sql(`select count(*) from subscriptions where user_id='${bId}' and status='active'`), '0');
  const r = await fetch(stack.url + '/api/payments/webhook', { method: 'POST', body: ev, headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': hmac(WH_SECRET, ev) } });
  assert.equal(r.status, 200);
  assert.equal(sql(`select count(*) from subscriptions where user_id='${bId}' and status='active'`), '1');
  await B.reload(); await B.waitForSelector('.notice.good:has-text("Your Premium is active")');
});

test('Y5: a paid consultation: booking holds the slot, payment confirms it, the slot is booked', async () => {
  mode = 'captured';
  await go(C, '/consult/' + SCH); await C.waitForSelector('.svc button');
  await C.click('.slots .chip >> nth=0');
  assert.match(await C.locator('main').innerText(), /299/);
  await C.fill('#ct', 'Inheritance shares between siblings');
  await C.click('main > button.btn.block');
  await C.waitForFunction(() => location.pathname === '/consultations', null, { timeout: 10000 });
  const opened = await C.evaluate(() => window.__rzpOpened);
  assert.deepEqual([opened.amount, opened.currency], [29900, 'INR']);
  assert.equal(sql(`select status || '|' || price_paise from consultations where user_id='${cId}'`), 'confirmed|29900');
  assert.equal(sql(`select status from scholar_slots where scholar_id='${SCH}'`), 'booked');
  assert.equal(sql(`select status || '|' || purpose || '|' || amount_paise from payments where user_id='${cId}'`), 'paid|consultation|29900');
  await C.waitForSelector('main .card:has-text("Mufti Paid")');
  await shot(C, 'pay-consult-done');
});

test('Y6: the browser cannot confirm a payment by itself', async () => {
  const tok = await C.evaluate(() => JSON.parse(localStorage.getItem('askdeen.session.v1')).access_token);
  const post = (path, body) => fetch(stack.url + path, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok } });
  // an order the buyer never paid, with a made-up signature
  const o = await (await post('/api/payments/create-order', {})).json();
  assert.match(o.order_id, /^order_/);
  assert.equal((await post('/api/payments/verify', { razorpay_order_id: o.order_id, razorpay_payment_id: 'pay_FAKE123456', razorpay_signature: 'a'.repeat(64) })).status, 400);
  // someone else's paid order (A's), even with a valid signature for it
  const aPay = [...rz.payments.values()].find(p => rz.orders.get(p.order_id)?.notes.user_id === aId);
  const r = await post('/api/payments/verify', { razorpay_order_id: aPay.order_id, razorpay_payment_id: aPay.id, razorpay_signature: hmac(KEY_SECRET, `${aPay.order_id}|${aPay.id}`) });
  assert.equal(r.status, 403);
  assert.equal(sql(`select count(*) from subscriptions where user_id='${cId}' and status='active'`), '0', 'nothing was given to the wrong account');
  // the tables themselves cannot be written from the browser
  const cfg = await C.evaluate(() => window.ASKDEEN);
  for (const [table, row] of [['payments', { user_id: cId, amount_paise: 1, provider: 'x', status: 'paid' }], ['subscriptions', { user_id: cId, status: 'active' }]]) {
    const w = await fetch(`${cfg.SUPABASE_URL}/rest/v1/${table}`, { method: 'POST', body: JSON.stringify(row), headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' } });
    assert.ok(w.status >= 400, table);
  }
});

test('Y8: the buy button appears at once, without waiting for the (far away) database', async () => {
  // the profile and subscription reads are held back for 4 s; the button must not wait for them
  const slow = r => new Promise(res => setTimeout(res, 4000)).then(() => r.continue()).catch(() => {});
  await go(C, '/'); await C.waitForSelector('a[href="/premium"]');
  await C.route(/\/rest\/v1\/(profiles|subscriptions)/, slow);
  const t0 = Date.now();
  await C.locator('a[href="/premium"]').first().click(); await C.waitForSelector('.premium button:has-text("Get Premium")', { timeout: 3000 });
  assert.ok(Date.now() - t0 < 3500, 'button shown in ' + (Date.now() - t0) + ' ms');
  await C.unroute(/\/rest\/v1\/(profiles|subscriptions)/, slow);
});

test('Y9: in the Play Store app Premium cannot be bought: no button, no price, no way to it; a member sees until when; paid calls stay, and the website is as before', async () => {
  const play = async (ctx, guest) => { const c = guest ? await browser.newContext({ viewport: { width: 390, height: 844 } }) : ctx; if (guest) await c.addInitScript(() => localStorage.setItem('askdeen.lang', 'en')); const p = await c.newPage(); p.on('pageerror', e => errors.push('[play] ' + e.message)); await p.goto(stack.url + '/?source=play'); await p.waitForSelector('.h8-tool'); return p; };
  const ways = p => p.locator('a[href="/premium"]').count(), menu = async p => { await p.click('.topbar .menu'); await p.waitForSelector('.drawer'); const n = await ways(p); await p.keyboard.press('Escape'); await p.waitForSelector('.drawer', { state: 'detached' }); return n; };
  sql(`insert into scholar_slots(scholar_id,starts_at) values ('${SCH}', date_trunc('hour', now()) + interval '3 days')`);
  // a guest and a signed-in person without Premium
  for (const p of [await play(null, true), await play(C.context())]) {
    assert.equal(await ways(p), 0, 'Home'); assert.equal(await menu(p), 0, 'side menu');
    await p.goto(stack.url + '/profile'); await p.waitForSelector('main a[href="/privacy"]'); assert.equal(await ways(p), 0, 'profile');
    await p.goto(stack.url + '/premium'); await p.waitForSelector('main .notice:has-text("cannot be bought in this app")'); await p.waitForTimeout(300);
    const said = await p.locator('main').innerText(); assert.doesNotMatch(said, /99|₹|Get Premium|pay/i); assert.equal(await p.locator('main button, main a[href]').evaluateAll(x => x.filter(e => !e.closest('.page-title')).length), 0, 'nothing to press');
    assert.equal(await p.evaluate(() => [...document.scripts].some(s => /razorpay/.test(s.src))), false); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (p.context() !== C.context()) { await p.context().close(); continue; }
    await p.goto(stack.url + '/ask'); await p.waitForSelector('.seg button'); assert.equal(await p.locator('.seg button').count(), 2, 'no "priority" that only Premium opens');
    await p.goto(stack.url + '/consult/' + SCH); await p.waitForSelector('.svc button'); assert.match(await p.locator('main').innerText(), /299/, 'calls with a scholar are booked as before');
    await p.close();
  }
  // a member: sees it and until when, cannot buy more here
  const m = await play(A.context()); assert.equal(await m.locator('.topbar a[href="/premium"]').count(), 0); await m.goto(stack.url + '/profile'); await m.click('main a[href="/premium"]');
  await m.waitForSelector('.notice.good:has-text("Your Premium is active")'); assert.match(await m.locator('.notice.good').innerText(), /20\d\d/); assert.equal(await m.locator('main button').evaluateAll(x => x.filter(e => !e.closest('.page-title')).length), 0);
  await m.goto(stack.url + '/ask'); await m.waitForSelector('.seg button'); assert.equal(await m.locator('.seg button').count(), 3); await m.close();
  // the same phone in Chrome: another window, with an address bar, is the website with its button
  const w = await C.context().newPage(); await w.goto(stack.url + '/'); await w.waitForSelector('.h8-tool'); assert.equal(await w.locator('.topbar a[href="/premium"]').count(), 1); await w.goto(stack.url + '/premium'); await w.waitForSelector('.premium button:has-text("Get Premium")'); await w.close();
});

test('Y7: no page errors', () => {
  assert.deepEqual(errors, []);
});
