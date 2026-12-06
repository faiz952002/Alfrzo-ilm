// Browser tests for the Notifications page: "Mark all read" shows its message ONCE however often it is tapped, marks
// everything read in the database, removes the bold "unread" look and the bell badge, and hides itself afterwards.
// Real Chromium -> our server -> real PostgREST -> real PostgreSQL with RLS (disposable test database only; see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser, ctx, page; const errors = [];
const PW = 'Passw0rd!x';
const shot = async name => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const go = p => page.goto(stack.url + p);
let UID;
const toasts = () => page.locator('#toasts .toast').allInnerTexts();

before(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await go('/signup');
  await page.fill('#nm', 'Notif Member'); await page.fill('#em', 'notif@example.com'); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
  UID = sql(`select id from auth.users where email='notif@example.com'`);
  sql(`insert into notifications(user_id,type,data,link) select '${UID}','system','{}'::jsonb,'/notifications' from generate_series(1,4)`);
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('N1: unread notifications are bold and the bell shows the count', async () => {
  await go('/notifications'); await page.waitForSelector('a.notif.unread');
  assert.equal(await page.locator('a.notif.unread').count(), 4);
  assert.equal(await page.locator('a.notif.unread .notif-text').first().evaluate(e => getComputedStyle(e).fontWeight), '700');
  await page.waitForSelector('.topbar .badge-dot', { timeout: 10000 });
  assert.ok(await page.locator('button:has-text("Mark all read")').isVisible());
  await shot('n1-unread');
});

test('N2: tapping "Mark all read" five times quickly shows the message once and marks everything read', async () => {
  const btn = page.locator('button:has-text("Mark all read")');
  // five fast taps, the way a person taps when nothing seems to happen
  await btn.evaluate(b => { for (let i = 0; i < 5; i++) b.click(); });
  await page.waitForSelector('#toasts .toast');
  await page.waitForTimeout(800);
  const msgs = (await toasts()).filter(x => x === 'All notifications marked as read.');
  assert.equal(msgs.length, 1, `one message, got ${JSON.stringify(await toasts())}`);
  assert.equal(await page.locator('a.notif.unread').count(), 0);
  assert.notEqual(await page.locator('a.notif .notif-text').first().evaluate(e => getComputedStyle(e).fontWeight), '700', 'no longer bold');
  assert.equal(await btn.isVisible(), false, 'the button goes away once nothing is unread');
  assert.equal(await page.locator('.topbar .badge-dot').count(), 0, 'bell badge cleared');
  assert.equal(sql(`select count(*) from notifications where user_id='${UID}' and not read`), '0');
  assert.equal(sql(`select count(*) from notifications where user_id='${UID}'`), '4', 'nothing deleted');
  await shot('n2-all-read');
});

test('N3: with nothing unread the button is not shown; one new notification brings it back', async () => {
  await go('/notifications'); await page.waitForSelector('a.notif');
  assert.equal(await page.locator('button:has-text("Mark all read")').isVisible(), false);
  sql(`insert into notifications(user_id,type,data,link) values ('${UID}','system','{}'::jsonb,'/notifications')`);
  await go('/notifications'); await page.waitForSelector('a.notif.unread');
  assert.ok(await page.locator('button:has-text("Mark all read")').isVisible());
  await page.click('button:has-text("Mark all read")');
  await page.waitForSelector('#toasts .toast');
  assert.equal(sql(`select count(*) from notifications where user_id='${UID}' and not read`), '0');
});

test('N4: the same message shown twice in a row is not stacked; no page errors', async () => {
  await go('/notifications'); await page.waitForSelector('a.notif');
  await page.evaluate(async () => { const { toast } = await import('/js/ui.js'); toast('Saved'); toast('Saved'); toast('Saved'); toast('Other'); });
  const all = await toasts();
  assert.equal(all.filter(x => x === 'Saved').length, 1);
  assert.equal(all.filter(x => x === 'Other').length, 1);
  assert.deepEqual(errors, []);
});
