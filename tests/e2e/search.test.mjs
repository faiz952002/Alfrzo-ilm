// Browser tests for Phase 8 global search (migration 021): suggestions, tabs with counts, filters and sorting,
// Quran / Hadith references from published answers, city-based scholar discovery, recent searches (this browser only),
// Hindi / Urdu / Arabic / English spellings, the scholar's city in the dashboard, and the old search when 021 is missing.
// Real Chromium -> our server -> real PostgREST -> real PostgreSQL with RLS (disposable test database only; see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser; const errors = [];
const PW = 'Passw0rd!x';
const mk = async (lang = 'en', who = 'x', viewport = { width: 390, height: 844 }) => {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: Number(process.env.DSF || 1) });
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
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const tabCount = (page, k) => page.locator(`.gs-tab[data-tab="${k}"] .gs-tn`).innerText();

let visitor, scholar, U, SC;
const S2 = '80e00000-0000-4000-8000-0000000000b2', S3 = '80e00000-0000-4000-8000-0000000000b3';
const Q = n => `80e00000-0000-4000-8000-00000000a00${n}`;

before(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  visitor = await mk('en', 'visitor'); scholar = await mk('en', 'scholar');
  await signup(scholar.page, 'Mufti Kareem', 'kareem@example.com');
  SC = uid('kareem@example.com');
  sql(`insert into auth.users(id,email,raw_user_meta_data) values ('${S2}','hyd@example.com','{"display_name":"Maulana Hyderabadi"}'),
       ('${S3}','asker@example.com','{"display_name":"Asker One"}')`);
  U = S3;
  sql(`update profiles set role='scholar' where id in ('${SC}','${S2}')`);
  sql(`insert into scholars(id,verified,verified_at,qualifications,specialties) values ('${SC}',true,now(),'Darul Uloom graduate',array['Zakat','Fiqh']),
       ('${S2}',true,now(),'Mufti, Hyderabad',array['Nikah']) on conflict (id) do update set verified=true, qualifications=excluded.qualifications, specialties=excluded.specialties`);
  sql(`update scholars set city='Lucknow', state='Uttar Pradesh', languages=array['Urdu','Hindi'] where id='${SC}'`);
  sql(`update scholars set city='Hyderabad', state='Telangana', languages=array['Urdu','English'] where id='${S2}'`);
  const cat = sql(`select id from categories where not is_group and active order by sort_order, id limit 1`);
  sql(`insert into questions(id,user_id,category_id,title,body,language) values
       ('${Q(1)}','${U}',${cat},'How is zakat on gold counted?','I have some gold jewellery at home.','en'),
       ('${Q(2)}','${U}',${cat},'ज़कात कब फ़र्ज़ होती है?','मेरे पास कुछ सोना है।','hi'),
       ('${Q(3)}','${U}',${cat},'زکوٰۃ کس پر فرض ہے؟','میرے پاس کچھ سونا ہے۔','ur'),
       ('${Q(4)}','${U}',${cat},'Private zakat question about inheritance','Not for anyone else.','en'),
       ('${Q(5)}','${U}',${cat},'Pending zakat question','Waiting for review.','en')`);
  sql(`update questions set status='open' where id in ('${Q(1)}','${Q(2)}','${Q(3)}','${Q(4)}')`);
  sql(`update questions set visibility='private' where id='${Q(4)}'`);
  sql(`insert into answers(question_id,scholar_id,body,quran_refs,hadith_refs,status) values
       ('${Q(1)}','${SC}','Zakat is due on gold once the nisab is reached and a lunar year has passed.','Surah At-Tawbah 9:60','Sahih Muslim 979','published'),
       ('${Q(4)}','${SC}','Inheritance shares are fixed. Surah An-Nisa explains them.','Surah An-Nisa 4:11','','published')`);
  sql(`insert into articles(author_id,category_id,title,summary,body,lang,status) values
       ('${SC}',${cat},'Zakat guide for families','Short guide','Zakat basics: the nisab, the lunar year and who may receive it, explained simply.','en','published'),
       ('${SC}',${cat},'Draft zakat notes','draft','zakat draft body text here, not finished yet and not for anyone to read.','en','draft')`);
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('S1: "All" shows each kind with counts; only public content; words are highlighted; fits a phone', async () => {
  const p = visitor.page;
  await go(p, '/search?q=zakat'); await p.waitForSelector('main a.card.q');
  assert.equal(await tabCount(p, 'qa'), '1', 'only the public English zakat question (private and pending are never found)');
  assert.equal(await tabCount(p, 'refs'), '0', 'references are matched on their own text'); assert.equal(await tabCount(p, 'articles'), '1'); assert.equal(await tabCount(p, 'scholars'), '1');
  const main = await p.locator('main').innerText();
  assert.match(main, /How is zakat on gold counted/); assert.match(main, /Zakat guide for families/); assert.match(main, /Mufti Kareem/);
  assert.ok(!/Private zakat|Pending zakat|Draft zakat|inheritance/i.test(main), 'no private, pending or draft content');
  assert.ok(await p.locator('main mark.gs-hit').count() >= 3, 'the searched word is highlighted');
  assert.ok(await noHScroll(p), 'no sideways scrolling on a phone');
  await shot(p, 's1-all-mobile');
  // the same words in the Quran's verses
  assert.equal(await p.locator('main a.gs-quran').getAttribute('href'), '/quran?q=zakat');
  assert.match(await p.locator('main a.gs-quran').innerText(), /zakat/i);
  await go(p, '/search?q=' + encodeURIComponent('zzqqxx')); await p.waitForSelector('main .empty');
  assert.equal(await p.locator('main a.gs-quran').getAttribute('href'), '/quran?q=zzqqxx', 'also when nothing else is found');
  assert.equal(await p.locator('main a.gs-hadith').count(), 0, 'the hadith books only for Arabic words (their text is Arabic)');
  await go(p, '/search?q=' + encodeURIComponent('الصبر')); await p.waitForSelector('main a.gs-hadith');
  assert.equal(await p.locator('main a.gs-hadith').getAttribute('href'), '/hadith?q=' + encodeURIComponent('الصبر'));
});

test('S2: suggestions while typing (Explore + search page), keyboard navigation, Enter opens the result', async () => {
  const p = visitor.page;
  await go(p, '/explore'); await p.waitForSelector('form.searchbar input[role="combobox"]');   // suggestions attached
  const inp = p.locator('form.searchbar input');
  await inp.fill('zak'); await p.waitForSelector('form.searchbar .gs-sugg:not([hidden]) .gs-opt[data-kind="question"]');
  assert.equal(await inp.getAttribute('aria-expanded'), 'true');
  const kinds = await p.locator('form.searchbar .gs-opt').evaluateAll(els => els.map(e => e.dataset.kind || 'go'));
  assert.ok(kinds.includes('scholar') && kinds.includes('question') && kinds.includes('article'), kinds.join(','));
  await shot(p, 's2-suggest-explore');
  // ArrowDown twice: "Search for" -> first scholar; Enter opens the scholar's page
  await inp.press('ArrowDown'); await inp.press('ArrowDown');
  assert.ok(await inp.getAttribute('aria-activedescendant'));
  await inp.press('Enter'); await p.waitForFunction(() => location.pathname.startsWith('/scholar/'));
  // on /search the first option runs the full search; Escape closes the list
  await go(p, '/search'); await p.waitForSelector('main .searchbar input[role="combobox"]');   // attached after the version check
  const s = p.locator('main .searchbar input');
  await s.fill('gold'); await p.waitForSelector('main .gs-sugg:not([hidden]) .gs-opt');
  await s.press('Escape'); assert.equal(await s.getAttribute('aria-expanded'), 'false');
  await s.press('Enter'); await p.waitForFunction(() => location.search.includes('q=gold')); await p.waitForSelector('main a.card.q');
});

test('S3: tabs, sorting, filters and the Quran / Hadith kind keep their state in the URL', async () => {
  const p = visitor.page;
  await go(p, '/search?q=zakat'); await p.waitForSelector('.gs-tab[data-tab="qa"] .gs-tn');
  await p.click('.gs-tab[data-tab="qa"]'); await p.waitForFunction(() => location.search.includes('tab=qa'));
  await p.waitForSelector('.gs-bar select'); await p.selectOption('.gs-bar select', 'newest');
  await p.waitForFunction(() => location.search.includes('sort=newest')); await p.waitForSelector('main a.card.q');
  await p.click('.gs-fbtn'); await p.waitForSelector('.gs-sheet');
  await p.locator('.gs-sheet label.gs-f', { hasText: 'Status' }).locator('select').selectOption('open');
  await shot(p, 's3-filters-sheet');
  await p.click('.gs-sheet button:has-text("Apply")'); await p.waitForFunction(() => location.search.includes('status=open'));
  await p.waitForSelector('main .empty'); assert.equal(await p.locator('main a.card.q').count(), 0, 'the zakat question is answered, not open');
  await p.click('main .empty button'); await p.waitForSelector('main a.card.q');
  // Quran / Hadith: a reference given in a published answer is found by its own words
  await go(p, '/search?q=muslim'); await p.waitForSelector('main .gs-ref');
  assert.match(await p.locator('main').innerText(), /Sahih Muslim 979[\s\S]*Mufti Kareem/);
  await p.click('.gs-tab[data-tab="refs"]'); await p.waitForSelector('main .gs-ref');
  await p.click('.gs-kind button:has-text("Hadith")'); await p.waitForFunction(() => location.search.includes('kind=hadith')); await p.waitForSelector('main .gs-ref');
  const ref = await p.locator('main .gs-ref').innerText();
  assert.match(ref, /Sahih Muslim 979/); assert.ok(!/At-Tawbah/.test(ref), 'only the hadith reference is shown');
  // reload keeps the state
  await p.reload(); await p.waitForSelector('main .gs-ref');
  assert.equal(await p.locator('.gs-tab[aria-selected="true"]').getAttribute('data-tab'), 'refs');
  await go(p, '/search?q=tawbah&tab=refs&kind=quran'); await p.waitForSelector('main .gs-ref'); assert.match(await p.locator('main .gs-ref').innerText(), /At-Tawbah 9:60/);
  // the reference in the answer to the private question is never found
  await go(p, '/search?q=An-Nisa&tab=refs'); await p.waitForSelector('main .empty');
});

test('S4: city discovery: city chips, scholars tab by city, /ulama city filter, city on the scholar page', async () => {
  const p = visitor.page;
  await go(p, '/search'); await p.waitForSelector('.gs-cities .chip');
  assert.match(await p.locator('.gs-cities').innerText(), /Lucknow/);
  await shot(p, 's4-start');
  await p.click('.gs-cities .chip:has-text("Hyderabad")'); await p.waitForFunction(() => location.search.includes('city=Hyderabad'));
  await p.waitForSelector('main .gs-sch');
  assert.equal(await p.locator('main .gs-sch').count(), 1); assert.match(await p.locator('main .gs-sch').innerText(), /Maulana Hyderabadi[\s\S]*Hyderabad, Telangana/);
  // the near spelling still finds the city
  await go(p, '/search?tab=scholars&city=lucknow'); await p.waitForSelector('main .gs-sch'); assert.match(await p.locator('main .gs-sch').innerText(), /Mufti Kareem/);
  await go(p, '/ulama'); await p.waitForSelector('.ul-card'); assert.equal(await p.locator('.ul-card').count(), 2);
  await p.selectOption('select.ul-city', 'Lucknow'); assert.equal(await p.locator('.ul-card').count(), 1);
  assert.match(await p.locator('.ul-card').innerText(), /Lucknow, Uttar Pradesh/);
  await go(p, '/scholar/' + SC); await p.waitForSelector('.sp-city'); assert.match(await p.locator('.sp-city').innerText(), /Lucknow, Uttar Pradesh/);
  // a slow city list and quick tab changes: the cities are shown once, by the newest start page only
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx2.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  const p2 = await ctx2.newPage(); let calls = 0;
  await p2.route('**/rest/v1/rpc/scholar_cities', async r => { if (calls++) await new Promise(f => setTimeout(f, 1200)); await r.continue(); });
  await go(p2, '/search'); await p2.waitForSelector('.gs-tab[data-tab="scholars"]');
  await p2.click('.gs-tab[data-tab="scholars"]'); await p2.click('.gs-tab[data-tab="all"]');
  await p2.waitForSelector('.gs-cities .chip'); await p2.waitForTimeout(2600);
  assert.equal(await p2.locator('.gs-cities').count(), 1, 'one city list');
  await ctx2.close();
});

test('S5: recent searches stay in this browser: listed, one removed, all cleared', async () => {
  const p = visitor.page;
  for (const q of ['nikah', 'gold']) { await go(p, '/search'); await p.fill('main .searchbar input', q); await p.press('main .searchbar input', 'Enter'); await p.waitForFunction(x => location.search.includes(x), q); }
  await go(p, '/search'); await p.waitForSelector('.gs-rec');
  const items = await p.locator('.gs-rec-go').allInnerTexts();
  assert.equal(items[0].trim(), 'gold'); assert.ok(items.map(x => x.trim()).includes('nikah'));
  await p.click('.gs-rec-x[aria-label*="nikah"]'); assert.ok(!(await p.locator('.gs-rec-go').allInnerTexts()).map(x => x.trim()).includes('nikah'));
  await p.click('.gs-rh button'); assert.equal(await p.locator('.gs-rec').count(), 0);
  assert.equal(await p.evaluate(() => localStorage.getItem('askdeen.recent')), '[]');
});

test('S6: Hindi / Urdu / Arabic / English spellings find the same questions (Hindi UI)', async () => {
  const hi = await mk('hi', 'hindi');
  const p = hi.page;
  for (const [q, want] of [['ज़कात', 'ज़कात कब'], ['जकात', 'ज़कात कब'], ['زکوٰۃ', 'زکوٰۃ کس'], ['زكوة', 'زکوٰۃ کس'], ['ZAKAT', 'How is zakat']]) {
    await go(p, '/search?q=' + encodeURIComponent(q) + '&tab=qa'); await p.waitForSelector('main a.card.q, main .empty');
    assert.match(await p.locator('main').innerText(), new RegExp(want), `search "${q}"`);
  }
  assert.match(await p.locator('.gs-tab[data-tab="all"]').innerText(), /सब/);
  await go(p, '/search?q=' + encodeURIComponent('ज़कात')); await p.waitForSelector('main a.card.q');
  assert.ok(await noHScroll(p)); await shot(p, 's6-hindi');
  await hi.ctx.close();
});

test('S7: the scholar gives a city in the dashboard (city level only; digits / links refused)', async () => {
  const p = scholar.page;
  await go(p, '/dashboard?tab=profile'); await p.waitForSelector('.dash-place input');
  const [city, state] = [p.locator('.dash-place input').nth(0), p.locator('.dash-place input').nth(1)];
  assert.equal(await city.inputValue(), 'Lucknow');
  await city.fill('12 Main Road'); await p.click('form.card button[type=submit]');
  await p.waitForFunction(() => /2-60|2–60/.test(document.querySelector('form.card .err')?.textContent || ''));
  assert.equal(sql(`select city from scholars where id='${SC}'`), 'Lucknow');
  await city.fill('Kanpur'); await state.fill('Uttar Pradesh'); await p.click('form.card button[type=submit]');
  await p.waitForFunction(() => document.querySelector('.toast')); await p.waitForTimeout(300);
  assert.equal(sql(`select city || '|' || state from scholars where id='${SC}'`), 'Kanpur|Uttar Pradesh');
  await shot(p, 's7-dashboard-city');
  await city.fill(''); await state.fill(''); await p.click('form.card button[type=submit]'); await p.waitForTimeout(600);
  assert.equal(sql(`select coalesce(city,'-') from scholars where id='${SC}'`), '-', 'the city can be removed again');
});

test('S8: desktop layout and the old question search when migration 021 is missing', async () => {
  const d = await mk('en', 'desktop', { width: 1280, height: 860 });
  await go(d.page, '/search?q=zakat'); await d.page.waitForSelector('main a.card.q'); await shot(d.page, 's8-desktop');
  await d.ctx.close();
  const old = await mk('en', 'no021');
  await old.page.route('**/rest/v1/rpc/scholar_cities', r => r.fulfill({ status: 404, contentType: 'application/json',
    body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function public.scholar_cities without parameters in the schema cache' }) }));
  await go(old.page, '/search?q=zakat'); await old.page.waitForSelector('main a.card.q');
  assert.equal(await old.page.locator('.gs-tabs').count(), 0, 'no search tabs before 021');
  assert.match(await old.page.locator('main').innerText(), /How is zakat on gold counted/);
  await old.ctx.close();
});

test('S9: no page errors', () => {
  const real = errors.filter(e => !/PGRST202|404|scholar_cities/.test(e));
  assert.deepEqual(real, []);
});
