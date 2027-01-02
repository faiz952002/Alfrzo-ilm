// Policy pages Razorpay and buyers need: /terms, /refund, /contact (pages/legal.js), in Hindi and English,
// reachable from the menu, signup and the other policies; search engines may index them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startStack } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser; const errors = [];
before(async () => { stack = await startStack(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

const open = async (lang, path) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${lang} ${path}: ${e.message}`));
  await page.goto(stack.url + path); await page.waitForSelector('h1');
  return { ctx, page };
};

test('L1: terms, refund and contact pages show the real rules and details (English)', async () => {
  const { ctx, page } = await open('en', '/terms');
  assert.equal(await page.locator('h1').innerText(), 'Terms & Conditions');
  const terms = await page.locator('main, #root').first().innerText();
  assert.match(terms, /Premium costs ₹99 for 30 days\. It does not renew automatically/);
  assert.match(terms, /courts of Dhanbad, Jharkhand/);
  assert.match(terms, /Last updated: 8 December 2026/);
  for (const href of ['/refund', '/privacy', '/contact']) assert.equal(await page.locator(`a.btn[href="${href}"]`).count(), 1, href);

  await page.click('a.btn[href="/refund"]'); await page.waitForSelector('h1:has-text("Refund & Cancellation Policy")');
  const refund = await page.locator('#root').innerText();
  assert.match(refund, /within 7 days of paying/);
  assert.match(refund, /up to 2 hours before it starts/);   // the database rule: consultation_cancel_cutoff()
  assert.match(refund, /If the scholar cancels, or does not attend/);
  assert.equal(await page.locator('a[href="mailto:help@example.org"]').count(), 1);

  await page.click('a.btn[href="/contact"]'); await page.waitForSelector('h1:has-text("Contact us")');
  const contact = await page.locator('#root').innerText();
  assert.match(contact, /Name: Alfrzo Ilm/); assert.match(contact, /Address: Dhanbad, Jharkhand, India/);
  assert.equal(await page.locator('a[href="mailto:help@example.org"]').count(), 1);
  await ctx.close();
});

test('L2: the same pages in Hindi; reachable from the menu and from signup', async () => {
  const { ctx, page } = await open('hi', '/refund');
  assert.equal(await page.locator('h1').innerText(), 'रिफ़ंड और रद्द करने की नीति');
  assert.match(await page.locator('#root').innerText(), /2 घंटे पहले तक/);
  await page.goto(stack.url + '/contact'); await page.waitForSelector('h1:has-text("संपर्क करें")');
  assert.match(await page.locator('#root').innerText(), /धनबाद, झारखंड, भारत/);
  await page.click('button.iconbtn.menu'); await page.waitForSelector('nav.drawer');
  for (const [href, label] of [['/terms', 'नियम और शर्तें'], ['/refund', 'रिफ़ंड और रद्द करने की नीति'], ['/contact', 'संपर्क करें']]) {
    assert.equal(await page.locator(`nav.drawer a[href="${href}"]:has-text("${label}")`).count(), 1, href);
  }
  await ctx.close();

  const en = await open('en', '/signup');
  assert.equal(await en.page.locator('label.switch a[href="/terms"]').count(), 1, 'signup links the terms');
  assert.equal(await en.page.locator('label.switch a[href="/privacy"]').count(), 1);
  await en.ctx.close();
});

test('L3: the pages are public: indexed, in the sitemap, with their own titles', async () => {
  for (const [p, title] of [['/terms', 'Terms & Conditions'], ['/refund', 'Refund & Cancellation Policy'], ['/contact', 'Contact us']]) {
    const r = await fetch(stack.url + p); const html = await r.text();
    assert.equal(r.status, 200, p);
    assert.ok(!html.includes('noindex'), p);
    assert.ok(html.includes(title.replace('&', '&amp;') + ' · Alfrzo Ilm</title>'), p);   // the title, HTML-escaped
  }
  const map = await (await fetch(stack.url + '/sitemap.xml')).text();
  for (const p of ['/terms', '/refund', '/contact']) assert.ok(map.includes(p + '</loc>'), p);
});

test('L4: how to delete an account can be read without signing in (the address given to the Play Store)', async () => {
  const { ctx, page } = await open('en', '/delete-account');
  assert.equal(await page.locator('h1').innerText(), 'Deleting your account and data');
  const text = await page.locator('#root').innerText();
  assert.match(text, /Your profile, questions, saved answers, follows, notifications and images are removed\. Payment records are kept/);
  assert.match(text, /press "Delete my account permanently" at the bottom/);
  assert.equal(await page.locator('a[href="mailto:help@example.org"]').count(), 1);
  await page.click('a.btn[href="/login?next=/settings"]'); await page.waitForSelector('input[type=password]');
  await page.goto(stack.url + '/privacy'); await page.click('a.btn[href="/delete-account"]'); await page.waitForSelector('h1:has-text("Deleting your account and data")');
  await ctx.close();
  for (const l of ['hi', 'bn', 'ur']) {
    const o = await open(l, '/delete-account'); await o.page.waitForFunction(() => !document.querySelector('#root').innerText.includes('da.'));
    const s = await o.page.locator('#root').innerText();
    assert.ok(!/\{btn\}|Open settings/.test(s), l + ': ' + s.slice(0, 300)); await o.ctx.close();
  }
  const html = await (await fetch(stack.url + '/delete-account')).text();
  assert.ok(html.includes('Delete your account · Alfrzo Ilm</title>') && !html.includes('noindex'));
});

test('L5: no page errors', () => assert.deepEqual(errors, []));
