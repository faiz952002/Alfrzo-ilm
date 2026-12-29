// The prayer record (/namaz) with the account (migration 030), Ramadan, quiz, hifz, photo card, mosque near me and the
// inheritance calculator in the browser. Everything except the prayer record stays on the device.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { startStack, sql } from './harness.mjs';
import { NULL_PARTS, nullProblems } from './nullparts.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser, UID; const errors = [], PW = 'Passw0rd!x';
before(async () => { stack = await startStack(); browser = await chromium.launch({ channel: 'chromium' }); });
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });
const PLACE = { place: { name: 'Dhanbad', lat: 23.8, lng: 86.43, tz: 'Asia/Kolkata' }, method: 'karachi', asr: 'hanafi', hijriAdj: 0 };
const device = async ({ lang = 'en', time = null, place = false } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(NULL_PARTS); if (time) await ctx.clock.install({ time: new Date(time) });
  await ctx.addInitScript(([l, p]) => { try { localStorage.setItem('askdeen.lang', l); if (p && !localStorage.getItem('az.daily.v1')) localStorage.setItem('az.daily.v1', JSON.stringify(p)); } catch {} }, [lang, place ? PLACE : null]);
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  return { ctx, page };
};
const go = (page, path) => page.goto(stack.url + path);
const signup = async (page, name, email) => {
  await go(page, '/signup'); await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 }); return sql(`select id from auth.users where email='${email}'`);
};
const login = async (page, email) => { await go(page, '/login'); await page.fill('#em', email); await page.fill('#pw', PW); await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname !== '/login', null, { timeout: 8000 }); };
const until = async (fn, want, ms = 12000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v === want) return v; await new Promise(r => setTimeout(r, 200)); } return v; };
const mark = (page, slot, x) => page.click(`[data-slot=${slot}] [data-mark=${x}]`);
const owed = page => page.locator('.nz-owed input').evaluateAll(a => a.map(x => x.value).join(' '));
const row = uid => sql(`select coalesce((select string_agg(marks, ',' order by day) from worship_days where user_id='${uid}'), '')||'|'||coalesce((select array_to_string(counts, ' ') from worship_owed where user_id='${uid}'), '')`);

test('WS1: prayers are marked, a missed one is counted to be made up, earlier days can be filled in, all of it is there after a reload', async () => {
  const { ctx, page } = await device({ place: true });
  await go(page, '/namaz'); await page.waitForSelector('.nz-list'); assert.equal(await page.locator('.nz-list li').count(), 5);
  await mark(page, 'fajr', 'p'); await mark(page, 'dhuhr', 'p'); await mark(page, 'asr', 'm');
  assert.equal(await page.locator('.nz-ring b').innerText(), '2'); assert.equal(await owed(page), '0 0 1 0 0 0 0');
  await page.click('[data-owed=asr] [data-less]'); assert.equal(await owed(page), '0 0 0 0 0 0 0'); assert.ok(await page.locator('[data-owed=asr] [data-less]').isDisabled());
  assert.ok(await page.locator('[data-day=next]').isDisabled(), 'no marking of days that have not come'); await page.click('[data-day=back]');
  for (const s of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) await mark(page, s, 'p');
  assert.match(await page.locator('.nz-sum').innerText(), /5 \/ 5 prayers\s+All five for 1 days in a row/);
  await page.click('.nz-many summary'); await page.fill('.nz-many input', '30'); await page.click('[data-many]'); assert.equal(await owed(page), '30 30 30 30 30 30 0');
  await page.reload(); await page.waitForSelector('.nz-list');
  assert.equal(await page.locator('.nz-ring b').innerText(), '2'); assert.equal(await owed(page), '30 30 30 30 30 30 0'); assert.equal(await page.locator('.nz-weeks .n5').count(), 1);
  assert.match(await page.locator('[data-slot=fajr]').innerText(), /\d:\d\d/, 'with a place the time is shown'); assert.deepEqual(await nullProblems(page), []); await ctx.close();
});

test('WS2: the record goes with the account to a second device and back; another member on the same device sees nothing of it', async () => {
  const a = await device(); await go(a.page, '/namaz'); await mark(a.page, 'fajr', 'p'); await mark(a.page, 'isha', 'm');
  UID = await signup(a.page, 'Prayer Member', 'namaz@example.com'); assert.equal(await until(() => row(UID), 'p---m-|0 0 0 0 1 0 0'), 'p---m-|0 0 0 0 1 0 0');
  const b = await device(); await login(b.page, 'namaz@example.com'); await go(b.page, '/namaz');
  assert.equal(await until(() => owed(b.page), '0 0 0 0 1 0 0'), '0 0 0 0 1 0 0'); assert.equal(await b.page.locator('[data-slot=fajr] [data-mark=p]').getAttribute('aria-pressed'), 'true');
  await mark(b.page, 'dhuhr', 'p'); await b.page.click('[data-owed=isha] [data-less]'); assert.equal(await until(() => row(UID), 'pp--m-|0 0 0 0 0 0 0'), 'pp--m-|0 0 0 0 0 0 0');
  await a.page.goto(stack.url + '/namaz'); await a.page.waitForSelector('.nz-list'); assert.equal(await until(() => a.page.locator('.nz-ring b').innerText(), '2'), '2'); assert.equal(await owed(a.page), '0 0 0 0 0 0 0');
  await b.ctx.close();
  // somebody else signs in on the first device: only their own record, and nothing of the first one is copied
  const kept = await a.page.evaluate(() => localStorage.getItem('alfrzo.worship')); await a.ctx.close();
  const c = await device(); await go(c.page, '/robots.txt'); await c.page.evaluate(x => localStorage.setItem('alfrzo.worship', x), kept);
  const other = await signup(c.page, 'Other Member', 'other-namaz@example.com'); await go(c.page, '/namaz'); assert.equal(await until(() => c.page.locator('.nz-ring b').innerText(), '0'), '0');
  assert.equal(row(other), '|'); assert.equal(row(UID), 'pp--m-|0 0 0 0 0 0 0'); await c.ctx.close();
});

test('WS3: before 030 is run the record works on the device, and the server is asked only once', async () => {
  sql(`alter function worship_sync(jsonb) rename to worship_sync_off; notify pgrst, 'reload schema'`);
  try {
    await new Promise(r => setTimeout(r, 1500)); const { ctx, page } = await device(), calls = []; page.on('request', r => { if (r.url().includes('/rpc/worship_sync')) calls.push(1); });
    await login(page, 'namaz@example.com'); await page.waitForFunction(() => localStorage.getItem('alfrzo.worship.off'), null, { timeout: 8000 });
    await go(page, '/namaz'); await mark(page, 'maghrib', 'm'); await page.waitForTimeout(3000); assert.equal(await owed(page), '0 0 0 1 0 0 0'); assert.equal(calls.length, 1); assert.match(await page.locator('#root').innerText(), /only on your phone/); await ctx.close();
  } finally { sql(`alter function worship_sync_off(jsonb) rename to worship_sync; notify pgrst, 'reload schema'`); }
});

test('WS4: Ramadan: before it begins, while it runs (count down, fasts kept and to make up, the month\'s times), first card on /daily', async () => {
  const x = await device({ time: '2026-12-29T06:00:00Z' }); await go(x.page, '/ramadan'); await x.page.waitForSelector('.rz-hero');
  assert.match(await x.page.locator('.rz-hero').innerText(), /41 days until Ramadan 1448\s+About 8 February 2027/); assert.equal(await x.page.locator('.rz-mine').count(), 0); await x.page.waitForSelector('.dy-place'); await x.ctx.close();
  const { ctx, page } = await device({ time: '2027-02-20T09:30:00Z', place: true }); await go(page, '/ramadan'); await page.waitForSelector('.rz-count');
  assert.match(await page.locator('.rz-hero').innerText(), /Fast 13[\s\S]*Iftar in\s+2:4\d:\d\d[\s\S]*Sehri ends\s+4:5\d am[\s\S]*Iftar\s+5:4\d pm[\s\S]*Dhanbad/);
  await page.click('.rz-pick [data-mark=f]'); await page.click('.rz-days button >> nth=11'); await page.click('.rz-pick [data-mark=m]'); assert.match(await page.locator('.rz-mine').innerText(), /1 fasts kept/);
  assert.equal(await page.locator('.nz-owed input').inputValue(), '1'); await page.click('.rz-days button >> nth=20'); assert.equal(await page.locator('.rz-pick [data-mark]').count(), 0, 'a day to come cannot be marked');
  assert.equal(await page.locator('.rz-tab tbody tr').count(), 29); assert.equal(await page.locator('.rz-tab tr.now td').first().innerText(), '13'); await page.waitForSelector('.rz-ar'); assert.equal(await page.locator('.rz-dua a').getAttribute('href'), '/dua/daily-dua#d-12');
  assert.deepEqual(await nullProblems(page), []);
  await go(page, '/namaz'); await page.waitForSelector('[data-slot=fast]'); assert.equal(await page.locator('[data-slot=fast] [data-mark=f]').getAttribute('aria-pressed'), 'true');
  await go(page, '/daily'); await page.waitForSelector('.dy-card'); assert.match(await page.locator('.dy-card').first().innerText(), /Ramadan\s+Fast 13/); await ctx.close();
});

test('WS5: a whole round of the quiz: right and wrong answers, the result, and the best result is remembered', async () => {
  const { ctx, page } = await device();
  for (const topic of ['surah', 'verse', 'next', 'names']) {
    await go(page, '/quiz'); await page.click(`[data-topic=${topic}]`); const miss = topic === 'surah' ? 1 : 0;
    for (let i = 0; i < 10; i++) {
      await page.waitForFunction(n => document.querySelector('.qz-top b')?.textContent === `${n} / 10`, i + 1); const right = +(await page.locator('.qz-card').getAttribute('data-right')), n = await page.locator('.qz-opts button').count(), at = i < miss ? (right + 1) % n : right;
      await page.click(`.qz-opts [data-i="${at}"]`); assert.equal(await page.locator('.qz-opts .ok').count(), 1); assert.equal(await page.locator('.qz-opts .no').count(), i < miss ? 1 : 0); assert.match(await page.locator('.qz-after a').getAttribute('href'), /^\/(quran\/\d+(#v-\d+)?|asma-ul-husna#n-\d+)$/); await page.click('[data-next]');
    }
    assert.equal(await page.locator('.qz-end h2').innerText(), `${10 - miss} of 10 correct`); assert.equal(await page.locator('.qz-wrong li').count(), miss); assert.deepEqual(await nullProblems(page), []);
  }
  await go(page, '/quiz'); assert.match(await page.locator('[data-topic=surah]').innerText(), /Best: 9\/10 · played 1 times/); await ctx.close();
});

test('WS6: hifz: words are hidden and shown again, what is known is remembered, opened from the surah', async () => {
  const { ctx, page } = await device(); await go(page, '/quran/112'); await page.click('.qr-hifz'); await page.waitForSelector('.hf-v'); assert.equal(await page.locator('.hf-v').count(), 4); assert.equal(await page.locator('.hf-w').count(), 0);
  const all = await page.locator('.hf-ar').first().innerText(); await page.click('[data-level=first]'); assert.ok(await page.locator('.hf-v >> nth=0 >> .hf-w').count() >= 3);
  await page.click('.hf-w >> nth=0'); assert.equal(await page.locator('.hf-seen').count(), 1); await page.click('[data-level=none]'); await page.click('[data-v="1"] [data-show]'); assert.equal(await page.locator('[data-v="1"] .hf-w').count(), 0); assert.equal(await page.locator('.hf-ar').first().innerText(), all, 'the verse itself is unchanged');
  for (const v of [1, 2, 3, 4]) await page.click(`[data-know="${v}"]`); assert.match(await page.locator('.hf-set').innerText(), /4 \/ 4 verses/); await page.reload(); await page.waitForSelector('.hf-v.done'); assert.equal(await page.locator('.hf-v.done').count(), 4);
  assert.match(await page.locator('.hf-mine').innerText(), /4 \/ 4\s+Revise/); assert.deepEqual(await nullProblems(page), []); await ctx.close();
});

test('WS7: photo card of a verse, a dua and a hadith: a real PNG; a text that does not fit is never cut', async () => {
  const { ctx, page } = await device();
  const png = async (path, sel, name, size) => {
    await go(page, path); await page.click(sel); await page.waitForSelector('.pc-canvas[data-ok=true]'); await page.click(`[data-pc="shape:${size}"]`);
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-pc=save]')]); assert.equal(d.suggestedFilename(), name); const b = fs.readFileSync(await d.path()); assert.equal(b.toString('latin1', 1, 4), 'PNG'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  };
  assert.equal(await png('/quran/112', '#v-1 [data-card]', 'alfrzo-ilm-quran-112-1.png', 'square'), '1080x1080'); assert.equal(await png('/dua/daily-dua', '#d-12 [data-card]', 'alfrzo-ilm-dua-12.png', 'story'), '1080x1920');
  await go(page, '/quran/2'); await page.waitForSelector('#v-282'); await page.click('#v-282 [data-card]'); await page.waitForSelector('.pc-canvas', { state: 'attached' }); await page.click('[data-pc="shape:square"]');
  assert.equal(await page.locator('.pc-canvas').getAttribute('data-ok'), 'false'); assert.ok(await page.locator('.pc-canvas').isHidden()); assert.ok(await page.locator('[data-pc=save]').isDisabled()); assert.match(await page.locator('.pc-prev').innerText(), /was not cut/);
  await page.keyboard.press('Escape'); await page.evaluate(() => localStorage.setItem('alfrzo.hadith.view', 'list')); assert.equal(await png('/hadith/nawawi/1', '#h-3 [data-card]', 'alfrzo-ilm-nawawi-3.png', 'story'), '1080x1920'); assert.deepEqual(await nullProblems(page), []); await ctx.close();
});

test('WS8: mosque near me opens the map only when it is pressed; inheritance: shares, amounts, who gets nothing, and the warning', async () => {
  const { ctx, page } = await device({ place: true }), out = []; page.on('request', r => { if (/google\.com\/maps/.test(r.url())) out.push(r.url()); });
  await go(page, '/mosques'); await page.waitForSelector('.mo-duas .rz-ar'); assert.equal(await page.locator('.mo-duas .rz-ar').count(), 2); assert.deepEqual(await page.locator('.mo-open').evaluateAll(a => a.map(x => x.href)), ['https://www.google.com/maps/search/?api=1&query=mosque', 'https://www.google.com/maps/search/?api=1&query=mosque%20near%20Dhanbad']); assert.deepEqual(out, []);
  await go(page, '/inheritance'); assert.match(await page.locator('.ih-warn').innerText(), /No scholar has checked this calculator yet/);
  const plus = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.click(`[data-heir=${k}] button >> nth=1`); }; const parts = () => page.locator('[data-share]').evaluateAll(a => a.map(x => `${x.dataset.share} ${x.dataset.part}`).join(', '));
  await plus('wife'); await plus('son', 2); await plus('daughter'); await plus('mother'); assert.equal(await parts(), 'wife 1/8, mother 1/6, son 17/30, daughter 17/120');
  await page.fill('[data-ih=total]', '1200000'); await page.fill('[data-ih=debts]', '240000'); assert.match(await page.locator('[data-share=son]').innerText(), /2,72,000/);
  await page.click('.ih-more summary >> nth=1'); await plus('brother'); assert.match(await page.locator('.ih-out').innerText(), /These receive nothing: Full brother \(because of: Son\)/);
  await page.click('[data-who=woman]'); assert.equal(await page.locator('[data-heir=wife]').count(), 0); await plus('husband'); assert.match(await parts(), /^husband 1\/4/); assert.deepEqual(await nullProblems(page), []);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => /inherit|virasat/.test(k))), false, 'nothing typed here is kept'); await ctx.close();
});

test('WS9: all new pages in four languages: nothing wider than the phone, no missing text, linked from Learn', async () => {
  for (const lang of ['hi', 'en', 'ur', 'ar']) {
    const { ctx, page } = await device({ lang, place: true, time: '2027-02-20T09:30:00Z' });
    for (const p of ['/namaz', '/ramadan', '/quiz', '/hifz?s=67', '/mosques', '/inheritance']) {
      await go(page, p); await page.waitForSelector('h1'); await page.waitForTimeout(350); const x = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, text: document.querySelector('#root').innerText, title: document.title }));
      assert.ok(x.wide <= 0, `${lang} ${p}: ${x.wide} px too wide`); assert.equal(/\b(nz|rz|qz|hf|pc|mo|ih)\.[a-z]/.test(x.text), false, `${lang} ${p}: a key instead of a text`); assert.ok(x.text.length > 150 && x.title.length > 5); assert.deepEqual(await nullProblems(page), [], lang + p);
    }
    await go(page, '/learn'); await page.waitForSelector('.ln-rows'); assert.deepEqual(await page.locator('.ln-rows >> nth=1 >> a').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['/namaz', '/ramadan', '/hifz', '/quiz', '/mosques', '/inheritance']); await ctx.close();
  }
  assert.deepEqual(errors, []);
});
