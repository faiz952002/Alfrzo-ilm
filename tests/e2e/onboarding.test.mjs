// Browser tests for Phase 10 (migration 023): scholar onboarding and the admin scholars tab.
// Real app pages against the local test stack (disposable database). Covers: the three-step application form and its
// new fields, the review tracker, the admin notification, admin filters / search, a required reason with a confirm
// before rejecting, approval filling the new scholar's profile, suspend from the scholars list, and the
// "complete your profile" checklist on the scholar dashboard.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser; const errors = [];
const PW = 'Passw0rd!x';
const mk = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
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

let A, B, ADM, aId, bId;
before(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  A = await mk('a'); B = await mk('b'); ADM = await mk('admin');
  await signup(ADM, 'Onboard Admin', 'oadmin@example.com');
  sql(`update profiles set role='admin' where id='${uid('oadmin@example.com')}'`);
  await signup(A, 'Maulana Onboard', 'onboard-a@example.com');
  await signup(B, 'Qari Rejected', 'onboard-b@example.com');
  aId = uid('onboard-a@example.com'); bId = uid('onboard-b@example.com');
});
after(async () => { await browser?.close(); await stack?.stop(); });

test('B1: the application form has three steps, a tracker and the new profile fields; they are saved cleaned', async () => {
  await go(A, '/become-scholar');
  await A.waitForSelector('form.ob-form');
  assert.equal(await A.locator('form.ob-form h2.ob-step').count(), 3);
  assert.equal(await A.locator('ol.ob-track li').count(), 3);
  assert.equal(await A.getAttribute('ol.ob-track li:nth-child(1)', 'aria-current'), 'step');
  // the browser refuses a bad experience value and contact details before sending
  await A.fill('#bq', 'Alimiyyah 2012, Ifta 2014'); await A.click('form.ob-form button.chip:has-text("Zakat")');
  await A.fill('#bn', 'Darul Uloom, graduated 2012; Mufti Z can confirm.');
  await A.fill('#bx', '90'); await A.click('form.ob-form button[type=submit]');
  assert.match(await A.locator('form.ob-form .err').innerText(), /between 0 and 80/);
  await A.fill('#bx', '11'); await A.fill('#be', 'Call 9876543210'); await A.click('form.ob-form button[type=submit]');
  assert.notEqual((await A.locator('form.ob-form .err').innerText()).trim(), '');
  assert.equal(sql(`select count(*) from scholar_applications where user_id='${aId}'`), '0');
  // a good application
  await A.fill('#bb', 'I teach fiqh and hadith at a madrasa and answer questions from families every week.');
  await A.click('form.ob-form button.chip:has-text("Urdu")'); await A.click('form.ob-form button.chip:has-text("Hindi")');
  await A.fill('form.ob-form input[aria-label="Other language (optional)"]', ' urdu , Awadhi');
  await A.fill('#be', 'Darul Uloom Deoband, Alimiyat 2012'); await A.fill('#bc', ' Lucknow '); await A.fill('#bs', 'Uttar Pradesh');
  await shot(A, 'onboard-form');
  await A.click('form.ob-form button[type=submit]');
  await A.waitForSelector('.tag.warn');
  assert.equal(await A.getAttribute('ol.ob-track li:nth-child(2)', 'aria-current'), 'step', 'the tracker moves to admin review');
  assert.equal(await A.locator('ol.ob-track li.done').count(), 1);
  assert.equal(sql(`select array_to_string(languages, ',') || '|' || experience_years || '|' || education || '|' || city || '|' || state from scholar_applications where user_id='${aId}'`),
    'Urdu,Hindi,Awadhi|11|Darul Uloom Deoband, Alimiyat 2012|Lucknow|Uttar Pradesh');
  await shot(A, 'onboard-pending');
});

test('B2: the admin is told about the new application and the link opens the scholars tab', async () => {
  await go(ADM, '/notifications');
  const item = ADM.locator('text=A new scholar application is waiting for review.').first();
  await item.waitFor();
  await item.click();
  await ADM.waitForFunction(() => location.pathname === '/admin' && location.search.includes('tab=scholars'));
  await ADM.waitForSelector(`.adm-app[data-id]`);
});

test('B3: admin filters and search; the card shows the new fields', async () => {
  await go(B, '/become-scholar'); await B.waitForSelector('form.ob-form');
  await B.fill('#bq', 'Hifz and tajweed teacher'); await B.click('form.ob-form button.chip:has-text("Zakat")');
  await B.fill('#bn', 'Taught at Madrasa Q since 2019.'); await B.click('form.ob-form button[type=submit]'); await B.waitForSelector('.tag.warn');

  await go(ADM, '/admin?tab=scholars');
  await ADM.waitForSelector('.adm-app');
  assert.equal(await ADM.locator('.adm-app').count(), 2);
  assert.equal(await ADM.getAttribute('.adm-filter .chip[data-filter="pending"]', 'aria-pressed'), 'true');
  const card = ADM.locator('.adm-app', { hasText: 'Maulana Onboard' });
  const txt = await card.innerText();
  for (const s of ['Languages: Urdu, Hindi, Awadhi', 'Experience: 11 years', 'Education: Darul Uloom Deoband, Alimiyat 2012', 'Place: Lucknow, Uttar Pradesh']) assert.ok(txt.includes(s), s);
  await ADM.fill('input[aria-label="Search applications"]', 'qari');
  await ADM.waitForFunction(() => document.querySelectorAll('.adm-app').length === 1);
  assert.match(await ADM.locator('.adm-app').innerText(), /Qari Rejected/);
  await ADM.fill('input[aria-label="Search applications"]', '');
  await ADM.click('.adm-filter .chip[data-filter="approved"]');
  await ADM.waitForSelector('text=No applications match.');
  await ADM.click('.adm-filter .chip[data-filter="pending"]');
  await ADM.waitForFunction(() => document.querySelectorAll('.adm-app').length === 2);
  await ADM.waitForTimeout(400);   // clearing the search draws the list once more after 200 ms: B4 must not choose a reason on the old one
  await shot(ADM, 'onboard-admin');
});

test('B4: rejecting needs a reason and a confirm; the applicant sees the reason', async () => {
  const card = ADM.locator('.adm-app', { hasText: 'Qari Rejected' });
  await card.locator('button:has-text("Reject")').click();
  await ADM.waitForSelector('text=Write a short reason');
  assert.equal(sql(`select status from scholar_applications where user_id='${bId}'`), 'pending');
  await card.locator('select[aria-label="Reason"]').selectOption({ index: 1 });
  assert.match(await card.locator('input[aria-label="Note to applicant"]').inputValue(), /Not enough proof/);
  await card.locator('button:has-text("Reject")').click();
  await ADM.waitForSelector('.sheet');
  await ADM.click('.sheet button:has-text("Cancel")'); await ADM.waitForSelector('.sheet', { state: 'detached' });
  assert.equal(sql(`select status from scholar_applications where user_id='${bId}'`), 'pending', 'cancel changes nothing');
  await card.locator('button:has-text("Reject")').click();
  await ADM.click('.sheet button.danger');
  await ADM.waitForFunction(() => document.querySelectorAll('.adm-app').length === 1);
  assert.equal(sql(`select status || '|' || admin_note from scholar_applications where user_id='${bId}'`), 'rejected|Not enough proof of qualification - please add a certificate or a referee.');
  await go(B, '/become-scholar');
  await B.waitForSelector('.notice.bad');
  assert.match(await B.locator('.notice.bad').innerText(), /Not enough proof/);
  await B.waitForSelector('form.ob-form');
});

test('B5: approval fills the new scholar profile; the public profile shows it', async () => {
  await ADM.locator('.adm-app', { hasText: 'Maulana Onboard' }).locator('button:has-text("Approve & verify")').click();
  await ADM.waitForSelector('text=Scholar verified');
  assert.equal(sql(`select verified || '|' || array_to_string(languages, ',') || '|' || experience_years || '|' || education || '|' || city || '|' || state from scholars where id='${aId}'`),
    'true|Urdu,Hindi,Awadhi|11|Darul Uloom Deoband, Alimiyat 2012|Lucknow|Uttar Pradesh');
  await go(A, `/scholar/${aId}`);
  await A.waitForSelector('text=Lucknow');
  const page = await A.locator('main').innerText();
  assert.ok(page.includes('Awadhi'), 'languages on the public profile');
});

test('B6: the scholar dashboard shows what is left to complete', async () => {
  await go(A, '/'); await A.reload();
  await go(A, '/dashboard');
  await A.waitForSelector('.ob-check');
  const box = await A.locator('.ob-check').innerText();
  assert.match(box, /Complete your profile/);
  assert.equal(await A.locator('.ob-check li.fin').count(), 3, 'bio, languages and city are done');
  assert.equal(await A.locator('.ob-check li.todo').count(), 2, 'photo and service are left');
  assert.match(box, /3 of 5 done/);
  assert.equal(await A.getAttribute('.ob-check [role=progressbar]', 'aria-valuenow'), '3');
  await shot(A, 'onboard-checklist');
});

test('B7: admin scholars list - filters, search, suspend with confirm, unsuspend', async () => {
  await go(ADM, '/admin?tab=scholars');
  await ADM.waitForSelector('.adm-sch');
  const row = ADM.locator('.adm-sch', { hasText: 'Maulana Onboard' });
  assert.match(await row.innerText(), /verified/);
  assert.equal(await row.locator(`a[href="/scholar/${aId}"]`).count(), 1, 'profile link');
  await ADM.fill('input[aria-label="Search scholars"]', 'nobody-here');
  await ADM.waitForSelector('text=No scholars match.');
  await ADM.fill('input[aria-label="Search scholars"]', 'onboard');
  await ADM.waitForFunction(() => document.querySelectorAll('.adm-sch').length === 1);
  await row.locator('button:has-text("Suspend")').click();
  await ADM.waitForSelector('.sheet');
  await ADM.click('.sheet button.danger');
  await ADM.waitForSelector('text=Suspended');
  // the page shows "Suspended" as the RPC returns; the row may be read a moment before the database shows it: wait for it (up to 5 s)
  for (let i = 0; i < 20 && sql(`select suspended from profiles where id='${aId}'`) !== 't'; i++) await ADM.waitForTimeout(250);
  assert.equal(sql(`select suspended from profiles where id='${aId}'`), 't');
  await ADM.click('.adm-filter .chip[data-filter="suspended"]');
  await ADM.waitForSelector('.adm-sch .tag.red');
  await ADM.locator('.adm-sch', { hasText: 'Maulana Onboard' }).locator('button:has-text("Unsuspend")').click();
  await ADM.waitForSelector('text=Unsuspended');
  assert.equal(sql(`select suspended from profiles where id='${aId}'`), 'f');
});

test('B8: no page errors', () => {
  assert.deepEqual(errors, []);
});
