// Quran reading progress with the account (migration 027) in the browser, end to end through PostgREST and RLS:
// the verse last read and the khatam progress go to the account; a second device shows the same "continue reading"
// verse and khatam and ticks another juz; the first device shows it after a reload; another account on a used device
// starts from its own progress; before 027 is run the progress works on the device as before.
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
const row = uid => sql(`select coalesce((select coalesce(last_s||':'||last_v, '-')||'|'||juz_read::text||'|'||khatam_done from quran_progress where user_id='${uid}'), '')`);
const until = async (fn, want, ms = 12000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v === want) return v; await new Promise(r => setTimeout(r, 200)); } return v; };
const juzTab = async page => { await page.goto(stack.url + '/quran'); await page.waitForSelector('[data-tab="juzs"]'); await page.click('[data-tab="juzs"]'); };
const progress = page => page.locator('.qr-ktext').innerText();
const cont = async page => (await page.locator('.qr-cont').count()) ? page.locator('.qr-cont').getAttribute('href') : '';

before(async () => { stack = await startStack(); browser = await chromium.launch({ channel: 'chromium' }); });
after(async () => { await first?.ctx.close(); await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('QS1: progress made signed out goes to the account at sign-in; later changes are sent after a short pause', async () => {
  first = await device(); const { page } = first;
  await juzTab(page);
  await page.click('.qr-jread[data-j="1"]');
  UID = await signup(page, 'Progress Member', 'progress@example.com');
  assert.equal(await until(() => row(UID), '-|{1}|0'), '-|{1}|0', 'the khatam progress is kept with the account');
  await page.goto(stack.url + '/quran/2#v-255'); await page.waitForSelector('#v-255.hl');
  await juzTab(page); await page.click('.qr-jread[data-j="2"]');
  assert.equal(await until(() => row(UID), '2:255|{1,2}|0'), '2:255|{1,2}|0', 'the verse is sent when leaving the surah, the juz after a pause');
});

test('QS2: a second device shows the same verse and khatam and ticks another juz', async () => {
  const b = await device();
  await login(b.page, 'progress@example.com');
  await juzTab(b.page);
  assert.equal(await until(() => cont(b.page), '/quran/2#v-255'), '/quran/2#v-255', '"continue reading" shows the verse read on the other device');
  assert.equal(await until(() => progress(b.page), '2/30 juz read'), '2/30 juz read');
  if (await b.page.locator('[data-tab="juzs"][aria-pressed="false"]').count()) await b.page.click('[data-tab="juzs"]');   // the page was refreshed
  await b.page.click('.qr-jread[data-j="3"]');
  assert.equal(await until(() => row(UID), '2:255|{1,2,3}|0'), '2:255|{1,2,3}|0');
  await b.ctx.close();
});

test('QS3: the first device shows the other device\'s juz after a reload', async () => {
  const { page } = first;
  await juzTab(page);
  assert.equal(await until(() => progress(page), '3/30 juz read'), '3/30 juz read');
  assert.equal(row(UID), '2:255|{1,2,3}|0', 'its older copy does not undo the change');
});

test('QS4: another account on a used device starts from its own progress; the first account\'s is not copied', async () => {
  const { ctx, page } = await device();
  await page.goto(stack.url + '/robots.txt');
  await page.evaluate(uid => {
    localStorage.setItem('alfrzo.quran.last', JSON.stringify({ s: 2, v: 255 }));
    localStorage.setItem('alfrzo.quran.khatam', JSON.stringify({ read: [1, 2, 3], done: 0 }));
    localStorage.setItem('alfrzo.quran.sync', JSON.stringify({ owner: uid }));
  }, UID);
  const other = await signup(page, 'Other Reader', 'other-progress@example.com');
  assert.equal(await until(() => page.evaluate(() => localStorage.getItem('alfrzo.quran.khatam') + '|' + localStorage.getItem('alfrzo.quran.last')), 'null|null'), 'null|null');
  await juzTab(page);
  assert.equal(await progress(page), '0/30 juz read'); assert.equal(await cont(page), '');
  assert.equal(row(other), '');
  await page.click('.qr-jread[data-j="30"]');
  assert.equal(await until(() => row(other), '-|{30}|0'), '-|{30}|0');
  assert.equal(row(UID), '2:255|{1,2,3}|0', 'the first account is unchanged');
  await ctx.close();
});

test('QS5: before 027 is run (no sync function), the progress works on the device as before and nothing is sent again', async () => {
  sql(`alter function quran_progress_sync(jsonb) rename to quran_progress_sync_off; notify pgrst, 'reload schema'`);
  try {
    await new Promise(r => setTimeout(r, 1500));
    const { ctx, page } = await device();
    const calls = []; page.on('request', r => { if (r.url().includes('/rpc/quran_progress_sync')) calls.push(r.url()); });
    await login(page, 'progress@example.com');
    await page.waitForFunction(() => localStorage.getItem('alfrzo.quran.syncoff'), null, { timeout: 8000 });   // the server said: no such function
    await juzTab(page);
    await page.click('.qr-jread[data-j="5"]'); await page.waitForTimeout(3000);
    assert.equal(await progress(page), '1/30 juz read');
    assert.equal(calls.length, 1, 'one try only; not again on the next page load or after a change');
    await ctx.close();
  } finally { sql(`alter function quran_progress_sync_off(jsonb) rename to quran_progress_sync; notify pgrst, 'reload schema'`); }
  assert.deepEqual(errors, []);
});
