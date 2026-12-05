import { startStack, sql } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const stack = await startStack();
sql(readFileSync('/home/user/Alfrzo-ilm/supabase/rollback/018_revert_scholar_profile_reviews.sql', 'utf8'));
sql(`notify pgrst, 'reload schema'`);
console.log('reviews gone:', sql(`select to_regclass('public.scholar_reviews') is null`));
const sid = sql(`select id from scholar_directory limit 1`);
await new Promise(r => setTimeout(r, 1500));
const b = await chromium.launch(); const errs = [];
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
for (const path of ['/', '/ulama', `/scholar/${sid}`]) {
  await p.goto(stack.url + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(400);
  console.log(path, JSON.stringify((await p.locator('main').innerText()).slice(0, 200)));
}
console.log('ulama cards', await p.goto(stack.url + '/ulama', { waitUntil: 'networkidle' }).then(() => p.locator('.ul-card').count()), 'avail chip', await p.locator('.chip.avail').count());
await p.goto(stack.url + '/signup'); await p.fill('#nm', 'Pre'); await p.fill('#em', 'pre18@example.com'); await p.fill('#pw', 'Str0ng-pass!'); await p.check('#ag');
await p.click('form button[type=submit]'); await p.waitForURL(stack.url + '/');
for (const path of ['/consultations', '/dashboard']) { await p.goto(stack.url + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(400); console.log(path, JSON.stringify((await p.locator('main').innerText()).slice(0, 120))); }
console.log('errors', errs); await b.close(); await stack.stop(); process.exit(0);
