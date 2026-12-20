// Quran, hadith and dua bookmarks with the account (migration 026) in the browser, end to end through PostgREST and RLS:
// bookmarks made signed out go to the account at sign-in; a second device gets them and removes one; the first device
// shows the removal after a reload (an older copy does not bring it back); another account on a used device starts from
// its own bookmarks; before 026 is run the bookmarks work on the device as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser, UID, first; const errors = [];
const PW = 'Passw0rd!x';

const device = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  const page = await ctx.newPage();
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
const rows = uid => sql(`select coalesce(string_agg(kind||'|'||ref||'|'||saved, ',' order by kind, ref), '') from bookmarks where user_id='${uid}'`);
const local = page => page.evaluate(() => ['quran', 'hadith', 'dua'].map(k => k + '=' + JSON.stringify(JSON.parse(localStorage.getItem(`alfrzo.${k}.marks`) || '[]'))).join(' '));
const until = async (fn, want, ms = 9000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v === want) return v; await new Promise(r => setTimeout(r, 200)); } return v; };

before(async () => { stack = await startStack(); browser = await chromium.launch({ channel: 'chromium' }); });
after(async () => { await first?.ctx.close(); await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('BS1: bookmarks made signed out go to the account at sign-in; later bookmarks are sent after a short pause', async () => {
  first = await device(); const { page } = first;
  await page.goto(stack.url + '/robots.txt');
  await page.evaluate(() => {
    localStorage.setItem('alfrzo.hadith.marks', JSON.stringify([['tirmidhi', 33, 2158]]));
    localStorage.setItem('alfrzo.dua.marks', JSON.stringify([['daily-dua', 3]]));
  });
  await page.goto(stack.url + '/quran/1'); await page.waitForSelector('#v-2 .qr-mark');
  await page.click('#v-2 .qr-mark');
  assert.equal(await page.getAttribute('#v-2 .qr-mark', 'aria-pressed'), 'true');
  UID = await signup(page, 'Bookmark Member', 'marks@example.com');
  const want = 'dua|daily-dua:3|true,hadith|tirmidhi:33:2158|true,quran|1:2|true';
  assert.equal(await until(() => rows(UID), want), want, 'all three kinds are kept with the account');
  await page.goto(stack.url + '/quran/2'); await page.waitForSelector('#v-255 .qr-mark');
  await page.click('#v-255 .qr-mark');
  assert.equal(await until(() => rows(UID), want + ',quran|2:255|true'), want + ',quran|2:255|true');
});

test('BS2: a second device gets the same bookmarks and removes one; the account keeps the removal', async () => {
  const b = await device();
  await login(b.page, 'marks@example.com');
  assert.equal(await until(() => local(b.page), 'quran=[[2,255],[1,2]] hadith=[["tirmidhi",33,2158]] dua=[["daily-dua",3]]'),
    'quran=[[2,255],[1,2]] hadith=[["tirmidhi",33,2158]] dua=[["daily-dua",3]]', 'newest first, like on the first device');
  await b.page.goto(stack.url + '/quran'); await b.page.waitForSelector('.qr-markrow[data-m="1:2"]');
  await b.page.click('.qr-markrow[data-m="1:2"] button');
  await b.page.goto(stack.url + '/saved');
  assert.equal(await until(() => rows(UID), 'dua|daily-dua:3|true,hadith|tirmidhi:33:2158|true,quran|1:2|false,quran|2:255|true'),
    'dua|daily-dua:3|true,hadith|tirmidhi:33:2158|true,quran|1:2|false,quran|2:255|true', 'sent when leaving the page');
  await b.ctx.close();
});

test('BS3: the first device (still holding 1:2) shows the removal after a reload; its older copy does not bring it back', async () => {
  const { page } = first;
  assert.match(await local(page), /\[1,2\]/, 'the first device still has it before syncing');
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-marks');
  assert.equal(await until(() => page.locator('.qr-markrow[data-m="1:2"]').count(), 0), 0, 'the open list is refreshed');
  assert.equal(await page.locator('.qr-markrow[data-m="2:255"]').count(), 1);
  assert.equal(rows(UID), 'dua|daily-dua:3|true,hadith|tirmidhi:33:2158|true,quran|1:2|false,quran|2:255|true');
});

test('BS4: another account on a used device starts from its own bookmarks; the first account\'s are not copied', async () => {
  const { ctx, page } = await device();
  await page.goto(stack.url + '/robots.txt');
  await page.evaluate(uid => {
    localStorage.setItem('alfrzo.quran.marks', JSON.stringify([[2, 255]]));
    localStorage.setItem('alfrzo.marks.sync', JSON.stringify({ owner: uid, log: {} }));
  }, UID);
  const other = await signup(page, 'Other Member', 'other-marks@example.com');
  assert.equal(await until(() => local(page), 'quran=[] hadith=[] dua=[]'), 'quran=[] hadith=[] dua=[]');
  assert.equal(rows(other), '');
  await page.goto(stack.url + '/dua/morning-dhikr'); await page.waitForSelector('.hd-mark');
  await page.locator('.hd-mark').first().click();
  assert.equal(await until(() => rows(other), 'dua|morning-dhikr:1|true'), 'dua|morning-dhikr:1|true');
  assert.equal(rows(UID), 'dua|daily-dua:3|true,hadith|tirmidhi:33:2158|true,quran|1:2|false,quran|2:255|true', 'the first account is unchanged');
  await ctx.close();
});

test('BS5: before 026 is run (no sync function), bookmarks work on the device as before and nothing is sent again', async () => {
  sql(`alter function bookmarks_sync(jsonb) rename to bookmarks_sync_off; notify pgrst, 'reload schema'`);
  try {
    await new Promise(r => setTimeout(r, 1500));
    const { ctx, page } = await device();
    const calls = []; page.on('request', r => { if (r.url().includes('/rpc/bookmarks_sync')) calls.push(r.url()); });
    await login(page, 'marks@example.com');
    await page.waitForFunction(() => localStorage.getItem('alfrzo.marks.off'), null, { timeout: 8000 });   // the server said: no such function
    await page.goto(stack.url + '/quran/1'); await page.waitForSelector('#v-3 .qr-mark');
    await page.waitForTimeout(800);
    await page.click('#v-3 .qr-mark'); await page.waitForTimeout(3500);
    assert.equal(await local(page), 'quran=[[1,3]] hadith=[] dua=[]');
    assert.equal(calls.length, 1, 'one try only; not again on the next page load or after a bookmark');
    await ctx.close();
  } finally { sql(`alter function bookmarks_sync_off(jsonb) rename to bookmarks_sync; notify pgrst, 'reload schema'`); }
  assert.deepEqual(errors, []);
});
