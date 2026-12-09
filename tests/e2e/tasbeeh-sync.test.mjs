// Tasbeeh counts with the account (migration 025) in the browser, end to end through PostgREST and RLS:
// counted signed out, the counts go to the account at the first sign-in; a second device gets the same numbers and adds
// to them; the first device sees the total after a reload; another account on a used device starts from its own counts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser, UID; const errors = [];
const PW = 'Passw0rd!x';
const NOW = new Date('2026-12-09T04:30:00Z');   // 10:00 in India
const TODAY = '2026-12-09';

const device = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata' });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  return { ctx, page };
};
const signup = async (page, name, email) => {
  await page.goto(stack.url + '/signup');
  await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
  return sql(`select id from auth.users where email='${email}'`);
};
const login = async (page, email) => {
  await page.goto(stack.url + '/login'); await page.fill('#em', email); await page.fill('#pw', PW);
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname !== '/login', null, { timeout: 8000 });
};
const tap = async (page, n) => { for (let i = 0; i < n; i++) await page.click('.tb-btn'); };
const counts = uid => sql(`select coalesce(string_agg(phrase||'='||count, ',' order by phrase), '') from tasbeeh_counts where user_id='${uid}' and day='${TODAY}'`);
const until = async (fn, want, ms = 9000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = fn(); if (v === want) return v; await new Promise(r => setTimeout(r, 200)); } return v; };

before(async () => { stack = await startStack(); browser = await chromium.launch({ channel: 'chromium' }); });
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('TA1: counted signed out stays on the device; at the first sign-in the counts go to the account', async () => {
  const { ctx, page } = await device();
  await page.goto(stack.url + '/tasbeeh'); await page.waitForSelector('.tb-btn');
  assert.match(await page.locator('.tb-sync').innerText(), /To keep your counts on every device, Log in/);
  await tap(page, 5);
  UID = await signup(page, 'Tasbeeh Member', 'tasbeeh@example.com');
  assert.equal(counts(UID), '', 'nothing is sent before the tasbeeh page is opened');
  await page.goto(stack.url + '/tasbeeh'); await page.waitForSelector('.tb-sync.ok');
  assert.match(await page.locator('.tb-sync').innerText(), /Saved with your account/);
  assert.equal(counts(UID), 'subhan=5');
  await tap(page, 3);
  assert.equal(await until(() => counts(UID), 'subhan=8'), 'subhan=8', 'taps are sent after a short pause');
  await ctx.close();
});

test('TA2: a second device shows the same counts and adds to them; the first device sees the total after a reload', async () => {
  const b = await device();
  await login(b.page, 'tasbeeh@example.com');
  await b.page.goto(stack.url + '/tasbeeh'); await b.page.waitForSelector('.tb-sync.ok');
  assert.match(await b.page.locator('#root').innerText(), /Today in total: 8 \/ 100/);
  await b.page.click('.chip[data-k="hamd"]'); await tap(b.page, 4);
  assert.equal(await until(() => counts(UID), 'hamd=4,subhan=8'), 'hamd=4,subhan=8');
  await b.page.reload(); await b.page.waitForSelector('.tb-sync.ok');
  assert.match(await b.page.locator('#root').innerText(), /Today in total: 12 \/ 100/, 'a reload does not add the counts twice');
  assert.equal(counts(UID), 'hamd=4,subhan=8');
  await b.ctx.close();
});

test('TA3: another account on a used device starts from its own counts; the first account\'s counts are not copied', async () => {
  const { ctx, page } = await device();
  await page.goto(stack.url + '/robots.txt');
  await page.evaluate(([uid, day]) => localStorage.setItem('az.tasbeeh.v1', JSON.stringify({ phrase: 'subhan', target: 33, vibrate: true, goal: 100, counter: 8, owner: uid, days: { [day]: { subhan: 8, hamd: 4 } } })), [UID, TODAY]);
  const other = await signup(page, 'Other Member', 'other@example.com');
  await page.goto(stack.url + '/tasbeeh'); await page.waitForSelector('.tb-sync.ok');
  assert.match(await page.locator('#root').innerText(), /Today in total: 0 \/ 100/);
  assert.equal(counts(other), '');
  await tap(page, 2);
  assert.equal(await until(() => counts(other), 'subhan=2'), 'subhan=2');
  assert.equal(counts(UID), 'hamd=4,subhan=8', 'the first account is unchanged');
  await ctx.close();
});

test('TA4: before 025 is run (no sync function), the tasbeeh works as before and sends nothing again', async () => {
  sql(`alter function tasbeeh_sync(jsonb) rename to tasbeeh_sync_off; notify pgrst, 'reload schema'`);
  try {
    await new Promise(r => setTimeout(r, 1500));
    const { ctx, page } = await device();
    const calls = []; page.on('request', r => { if (r.url().includes('/rpc/tasbeeh_sync')) calls.push(r.url()); });
    await login(page, 'tasbeeh@example.com');
    await page.goto(stack.url + '/tasbeeh'); await page.waitForSelector('.tb-btn');
    await page.waitForTimeout(800);
    assert.match(await page.locator('.tb-sync').innerText(), /stay on this phone\/browser only/);
    await tap(page, 3); await page.waitForTimeout(5000);
    assert.equal(await page.locator('.tb-num').innerText(), '3');
    assert.equal(calls.length, 1, 'one try only; nothing more after the function was found missing');
    await ctx.close();
  } finally { sql(`alter function tasbeeh_sync_off(jsonb) rename to tasbeeh_sync; notify pgrst, 'reload schema'`); }
  assert.deepEqual(errors, []);
});
