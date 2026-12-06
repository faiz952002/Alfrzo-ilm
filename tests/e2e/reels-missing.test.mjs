// Browser tests for a published reel whose video file is missing from storage (seen on production): visitors get a
// short "not available" notice instead of an empty black box, the admin sees "File missing" in Admin -> Reels and can
// hide the reel (nothing is deleted). Real Chromium -> our server -> real PostgREST -> real PostgreSQL with RLS
// (disposable test database only; see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser; const errors = [];
const PW = 'Passw0rd!x';
const mk = async (lang = 'en', who = 'x') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${who}] pageerror: ${e.message}`));
  return { ctx, page };
};
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); } };
const go = (page, p) => page.goto(stack.url + p);
const signup = async (page, name, email) => {
  await go(page, '/signup');
  await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
};
const uid = email => sql(`select id from auth.users where email='${email}'`);

let visitor, admin, SC, REEL;
before(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  visitor = await mk('en', 'visitor'); admin = await mk('en', 'admin');
  await signup(admin.page, 'Reel Admin', 'radmin@example.com');
  sql(`update profiles set role='admin' where id='${uid('radmin@example.com')}'`);
  SC = '90e00000-0000-4000-8000-0000000000c1';
  sql(`insert into auth.users(id,email,raw_user_meta_data) values ('${SC}','reelsch@example.com','{"display_name":"Sheikh Reel"}')`);
  sql(`update profiles set role='scholar' where id='${SC}'; insert into scholars(id,verified,verified_at) values ('${SC}',true,now()) on conflict (id) do update set verified=true`);
  // the database row exists, the video file was never stored (the production case)
  REEL = sql(`insert into reels(scholar_id,video_path,caption) values ('${SC}','${SC}/4a29895e-d7ed-4dc5-8947-226951e8ee6a.mp4','Missing file reel') returning id`);
  sql(`update reels set status='published' where id='${REEL}'`);
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('RM1: visitors see a short notice instead of an empty video (reels page and home)', async () => {
  const p = visitor.page;
  await go(p, '/reels'); await p.waitForSelector('article.reel.reel-gone', { timeout: 15000 });
  assert.equal(await p.locator('article.reel.reel-gone').getAttribute('data-gone'), 'This video is not available right now');
  assert.match(await p.locator('article.reel').innerText(), /Missing file reel/, 'the caption and scholar stay readable');
  await shot(p, 'rm1-reels');
  await go(p, '/'); await p.waitForSelector('a.h5-reel.reel-gone', { timeout: 15000 });
  assert.equal(sql(`select status from reels where id='${REEL}'`), 'published', 'nothing is changed by viewing');
});

test('RM2: admin sees "File missing" under Published reels and hides the reel; nothing is deleted', async () => {
  const p = admin.page;
  await go(p, '/admin?tab=reels'); await p.waitForSelector('.adm-reel');
  await p.waitForSelector('.adm-reel.is-missing', { timeout: 15000 });
  assert.match(await p.locator('main').innerText(), /No reels are waiting for review[\s\S]*Published reels[\s\S]*1 file\(s\) missing/);
  await shot(p, 'rm2-admin');
  await p.click(`.adm-reel[data-id="${REEL}"] button:has-text("Hide")`);
  await p.click('.sheet button:has-text("Hide"), .overlay button:has-text("Hide")');
  await p.waitForSelector(`.adm-reel[data-id="${REEL}"]`, { state: 'detached' });
  assert.equal(sql(`select status from reels where id='${REEL}'`), 'hidden');
  assert.equal(sql(`select count(*) from reels where id='${REEL}'`), '1', 'the row is kept');
  assert.equal(sql(`select count(*) from audit_logs where action='hide_content' and target='${REEL}'`), '1');
  const v = visitor.page;
  await go(v, '/reels'); await v.waitForSelector('main .empty');
  assert.equal(await v.locator('article.reel').count(), 0, 'the hidden reel is out of the public feed');
});

test('RM3: a visitor cannot hide a reel (admin only); no page errors', async () => {
  const id = sql(`insert into reels(scholar_id,video_path,caption) values ('${SC}','${SC}/90e00000-0000-4000-8000-0000000000f2.mp4','Second reel') returning id`);
  sql(`update reels set status='published' where id='${id}'`);
  const p = visitor.page; await go(p, '/');
  const st = await p.evaluate(async rid => {
    const c = window.ASKDEEN;
    const r = await fetch(`${c.SUPABASE_URL}/rest/v1/rpc/admin_hide_content`, { method: 'POST', headers: { apikey: c.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_type: 'reel', p_id: rid }) });
    return r.status;
  }, id);
  assert.ok(st >= 400, `refused (${st})`);
  assert.equal(sql(`select status from reels where id='${id}'`), 'published');
  assert.deepEqual(errors, []);
});
