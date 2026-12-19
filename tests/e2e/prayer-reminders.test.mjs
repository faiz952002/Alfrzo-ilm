// Prayer reminders (migration 024) in the browser and on the server, end to end:
// the /prayer card (signed out, signed in), turning alerts on (browser push permission + device saved, 022),
// the setting saved under RLS, kept in step when the place / method changes, the server worker reading it through
// PostgREST with the service role and sending the right encrypted alert, and turning it off.
// Headless Chromium has no real push service: ONLY the browser's PushManager is replaced (as in push.test.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { startStack, sql, SERVICE } from './harness.mjs';
import { supabaseClient } from '../../server/upstream.js';
import { prayerWorker } from '../../server/push/prayer.js';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser, ctx, page, UID; const errors = [];
const PW = 'Passw0rd!x';
const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const AUTH = crypto.randomBytes(16);
const EP = 'https://fcm.googleapis.com/fcm/send/e2e-prayer:APA91b_test';
const NOW = new Date('2026-12-09T04:30:00Z');   // 10:00 in India

before(async () => {
  stack = await startStack({ appCfg: { SUPABASE_SERVICE_ROLE_KEY: SERVICE } });
  browser = await chromium.launch({ channel: 'chromium' });
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata' });
  await ctx.grantPermissions(['notifications'], { origin: stack.url });
  await ctx.addInitScript(({ ep, p256dh, auth }) => {
    try { localStorage.setItem('askdeen.lang', 'en'); } catch {}
    let sub = null;
    const make = key => ({ endpoint: ep, options: { applicationServerKey: key }, toJSON: () => ({ endpoint: ep, expirationTime: null, keys: { p256dh, auth } }),
      unsubscribe: async () => { sub = null; return true; } });
    PushManager.prototype.getSubscription = async () => sub;
    PushManager.prototype.subscribe = async opts => (sub = make(opts.applicationServerKey));
  }, { ep: EP, p256dh: ua.getPublicKey().toString('base64url'), auth: AUTH.toString('base64url') });
  page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('PA1: signed out the card asks to sign in; signed in, alerts are turned on and the setting is saved', async () => {
  await page.goto(stack.url + '/prayer'); await page.waitForSelector('h1');
  await page.selectOption('.dy-place select', 'Dhanbad');
  await page.waitForSelector('.pr-card:not([hidden])');
  assert.match(await page.locator('.pr-card').innerText(), /Sign in to get prayer alerts/);

  await page.goto(stack.url + '/signup');
  await page.fill('#nm', 'Prayer Member'); await page.fill('#em', 'prayer@example.com'); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
  UID = sql(`select id from auth.users where email='prayer@example.com'`);
  sql(`update profiles set language='en' where id='${UID}'`);

  await page.goto(stack.url + '/prayer'); await page.waitForSelector('.pr-card:not([hidden]) .pr-ps');
  assert.match(await page.locator('.pr-card').innerText(), /Get a phone alert before the prayers you choose/);
  for (const p of ['fajr', 'asr', 'maghrib']) await page.uncheck(`.pr-p input[value="${p}"]`);
  await page.selectOption('.pr-card select', '10');
  await page.click('.pr-card button:has-text("Turn on alerts")');
  await page.waitForSelector('text=Alerts are on · Dhanbad');
  assert.equal(sql(`select count(*) from push_subscriptions where user_id='${UID}'`), '1', 'this device was saved for alerts');
  assert.equal(sql(`select lat||'|'||lng||'|'||tz||'|'||method||'|'||asr||'|'||array_to_string(prayers, ',')||'|'||minutes_before from prayer_reminders where user_id='${UID}'`),
    '23.80|86.43|Asia/Kolkata|karachi|hanafi|dhuhr,isha|10');
});

test('PA2: changing the method on the page keeps the saved reminder in step; a reload shows the saved choice', async () => {
  await page.selectOption('label:has-text("Calculation method") select', 'mwl');
  await page.waitForFunction(() => document.body.innerText.includes('Prayer alerts saved'));
  for (let i = 0; i < 20 && sql(`select method from prayer_reminders where user_id='${UID}'`) !== 'mwl'; i++) await page.waitForTimeout(150);
  assert.equal(sql(`select method from prayer_reminders where user_id='${UID}'`), 'mwl');
  await page.reload(); await page.waitForSelector('.pr-state');
  assert.deepEqual(await page.locator('.pr-p input:checked').evaluateAll(l => l.map(i => i.value)), ['dhuhr', 'isha']);
  assert.equal(await page.locator('.pr-card select').inputValue(), '10');
  await page.selectOption('label:has-text("Calculation method") select', 'karachi');
  for (let i = 0; i < 20 && sql(`select method from prayer_reminders where user_id='${UID}'`) !== 'karachi'; i++) await page.waitForTimeout(150);
  // saved for another place on another device: opening the page here does not move it; it says so; Save changes does
  const where = () => sql(`select lat||'|'||lng||'|'||tz from prayer_reminders where user_id='${UID}'`);
  sql(`update prayer_reminders set lat=51.51, lng=-0.13, tz='Europe/London' where user_id='${UID}'`);
  await page.reload(); await page.waitForSelector('.pr-other');
  assert.match(await page.locator('.pr-other').innerText(), /Alerts are on for another place/);
  await page.waitForTimeout(1500);
  assert.equal(where(), '51.51|-0.13|Europe/London', 'opening the page did not change the saved place');
  await page.click('.pr-card button:has-text("Save changes")'); await page.waitForSelector('text=Alerts are on · Dhanbad');
  assert.equal(where(), '23.80|86.43|Asia/Kolkata');
});

test('PA3: the server reads the reminder through PostgREST (service role) and sends the Dhuhr alert, once', async () => {
  const sb = supabaseClient({ ...stack.cfg, serviceKey: SERVICE });
  const sent = [];
  let clock = Date.parse('2026-12-09T05:56:50Z');    // Dhuhr 06:07Z (11:37 IST), 10 minutes before: 05:57Z
  const w = prayerWorker(stack.cfg, { sb, vapid: stack.cfg.push.vapid, now: () => clock, log: { warn: m => errors.push(m) },
    send: async (dev, payload) => { sent.push([dev.endpoint, payload]); return { status: 201 }; } });
  await w.round(); clock += 30e3; await w.round(); clock += 30e3; await w.round();
  assert.equal(w.stats.members, 1);
  assert.deepEqual(sent, [[EP, { title: 'Alfrzo Ilm', body: 'Dhuhr in 10 minutes (11:37 am)', url: '/prayer', tag: 'prayer-dhuhr' }]]);
});

test('PA4: turning off deletes the setting (the device stays for other alerts)', async () => {
  await page.click('.pr-card button:has-text("Turn off alerts")');
  await page.waitForSelector('.pr-card button:has-text("Turn on alerts")');
  assert.equal(sql(`select count(*) from prayer_reminders where user_id='${UID}'`), '0');
  assert.equal(sql(`select count(*) from push_subscriptions where user_id='${UID}'`), '1');
  assert.deepEqual(errors, []);
});
