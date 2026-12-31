// Browser tests for Phase 7 dashboards: the member's hub (/hub), the scholar dashboard's Overview / Reviews /
// Earnings / Calls tabs, and the admin Overview figures + Analytics tab (migration 020). Real Chromium -> our server ->
// real PostgREST -> real PostgreSQL with RLS (disposable test database only; see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startStack, sql } from './harness.mjs';
import { NULL_PARTS, nullProblems } from './nullparts.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser; const errors = [];
const PW = 'Passw0rd!x';
const mk = async (lang = 'en', who = 'x') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1), acceptDownloads: true });
  await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${who}] pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${who}] console: ${m.text()}`); });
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
const rpc = async (page, fn, args) => {
  const tok = await page.evaluate(() => JSON.parse(localStorage.getItem('askdeen.session.v1')).access_token), cfg = await page.evaluate(() => window.ASKDEEN);
  const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args),
    headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' } });
  return { status: r.status, text: await r.text() };
};
const tile = (page, k) => page.locator(`.dash-tile[data-k="${k}"] b`).first().innerText();

let user, scholar, admin, U, SC, AD;
const C2 = '70e00000-0000-4000-8000-0000000000c2';

before(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  user = await mk('en', 'user'); scholar = await mk('en', 'scholar'); admin = await mk('en', 'admin');
  await signup(user.page, 'Hub Member', 'hub@example.com');
  await signup(scholar.page, 'Sheikh Dash', 'sdash@example.com');
  await signup(admin.page, 'Dash Admin', 'dadmin@example.com');
  U = uid('hub@example.com'); SC = uid('sdash@example.com'); AD = uid('dadmin@example.com');
  sql(`insert into auth.users(id,email,raw_user_meta_data) values ('${C2}','client2@example.com','{"display_name":"Second Client"}')`);
  sql(`update profiles set role='admin' where id='${AD}'`);
  sql(`update profiles set role='scholar' where id='${SC}'; insert into scholars(id,verified,verified_at) values ('${SC}',true,now()) on conflict (id) do update set verified=true`);
  const K = n => `70e00000-0000-4000-8000-00000000c00${n}`;
  sql(`insert into consultations(id,user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values
       ('${K(1)}','${U}','${SC}','video',50000,30, now() - interval '2 days','completed'),
       ('${K(2)}','${C2}','${SC}','audio',30000,15, now() - interval '1 day','cancelled'),
       ('${K(3)}','${U}','${SC}','video',0,15, now() + interval '1 day','confirmed'),
       ('${K(4)}','${C2}','${SC}','audio',0,15, now() - interval '3 days','completed'),
       ('${K(5)}','${U}','${SC}','audio',0,15, now() - interval '4 days','completed')`);
  sql(`insert into payments(user_id,amount_paise,provider,provider_payment_id,status,purpose,ref_id,refunded_paise) values
       ('${U}',50000,'razorpay','pay_d1','paid','consultation','${K(1)}',0), ('${C2}',30000,'razorpay','pay_d2','refunded','consultation','${K(2)}',30000)`);
  sql(`insert into payment_refunds(payment_id,provider_refund_id,amount_paise) select id,'rfnd_d2',30000 from payments where provider_payment_id='pay_d2'`);
  sql(`insert into scholar_reviews(consultation_id,scholar_id,user_id,rating,comment,hidden) values
       ('${K(1)}','${SC}','${U}',5,'Very helpful answer',false), ('${K(4)}','${SC}','${C2}',2,'rude words here',true)`);
  sql(`insert into scholar_followers(user_id,scholar_id) values ('${U}','${SC}')`);
  const cat = sql(`select id from categories where not is_group and active order by sort_order, id limit 1`);
  sql(`insert into questions(id,user_id,category_id,title) values ('70e00000-0000-4000-8000-00000000a001','${U}',${cat},'How is zakat on gold counted?'),
       ('70e00000-0000-4000-8000-00000000a002','${U}',${cat},'Is fasting needed while travelling?')`);
  sql(`update questions set status='open' where id in ('70e00000-0000-4000-8000-00000000a001','70e00000-0000-4000-8000-00000000a002')`);
  sql(`insert into answers(question_id,scholar_id,body,status) values ('70e00000-0000-4000-8000-00000000a001','${SC}','Zakat is due on gold once the nisab is reached and a lunar year has passed.','published')`);
  sql(`insert into calls(id,video,consultation_id,host_id,status,started_at,ended_at) values
       ('70e00000-0000-4000-8000-0000000ca111',true,'${K(1)}','${U}','ended', now() - interval '2 days', now() - interval '2 days' + interval '10 minutes'),
       ('70e00000-0000-4000-8000-0000000ca222',false,'${K(3)}','${U}','missed', null, null)`);
  sql(`insert into call_participants(call_id,user_id,role,status) values
       ('70e00000-0000-4000-8000-0000000ca111','${U}','host','left'), ('70e00000-0000-4000-8000-0000000ca111','${SC}','guest','left'),
       ('70e00000-0000-4000-8000-0000000ca222','${U}','host','left'), ('70e00000-0000-4000-8000-0000000ca222','${SC}','guest','missed')`);
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('D1: member hub: own figures, quick actions, next booking, calls, a finished booking to review; linked from the profile', async () => {
  const p = user.page;
  await go(p, '/profile'); await p.click('a.li[href="/hub"]');
  await p.waitForSelector('.dash-tile[data-k="upcoming"]');
  assert.equal(await p.locator('h1').first().innerText(), 'My Hub');
  assert.equal(await tile(p, 'upcoming'), '1');
  assert.equal(await tile(p, 'waiting'), '1');
  assert.equal(await tile(p, 'answered'), '1');
  assert.equal(await tile(p, 'following'), '1');
  assert.equal(await tile(p, 'calls'), '2');
  assert.equal(await tile(p, 'toreview'), '1', 'K5 is finished and not reviewed yet; K1 already has a review');
  assert.equal(await p.locator('.hub-actions a').count(), 3);
  assert.deepEqual(await p.locator('.hub-actions a').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['/ask', '/ulama', '/scholars']);
  assert.equal(await p.locator('[data-booking]').count(), 1);
  assert.match(await p.locator('[data-booking]').innerText(), /Sheikh Dash/);
  assert.equal(await p.locator('.li:has(.tag.warn)').count(), 1, 'the missed call is marked');
  await shot(p, 'd7-hub');
  // a scholar's hub is their own member view: none of the scholar's clients' figures
  await go(scholar.page, '/hub'); await scholar.page.waitForSelector('.dash-tile[data-k="upcoming"]');
  assert.equal(await tile(scholar.page, 'upcoming'), '0');
  // visitors are sent to log in
  const { ctx, page } = await mk('en', 'visitor');
  await go(page, '/hub'); await page.waitForFunction(() => location.pathname === '/login');
  await ctx.close();
});

test('D2: scholar Overview: own figures with refunds taken off; period chips; stars with the hidden review counted apart', async () => {
  const p = scholar.page;
  await go(p, '/dashboard'); await p.waitForSelector('.utabs [data-tab="overview"]');
  assert.deepEqual(await p.locator('.utabs [data-tab]').evaluateAll(b => b.map(x => x.dataset.tab)),
    ['queue', 'mine', 'consults', 'overview', 'reviews', 'earnings', 'calls', 'reels', 'profile'], 'all earlier tabs are kept');
  await p.click('.utabs [data-tab="overview"]'); await p.waitForSelector('.dash-tile[data-k="rating"]');
  assert.equal(new URL(p.url()).searchParams.get('tab'), 'overview');
  assert.equal(await tile(p, 'rating'), '★ 5.0');
  assert.equal(await tile(p, 'followers'), '1');
  assert.equal(await tile(p, 'answers'), '1');
  assert.equal(await tile(p, 'done'), '3');
  assert.equal(await tile(p, 'upcoming'), '1');
  assert.equal(await tile(p, 'net'), '₹500');
  assert.equal(await tile(p, 'calls'), '1');
  assert.equal(await tile(p, 'missed'), '1');
  assert.equal(await tile(p, 'minutes'), '10');
  assert.match(await p.locator('.dash-hbars').innerText(), /★★★★★\s*\n?\s*1/);
  assert.match(await p.locator('.view, main, body').first().innerText(), /1 reviews hidden by an admin/);
  await shot(p, 'd7-scholar-overview');
  await p.click('.dash-range [data-days="7"]'); await p.waitForFunction(() => document.querySelector('.dash-range [data-days="7"]').getAttribute('aria-pressed') === 'true');
  await p.waitForSelector('.dash-tile[data-k="net"]');
  assert.equal(await tile(p, 'net'), '₹500', 'both payments are from this week');
});

test('D3: scholar Reviews (hidden one marked, no reviewer named), Earnings (no client named), Calls', async () => {
  const p = scholar.page;
  await go(p, '/dashboard?tab=reviews'); await p.waitForSelector('.dash-review');
  assert.equal(await p.locator('.dash-review').count(), 2);
  assert.equal(await p.locator('.dash-review.is-hidden').count(), 1);
  assert.match(await p.locator('.dash-review.is-hidden').innerText(), /Hidden/);
  let text = await p.locator('body').innerText();
  assert.doesNotMatch(text, /Hub Member|Second Client/);
  await go(p, '/dashboard?tab=earnings'); await p.waitForSelector('.dash-pay'); await p.waitForSelector('.dash-tile[data-k="received"]');
  assert.equal(await tile(p, 'received'), '₹800');
  assert.equal(await tile(p, 'refunded'), '₹300');
  assert.equal(await tile(p, 'net'), '₹500');
  assert.equal(await tile(p, 'paid'), '2');
  assert.equal(await p.locator('.dash-pay').count(), 2);
  assert.match(await p.locator('.dash-pay[data-pay="refunded"]').innerText(), /Refunded ₹300/);
  assert.match(await p.locator('body').innerText(), /not a payout statement/);
  text = await p.locator('body').innerText();
  assert.doesNotMatch(text, /Hub Member|Second Client|example\.com/);
  await shot(p, 'd7-scholar-earnings');
  await go(p, '/dashboard?tab=calls'); await p.waitForSelector('[data-call]');
  assert.equal(await p.locator('[data-call]').count(), 2);
  assert.equal(await tile(p, 'total'), '2');
  assert.equal(await tile(p, 'minutes'), '10');
});

test('D4: a member or scholar is refused the admin figures and another role\'s functions', async () => {
  for (const fn of ['admin_analytics']) {
    const r = await rpc(user.page, fn, { p_days: 30 });
    assert.ok(r.status >= 400 && /FORBIDDEN/.test(r.text), `${fn} as member: ${r.status} ${r.text}`);
    const s = await rpc(scholar.page, fn, { p_days: 30 });
    assert.ok(s.status >= 400 && /FORBIDDEN/.test(s.text), `${fn} as scholar`);
  }
  for (const fn of ['scholar_dashboard_stats', 'scholar_earnings']) {
    const r = await rpc(user.page, fn, {});
    assert.ok(r.status >= 400 && /FORBIDDEN/.test(r.text), `${fn} as member: ${r.status} ${r.text}`);
  }
  await go(user.page, '/admin'); await user.page.waitForSelector('text=Administrators only.');
  await go(user.page, '/dashboard'); await user.page.waitForFunction(() => location.pathname === '/become-scholar');
});

test('D5: admin Overview figures link to their tabs; Analytics charts, period, top lists and a totals-only CSV', async () => {
  const p = admin.page;
  await go(p, '/admin'); await p.waitForSelector('.kpis .kpi[data-k="refunds_due"]');
  assert.equal(await p.locator('.kpis .kpi').count(), 17);
  assert.equal(await p.locator('.kpi[data-k="reports"]').getAttribute('href'), '/admin?tab=reports');
  assert.equal(await tile(p, 'refunded30'), '₹300');
  assert.equal(await p.locator('.chips button.chip').count(), 15, 'the 13 earlier tabs + Analytics + Wallpapers');
  await shot(p, 'd7-admin-overview');
  await p.click('.chips button.chip:has-text("Analytics")'); await p.waitForSelector('.dash-chart');
  assert.equal(await p.locator('.dash-chart').count(), 8);
  assert.equal(await tile(p, 'received'), '₹800');
  assert.equal(await tile(p, 'refunded'), '₹300');
  assert.match(await p.locator('[data-top="scholars"]').innerText(), /Sheikh Dash/);
  assert.match(await p.locator('.dash-chart[data-series="received"]').getAttribute('aria-label'), /Money received: ₹800/);
  await shot(p, 'd7-admin-analytics');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '');
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'day,new_users,questions,answers,consultations,received_inr,refunded_inr,calls,call_minutes');
  assert.equal(lines.length, 31, 'a header and 30 days');
  assert.doesNotMatch(csv, /@|Hub Member|Second Client|Sheikh/, 'totals only');
  const tot = col => lines.slice(1).reduce((n, l) => n + Number(l.split(',')[col]), 0);
  assert.equal(tot(5), 800); assert.equal(tot(6), 300);
  await p.click('.dash-range [data-days="365"]'); await p.waitForFunction(() => document.querySelectorAll('.dash-chart').length === 8 && document.querySelector('.dash-range [data-days="365"]').getAttribute('aria-pressed') === 'true');
  await p.waitForSelector('.dash-chart[data-series="users"]');
  assert.ok(await p.locator('.dash-chart[data-series="users"] rect').count() <= 53, 'a year is drawn per week');
  // Wallpapers tab: the permission note is not public (032), but the admin still reads and changes it
  await go(p, '/admin?tab=wallpapers'); await p.waitForSelector('.card[data-id] summary');
  const id = await p.locator('.card[data-id]').first().getAttribute('data-id'), one = p.locator(`.card[data-id="${id}"]`), note = one.locator('input[placeholder="Permission note"]');
  await one.locator('summary').click(); await note.fill('Allowed by letter, 1 May'); await one.locator('button:has-text("Save")').click(); await p.waitForSelector('.toast:has-text("Saved")');
  assert.equal(sql(`select permission_note from wallpapers where id = '${id}'`), 'Allowed by letter, 1 May');
  await go(p, '/admin?tab=wallpapers'); await p.waitForSelector(`.card[data-id="${id}"]`);
  assert.equal(await note.inputValue(), 'Allowed by letter, 1 May');
});

test('D6: Hindi: hub and the scholar tabs are translated', async () => {
  const { ctx, page } = await mk('hi', 'hi');
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch {} },
    ['askdeen.session.v1', await scholar.page.evaluate(() => localStorage.getItem('askdeen.session.v1'))]);
  await go(page, '/hub'); await page.waitForSelector('.dash-tile[data-k="upcoming"]');
  assert.equal(await page.locator('h1').first().innerText(), 'मेरा हब');
  await go(page, '/dashboard?tab=overview'); await page.waitForSelector('.dash-tile[data-k="rating"]');
  assert.equal(await page.locator('.utabs [data-tab="earnings"]').innerText(), 'कमाई');
  await shot(page, 'd7-scholar-overview-hi');
  await ctx.close();
});

test('D7: without migration 020 the new tabs stay hidden and nothing else breaks; with it again they return', async () => {
  sql(fs.readFileSync('supabase/rollback/020_revert_dashboards.sql', 'utf8').replace(/^begin;$|^commit;$/gm, ''));
  sql(`notify pgrst, 'reload schema'`);
  await new Promise(r => setTimeout(r, 1500));
  try {
    const p = scholar.page;
    await go(p, '/dashboard?tab=overview'); await p.waitForSelector('.utabs [data-tab="calls"]');
    await p.waitForTimeout(800);
    assert.deepEqual(await p.locator('.utabs [data-tab]').evaluateAll(b => b.map(x => x.dataset.tab)), ['queue', 'mine', 'consults', 'reviews', 'calls', 'reels', 'profile']);
    assert.equal(await p.locator('.utabs [aria-selected="true"]').getAttribute('data-tab'), 'queue');
    await p.click('.utabs [data-tab="calls"]'); await p.waitForSelector('[data-call]');
    assert.equal(await p.locator('.dash-tile').count(), 0, 'no totals without 020');
    await go(user.page, '/hub'); await user.page.waitForSelector('.dash-tile[data-k="upcoming"]');
    assert.equal(await tile(user.page, 'upcoming'), '1');
    await go(admin.page, '/admin'); await admin.page.waitForSelector('.kpis .kpi[data-k="users"]');
    assert.equal(await admin.page.locator('.kpis .kpi').count(), 11, 'the figures from before 020');
    await admin.page.click('.chips button.chip:has-text("Analytics")'); await admin.page.waitForSelector('text=Analytics needs database update 020');
    assert.equal(await admin.page.locator('.view .empty, .dash-chart').count(), 0);
  } finally {
    sql(fs.readFileSync('supabase/migrations/020_dashboards.sql', 'utf8').replace(/^begin;$|^commit;$/gm, ''));
    sql(`notify pgrst, 'reload schema'`);
    await new Promise(r => setTimeout(r, 1500));
  }
  await go(scholar.page, '/dashboard?tab=earnings'); await scholar.page.waitForSelector('.dash-pay');
});

test('D7b: no stray "null" on the signed-in pages of a member, a scholar and an admin', async () => {
  const PAGES = ['/', '/ulama', '/hub', '/profile', '/settings', '/notifications', '/my-questions', '/saved', '/following', '/messages', '/calls', '/ask',
    '/become-scholar', '/dashboard', '/dashboard?tab=overview', '/dashboard?tab=reviews', '/dashboard?tab=earnings', '/dashboard?tab=calls', '/dashboard?tab=reels',
    '/admin', '/admin?tab=scholars', '/admin?tab=analytics', '/admin?tab=users', '/admin?tab=payments', '/admin?tab=reels', '/admin?tab=articles',
    '/my-articles', '/write', '/q/70e00000-0000-4000-8000-00000000a001', '/scholar/SC', '/consult/SC', '/consultations', '/prayer', '/tasbeeh'];
  const found = [];
  for (const [who, x] of [['member', user], ['scholar', scholar], ['admin', admin]]) {
    await x.ctx.addInitScript(NULL_PARTS);
    for (const raw of PAGES) {
      const p = raw.replace('SC', SC);
      await go(x.page, p); await x.page.waitForSelector('h1, .empty'); await x.page.waitForTimeout(800);
      for (const n of await nullProblems(x.page)) found.push(`${who} ${p}: ${n}`);
    }
  }
  assert.deepEqual(found, []);
});

test('D7c: a queue chip tapped before the queue arrived is kept and applied, without an error', async () => {
  const p = scholar.page;
  await p.route(/\/rest\/v1\/scholar_queue/, async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); });
  try {
    await go(p, '/dashboard?tab=queue'); await p.waitForSelector('.chips .chip');
    await p.locator('.chips .chip').first().click();   // "my speciality" while the queue is still loading
    assert.equal(await p.locator('.chips .chip').first().getAttribute('aria-pressed'), 'true');
    await p.waitForSelector('.card.q, .empty', { timeout: 8000 });
  } finally { await p.unroute(/\/rest\/v1\/scholar_queue/); }
});

test('D8: no page errors', () => { assert.deepEqual(errors, []); });
