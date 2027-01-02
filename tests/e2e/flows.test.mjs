// Browser end-to-end tests: real Chromium -> our server -> real PostgREST -> real PostgreSQL with RLS.
// (Auth and Storage are small test look-alikes, see harness.mjs. Storage access still goes through the real RLS policies.)
// Run: PGHOST=/tmp/pgsock PGPORT=54329 node --test tests/e2e/flows.test.mjs   (needs tests/reset-db.sh done first)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startStack, sql, totp } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS || '';
let stack, browser, VIDEO; const errors = [];
const PW = 'Passw0rd!x';
const mk = async (lang = 'en', who = 'x') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF || 1) });
  if (lang) await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${who}] pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${who}] console: ${m.text()}`); });
  return { ctx, page };
};
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const go = (page, p) => page.goto(stack.url + p);
const until = async (fn, ok, ms = 9000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (ok(v)) return v; await new Promise(r => setTimeout(r, 100)); } return v; };
const atHome = page => page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
const signup = async (page, name, email) => {
  await go(page, '/signup');
  await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await atHome(page);
};
const catId = slug => sql(`select id from categories where slug='${slug}'`);
const uid = email => sql(`select id from auth.users where email='${email}'`);
const api = async (page, pathAndQuery, init = {}) => {
  const tok = await page.evaluate(() => JSON.parse(localStorage.getItem('askdeen.session.v1')).access_token), cfg = await page.evaluate(() => window.ASKDEEN);
  return fetch(cfg.SUPABASE_URL + pathAndQuery, { ...init, headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', ...(init.headers || {}) } });
};
const toastText = async page => { await page.waitForSelector('.toast'); return page.locator('.toast').last().innerText(); };

let user, admin, scholar, visitor, qid, qpriv, SCH, convId;

before(async () => {
  // a real one-second WebM (VP8) for the reel upload; Chromium can decode it
  VIDEO = path.join(os.tmpdir(), `reel-${process.pid}.webm`);
  // ALFRZO_FFMPEG lets a test pretend ffmpeg is missing (V1); normally the system ffmpeg is used
  const ff = spawnSync(process.env.ALFRZO_FFMPEG || 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=10', '-t', '1', '-c:v', 'libvpx', '-b:v', '150k', VIDEO]);
  if (ff.status !== 0) VIDEO = null;
  stack = await startStack();
  browser = await chromium.launch();
  user = await mk('en', 'user'); admin = await mk('en', 'admin'); scholar = await mk('en', 'scholar'); visitor = await mk('en', 'visitor');
});
after(async () => { await browser?.close(); await stack?.stop(); if (VIDEO) fs.rmSync(VIDEO, { force: true }); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

// ============================== shell, home, explore ==============================
test('home (design v6): the owner\'s picture - banner, Popular Topics, Learning Categories, reminder - then (first visit only) language, daily tools, articles, verse; every card opens its page', async () => {
  const { ctx, page } = await mk('en', 'home6');
  await go(page, '/'); await page.waitForSelector('.h8-tool');
  assert.equal(await page.locator('main h1').innerText().then(x => x.replace(/\s+/g, ' ')), 'Learn Islam Find Answers');
  assert.match(await page.locator('.h9').innerText(), /Quran • Hadith • Masail • Life Guidance[\s\S]*Ask a Question[\s\S]*Popular Topics[\s\S]*See All[\s\S]*Family Guidance[\s\S]*Health Guidance[\s\S]*Financial[\s\S]*Learning Categories[\s\S]*See All[\s\S]*Duas and adhkar[\s\S]*Questions & answers[\s\S]*Farz, Wajib, Sunnat[\s\S]*Asma-ul-Husna[\s\S]*Categories[\s\S]*Ask a scholar[\s\S]*The Holy Quran[\s\S]*Hadith[\s\S]*Daily Islamic Reminder/);
  const hrefs = s => page.locator(s).evaluateAll(a => a.map(x => x.getAttribute('href')));
  assert.deepEqual(await hrefs('.h9-ask, .h9-h a, .h9-rem'), ['/ask', '/categories', '/learn', '/learn']);
  assert.deepEqual(await hrefs('.h9-r4 a'), ['/dua', '/qa', '/rulings', '/asma-ul-husna', '/categories', '/ulama', '/quran', '/hadith']);
  for (const x of await hrefs('.h9-r3 a')) assert.match(x, /^\/(c\/|qa\?|search\?)/);
  assert.deepEqual(await hrefs('.h8-tool'), ['/prayer', '/calendar', '/tasbeeh', '/qibla', '/zakat', '/wallpapers']);
  // the owner's picture of the daily tools: its six photos, "See All", cards of one height, no word cut
  assert.deepEqual(await page.locator('.h8-tool img').evaluateAll(l => l.map(i => i.getAttribute('src'))), ['prayer', 'hijri', 'tasbeeh', 'qibla', 'zakat', 'wallpapers'].map(k => `/img/home10/${k}.webp`));
  assert.deepEqual(await hrefs('.h8-hd a'), ['/daily', '/learn#library']);   // the daily tools, the newest articles of the Learn page
  assert.deepEqual(await page.locator('.h8-tool').evaluateAll(l => [new Set(l.map(e => Math.round(e.getBoundingClientRect().height))).size, l.filter(e => { const n = e.querySelector('.h8-tn'); return n.scrollWidth > n.clientWidth + 1; }).length]), [1, 0]);
  await page.waitForSelector('a.h8-verse .h8-ar');
  assert.match(await page.locator('a.h8-verse').getAttribute('href'), /^\/quran\/\d+#v-\d+$/, 'the verse of the day opens its verse');
  assert.ok(await page.waitForFunction(() => { document.querySelectorAll('main img').forEach(i => { i.loading = 'eager'; }); const a = [...document.querySelectorAll('main img, .topbar img, .bottomnav img')]; return a.length >= 26 && a.every(i => i.complete && i.naturalWidth > 0); }, null, { timeout: 8000 }).then(() => true, () => false), 'every picture loads');
  // the picture's proportions: 941 wide, the banner 353 high, three and four cards in a row, every title whole inside its label
  // (measured with the page's own letters: they must have arrived, a machine without them installed shows another font until then)
  assert.deepEqual(await page.evaluate(async () => { await document.fonts.ready; return ['Carlito', 'Caladea'].map(n => [...document.fonts].some(f => f.family.replace(/"/g, '') === n && f.weight === '700' && f.status === 'loaded')); }), [true, true], 'the letters of the picture are loaded');
  const g = await page.evaluate(() => { const u = document.documentElement.clientWidth / 941, box = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height].map(v => Math.round(v / u)); };
    return { hero: box('.h9-hero'), family: box('.h9-family'), dua: box('.h9-dua'), hadith: box('.h9-hadith'), rem: box('.h9-rem'), cut: [...document.querySelectorAll('.h9-c')].filter(c => { const l = c.querySelector('.h9-lb').getBoundingClientRect(), b = c.querySelector('b'), r = b.getBoundingClientRect(); return b.scrollWidth > b.clientWidth + 1 || r.height > l.height + 1; }).map(c => c.className) }; });
  const near = (a, b, what) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 4), `${what}: ${a} instead of ${b}`);
  near(g.hero, [20, 130, 902, 353], 'banner'); near(g.family, [21, 560, 293, 236], 'Family Guidance'); near(g.dua, [21, 886, 218, 224], 'Duas'); near(g.hadith, [712, 1126, 208, 221], 'Hadith'); near(g.rem, [21, 1373, 901, 103], 'reminder');
  assert.deepEqual(g.cut, []);
  await shot(page, '00-home-v6');
  assert.equal(await page.locator('.h9-lang').count(), 0, 'a language was chosen before');
  // the first visit asks for the language, once: after the choice the question is gone and the header has the language button
  const nu = await mk(null, 'first visit'), p1 = nu.page; await go(p1, '/'); await p1.waitForSelector('.h9-lang');
  const asks = () => p1.evaluate(() => [document.querySelectorAll('.h9-lang [data-lang]').length, document.querySelector('.topbar .lang-btn').offsetWidth > 0]);
  assert.deepEqual(await asks(), [12, false]);
  await p1.click('.h9-lang [data-lang=ur]'); await p1.waitForFunction(() => document.documentElement.lang === 'ur' && document.querySelector('.h9-h h2')?.textContent === 'مقبول موضوعات');
  assert.deepEqual(await asks(), [0, true]);
  await p1.click('.topbar .lang-btn'); await p1.click('.lang-sheet [data-lang=ml]'); await p1.waitForFunction(() => document.documentElement.lang === 'ml' && document.querySelector('.h9-h h2')?.textContent === 'ജനപ്രിയ വിഷയങ്ങൾ');
  // a language with long words: everything stays inside its card, and the header does not run into the buttons
  const inside = async () => { await p1.waitForTimeout(400); return p1.evaluate(() => { const words = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
    return [...document.querySelectorAll('.h9-lb b')].filter(b => words(b).right > b.nextElementSibling.getBoundingClientRect().left + 1).map(b => b.textContent)
      .concat(words(document.querySelector('.topbar .brand small')).right > document.querySelector('.topbar .lang-btn').getBoundingClientRect().left ? ['header'] : [], document.documentElement.scrollWidth > innerWidth ? ['page'] : []); }); };
  assert.deepEqual(await inside(), []);
  await shot(p1, '00-home-ml');
  // Odia: its own words and its own names of days and months (Chrome has none); a verse with the Hindi translation, for there is no Odia one
  await p1.click('.topbar .lang-btn'); await p1.click('.lang-sheet [data-lang=or]'); await p1.waitForFunction(() => document.documentElement.lang === 'or' && document.querySelector('.h9-h h2')?.textContent === 'ଲୋକପ୍ରିୟ ବିଷୟ');
  assert.deepEqual(await inside(), []); await shot(p1, '00-home-or');
  await go(p1, '/calendar'); await p1.waitForSelector('.dy-cal .wd'); assert.ok((await p1.locator('.dy-cal .wd').allInnerTexts()).every(x => /^[\u0b00-\u0b7f]+$/.test(x)));
  await go(p1, '/quran/112'); await p1.waitForSelector('.qr-tr'); assert.match(await p1.locator('.qr-tr').first().innerText(), /[\u0900-\u097f]{3}/); await go(p1, '/'); await p1.waitForSelector('.h9-h h2');
  await p1.click('.topbar .lang-btn'); await p1.click('.lang-sheet [data-lang=en]'); await p1.waitForFunction(() => document.documentElement.lang === 'en' && document.querySelector('.h9-h h2')?.textContent === 'Popular Topics');
  await p1.reload(); await p1.waitForSelector('.h8-tool'); assert.deepEqual(await asks(), [0, true], 'not asked again');
  // English is a choice too, although the page already is in English
  await p1.evaluate(() => localStorage.removeItem('askdeen.lang')); await p1.reload(); await p1.waitForSelector('.h9-lang'); assert.deepEqual(await asks(), [12, false]);
  await p1.click('.h9-lang [data-lang=en]'); await p1.waitForFunction(() => !document.querySelector('.h9-lang')); assert.deepEqual(await asks(), [0, true]); assert.equal(await p1.evaluate(() => localStorage.getItem('askdeen.lang')), 'en');
  await nu.ctx.close();
  // logo and bottom bar of the picture on Home only
  const pics = () => page.evaluate(() => [document.querySelector('.brand-logo'), ...document.querySelectorAll('.bottomnav img')].map(i => i.getAttribute('src').split('/')[2]));
  assert.deepEqual(new Set(await pics()), new Set(['home9']));
  await page.click('.h8-tool[href="/qibla"]'); await page.waitForURL('**/qibla'); assert.deepEqual(new Set(await pics()), new Set(['look']));
  await ctx.close();
});

// the header and the bottom bar have other pictures on Home than on the other pages. On a slow connection the wrong ones must
// not be seen, not even for a moment: every frame is looked at while the right ones are still on their way
test('slow connection: Home never shows the pictures of the other pages in its header and bottom bar, nor the other way round', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  // an <img> has its new address at once but goes on showing the old picture: only the width of the picture tells which one is seen
  const WIDTHS = { home: [375, 330, 198], others: [248, 216, 120] };   // logo, Premium, the five signs
  await ctx.addInitScript(WIDTHS => {
    window.wrong = []; window.looked = 0;
    const look = () => { const other = document.body?.classList.contains('is-home') ? WIDTHS.others : WIDTHS.home; window.looked++; document.querySelectorAll('img[data-home]').forEach(i => { if (other.includes(i.naturalWidth)) window.wrong.push(`${location.pathname} ${i.dataset.home} ${i.naturalWidth}`); }); requestAnimationFrame(look); };
    requestAnimationFrame(look);
  }, WIDTHS);
  const page = await ctx.newPage(); const asked = []; page.on('request', r => { const p = new URL(r.url()).pathname; if (/^\/img\/(look|home9)\/(nav-|logo|premium)/.test(p)) asked.push(p); });
  // the right pictures come late, the wrong ones at once, and the page waits for its first data (as on the live site)
  let ready = new Promise(x => setTimeout(x, 2500)); await page.route(/\/img\/home9\/(nav-|logo|premium)/, async r => { await ready; await r.continue().catch(() => {}); });
  await page.route(/\/rest\/v1\/categories/, async r => { await new Promise(x => setTimeout(x, 500)); await r.continue(); });
  const seen = async look => { await page.waitForFunction(() => { const l = [...document.querySelectorAll('img[data-home]')]; return window.looked > 5 && l.length === 7 && l.every(i => i.complete && i.naturalWidth); }, null, { timeout: 9000 }); assert.deepEqual(await page.$$eval('img[data-home]', l => [...new Set(l.map(i => i.naturalWidth))]), WIDTHS[look], look); return page.evaluate(() => { const w = [...new Set(window.wrong)]; window.wrong.length = 0; return w; }); };
  await page.goto(stack.url + '/'); await page.waitForSelector('.bottomnav img');
  assert.deepEqual(await seen('home'), []);
  assert.deepEqual(new Set(asked.slice(0, 7)), new Set(['logo', 'premium', 'nav-home', 'nav-quran', 'nav-reels', 'nav-learn', 'nav-profile'].map(f => `/img/home9/${f}.webp`)), 'on Home its own pictures are asked for first');
  await page.click('.bottomnav a[href="/learn"]'); await page.waitForFunction(() => !document.body.classList.contains('is-home')); assert.deepEqual(await seen('others'), []);
  // once both looks are there, the change is at once: no picture is missing in the first moment on Home
  await until(() => page.evaluate(() => performance.getEntriesByType('resource').filter(e => /\/img\/(look|home9)\/(nav-|logo|premium)/.test(e.name)).length), n => n >= 14);
  const gone = await page.evaluate(async () => { document.querySelector('.bottomnav a[href="/"]').click(); while (!document.body.classList.contains('is-home')) await new Promise(r => setTimeout(r, 5)); await new Promise(r => requestAnimationFrame(r)); return [...document.querySelectorAll('img[data-home]')].filter(i => !i.complete || !i.naturalWidth).length; });
  assert.equal(gone, 0); assert.deepEqual(await seen('home'), []);
  // straight from another page to Home, while the pictures of Home are still on their way: nothing is painted in their place. (Here
  // the browser would paint the old ones although the <img> says otherwise, so the screen itself is compared with one without pictures)
  let send; ready = new Promise(x => { send = x; });
  await page.goto(stack.url + '/learn'); assert.deepEqual(await seen('others'), []); await page.evaluate(() => document.querySelector('.bottomnav a[href="/"]').click()); await page.waitForSelector('.h8-tool');
  const icons = async () => { const l = await page.locator('.bottomnav img').evaluateAll(l => l.map(i => { const r = i.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })); const x = l[0][0], y = l[0][1]; return (await page.screenshot({ animations: 'disabled', clip: { x, y, width: l.at(-1)[2] - x, height: l[0][3] - y } })).toString('base64'); };
  const waiting = await icons(), hide = await page.addStyleTag({ content: '.bottomnav img{visibility:hidden}' }), none = await icons(); assert.ok(waiting === none, 'the old signs are still painted'); await hide.evaluate(e => e.remove());
  send(); assert.deepEqual(await seen('home'), []); assert.ok(await icons() !== none, 'then the right ones');
  await ctx.close();
});

// a visitor who has never chosen a language (no saved choice) sees English first
test('a first visit with no saved language opens in English', async () => {
  const { ctx, page } = await mk(null, 'firstvisit');
  await go(page, '/'); await page.waitForSelector('.h8-tool');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'ltr');
  assert.match(await page.locator('.h9-r4').innerText(), /Quran/);
  await ctx.close();
});

test('home opens in Hindi for a visitor who chose Hindi: brand, Quran and Hadith, daily tools, Premium, five-item bottom bar with Reels', async () => {
  const { ctx, page } = await mk('hi', 'hindi');
  await go(page, '/'); await page.waitForSelector('.h8-tool');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'hi');
  assert.match(await page.locator('.h9').innerText(), /इस्लाम सीखें[\s\S]*लोकप्रिय विषय[\s\S]*परिवार की रहनुमाई[\s\S]*क़ुरआन मजीद[\s\S]*हदीस/);
  assert.match(await page.locator('.h8-tools').innerText(), /तस्बीह[\s\S]*क़िब्ला[\s\S]*ज़कात कैलकुलेटर[\s\S]*इस्लामी वॉलपेपर/);
  assert.deepEqual((await page.locator('h2.h8-h').allInnerTexts()).map(x => x.trim()), ['रोज़ के काम', 'नए लेख']);
  assert.match(await page.locator('a.h9-rem').innerText(), /रोज़ की इस्लामी नसीहत/);
  await page.click('.h9-hadith'); await page.waitForURL('**/hadith'); await page.waitForSelector('.hd-coll');
  await page.goBack(); await page.waitForSelector('.h8-tool');
  await page.waitForFunction(() => document.querySelectorAll('.h8-tools').length === 1);   // a cached copy is replaced by the fresh page
  assert.equal(await page.locator('header.topbar a.premium-btn[href="/premium"]').count(), 1, 'Premium button in the header');
  assert.deepEqual(await page.locator('nav.bottomnav a').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['/', '/quran', '/reels', '/learn', '/profile']);
  assert.equal(await page.locator('nav.bottomnav a[href="/reels"] i.new').count(), 0, 'no "New" label in the navy bottom bar');
  assert.match(await page.locator('nav.bottomnav').innerText(), /होम/);
  await shot(page, '01-home-empty-hi'); await ctx.close();
});

test('explore shows the category groups as tiles; the side menu opens and closes', async () => {
  const { page } = visitor;
  await go(page, '/explore'); await page.waitForSelector('nav.cat-grid.groups .cat-tile');
  assert.equal(await page.locator('nav.cat-grid.groups a.cat-tile').count(), Number(sql('select count(*) from categories where active and is_group')));
  assert.equal(await page.locator('nav.cat-grid.groups a[href="/c/health-wellness"]').count(), 1);
  await shot(page, '14-explore');
  await page.click('header.topbar button[aria-label="Menu"]'); await page.waitForSelector('nav.drawer');
  const menu = await page.locator('nav.drawer').innerText();
  for (const label of ['Home', 'Browse answers', 'Reels', 'Book consultation', 'Membership plans', 'Log in']) assert.ok(menu.includes(label), 'menu item: ' + label);
  await shot(page, '12-menu');
  await page.keyboard.press('Escape'); await page.waitForSelector('nav.drawer', { state: 'detached' });
});

test('All Categories: 8 coloured panels like the mockup; every group and every topic opens its own page', async () => {
  const { page } = visitor;
  await go(page, '/categories'); await page.waitForSelector('.cat-panels .cat-panel');
  assert.equal(await page.locator('.cat-panels section.cat-panel').count(), 8, 'one panel per group, no "other" panel');
  assert.equal(await page.locator('.cat-panels .cat-panel .cat-grid a.cat-tile').count(), 80, '10 topics per panel');
  // pictures load lazily (only when scrolled to): check each file is really there
  const srcs = await page.locator('.cat-panel .cat-tile img').evaluateAll(a => a.map(i => i.src));
  assert.equal(srcs.length, 80);
  for (const s of srcs) assert.equal((await fetch(s)).status, 200, s);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no sideways scroll');
  await shot(page, '15-categories');
  // every group dashboard and every topic page (all 85 topics, also the 5 not shown on the panels) opens with its own name
  const rows = sql(`select c.slug||'|'||coalesce(g.slug,'')||'|'||c.name_en from categories c left join categories g on g.id = c.parent_id where c.active order by c.sort_order`).split('\n');
  assert.equal(rows.length, 93, '8 groups + 85 topics');
  for (const r of rows) {
    const [slug, gslug, name] = r.split('|');
    await go(page, gslug ? `/c/${gslug}/${slug}` : `/c/${slug}`);
    await page.waitForSelector('.cat-head h1');
    assert.equal(await page.locator('.cat-head h1').innerText(), name, `page of ${slug}`);
  }
  // a topic under the wrong group, or an unknown one: "not found" (no blank page)
  await go(page, '/c/health-wellness/quran'); await page.waitForSelector('.empty');
  assert.match(await page.locator('.empty').innerText(), /not found/);
});

test('category save + recently viewed: kept on this phone only, shown on All Categories, clear works', async () => {
  const { ctx, page } = await mk('en', 'catprefs');
  await go(page, '/categories'); await page.waitForSelector('.cat-panels .cat-panel');
  assert.equal(await page.locator('.cat-mine').count(), 0, 'nothing saved or viewed yet: no extra rows');
  await go(page, '/c/islamic-spirituality/quran'); await page.waitForSelector('.cat-head h1');
  const save = page.locator('.cat-head button.save');
  assert.equal(await save.getAttribute('aria-pressed'), 'false');
  await save.click(); assert.equal(await save.getAttribute('aria-pressed'), 'true', 'saved');
  await go(page, '/c/health-wellness'); await page.waitForSelector('.cat-head h1');
  await go(page, '/c/health-wellness/sleep'); await page.waitForSelector('.cat-head h1');
  await go(page, '/categories'); await page.waitForSelector('.cat-mine.saved');
  assert.deepEqual(await page.locator('.cat-mine.saved a.cat-tile').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['/c/islamic-spirituality/quran']);
  assert.deepEqual(await page.locator('.cat-mine.recent a.cat-tile').evaluateAll(a => a.map(x => x.getAttribute('href'))),
    ['/c/health-wellness/sleep', '/c/health-wellness', '/c/islamic-spirituality/quran'], 'newest first');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no sideways scroll');
  await shot(page, '15b-categories-saved-recent');
  await page.click('.cat-mine.recent button.linkbtn'); assert.equal(await page.locator('.cat-mine.recent').count(), 0, 'recent cleared');
  await page.reload(); await page.waitForSelector('.cat-mine.saved');
  assert.equal(await page.locator('.cat-mine.recent').count(), 0, 'stays cleared');
  // unsave from the topic page
  await go(page, '/c/islamic-spirituality/quran'); await page.waitForSelector('.cat-head button.save[aria-pressed="true"]');
  await page.click('.cat-head button.save'); assert.equal(await page.locator('.cat-head button.save').getAttribute('aria-pressed'), 'false');
  await go(page, '/categories'); await page.waitForSelector('.cat-panels .cat-panel');
  assert.equal(await page.locator('.cat-mine.saved').count(), 0, 'unsaved');
  // a broken or blocked storage value never breaks the page
  await page.evaluate(() => { localStorage.setItem('alfrzo.cats.saved', '{bad'); localStorage.setItem('alfrzo.cats.recent', '["no-such-slug",5]'); });
  await page.reload(); await page.waitForSelector('.cat-panels .cat-panel');
  assert.equal(await page.locator('.cat-mine').count(), 0);
  await ctx.close();
});

test('a group dashboard lists the questions of all its topics; search inside it; a topic page filters and pre-selects Ask', async () => {
  const { page } = visitor;
  const U = sql(`insert into auth.users(id,email,raw_user_meta_data) values (gen_random_uuid(),'asker@example.com','{"display_name":"Asker"}') returning id`).split('\n')[0];
  sql(`insert into questions(user_id,category_id,title,body) values ('${U}',${catId('mental-health')},'How can I deal with exam stress and anxiety?','x'),
       ('${U}',${catId('fitness')},'Which exercise is good for back pain at home?','x'),('${U}',${catId('quran')},'How to memorise Surah Yaseen quickly?','x');
       update questions set status='open' where title in ('How can I deal with exam stress and anxiety?','Which exercise is good for back pain at home?','How to memorise Surah Yaseen quickly?')`);
  await go(page, '/c/health-wellness'); await page.waitForSelector('.cat-head h1');
  assert.equal(await page.locator('nav.cat-grid a.cat-tile').count(), 10, 'its 10 topics');
  await page.waitForSelector('.qrows a.qrow');
  const latest = await page.locator('.qrows').last().innerText();
  assert.match(latest, /exam stress/); assert.match(latest, /back pain/); assert.doesNotMatch(latest, /Yaseen/, 'only this group');
  // search inside the group: the lists are replaced by the results (only the matching question)
  await page.fill('form.searchbar input', 'back pain');
  await page.waitForFunction(() => { const v = [...document.querySelectorAll('.qrows')].filter(e => e.offsetParent);
    return v.length === 1 && v[0].innerText.includes('back pain') && !v[0].innerText.includes('exam stress'); });
  await go(page, '/c/health-wellness/mental-health'); await page.waitForSelector('.qrows a.qrow');
  assert.match(await page.locator('.qrows').innerText(), /exam stress/); assert.doesNotMatch(await page.locator('.qrows').innerText(), /back pain/);
  assert.equal(await page.locator('nav.cat-grid.small a.cat-tile').count(), 9, 'related: the 9 other topics of the group');
  assert.equal(await page.locator('a.btn[href="/ask?cat=mental-health"]').count(), 1, 'Ask with this topic');
  await shot(page, '16-topic');
  // a search typed while the topic list is still loading wins: the older list that arrives later is not put back
  const slow = /\/rest\/v1\/question_feed/;
  await page.route(slow, async r => { if (!/ilike/.test(decodeURIComponent(r.request().url()))) await new Promise(x => setTimeout(x, 2000)); await r.continue(); });
  await go(page, '/c/health-wellness/mental-health'); await page.waitForSelector('form.searchbar input');
  await page.fill('form.searchbar input', 'zzzz-nothing');
  await page.waitForSelector('.empty'); await page.waitForTimeout(2600);
  assert.equal(await page.locator('a.qrow').count(), 0, 'the older, slower list must not replace the search result');
  await page.unroute(slow);
  // Ask with ?cat= picks that topic in the grouped list
  const nu = await mk('en', 'cats'); const u = nu.page; await signup(u, 'Cat Tester', 'cats@example.com');
  await go(u, '/ask?cat=mental-health'); await u.waitForSelector('#qc optgroup', { state: 'attached' });
  assert.equal(await u.locator('#qc').inputValue(), catId('mental-health'));
  assert.equal(await u.locator('#qc optgroup').count(), 8, 'grouped by the 8 groups');
  assert.equal(await u.locator('#qc option[value="' + catId('health-wellness') + '"]').count(), 0, 'a group itself cannot be chosen');
  await nu.ctx.close();
  // leave nothing behind for the later tests (they count questions and accounts)
  sql(`delete from questions where user_id = '${U}'; delete from auth.users where email in ('asker@example.com','cats@example.com')`);
});

test('Quran page draws before the database answers: a slow profile / categories call does not hold it back', async () => {
  const { ctx, page } = await mk('en', 'qfast');
  await page.route(/\/rest\/v1\/categories/, async r => { await new Promise(x => setTimeout(x, 4000)); await r.continue(); });
  await page.route(/\/data\/quran\/tr\/index\.json/, async r => { await new Promise(x => setTimeout(x, 4000)); await r.continue(); });
  const t0 = Date.now(); await go(page, '/quran/2');
  await page.waitForSelector('.qr-ar', { timeout: 3500 });
  assert.ok(Date.now() - t0 < 3500, 'the surah text is shown without waiting for the 4s database call');
  assert.equal(await page.locator('.empty').count(), 0, 'no error or empty state while the database is still answering');
  assert.equal(await page.locator('.qr-trsel').count(), 0, 'the translation picker waits for its list');
  await page.waitForSelector('.qr-trsel', { timeout: 8000 });
  assert.ok(await page.locator('.qr-trsel').count() === 1, 'the picker joins when the list arrives');
  await ctx.close();
});

// ============================== accounts ==============================
test('signup works, validation is enforced, and the profile shows the new account', async () => {
  const { page } = user;
  await go(page, '/signup'); await page.fill('#nm', 'Zaid'); await page.fill('#em', 'zaid@example.com'); await page.fill('#pw', 'short'); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForSelector('.err:not(:empty)');
  assert.match(await page.locator('.err').innerText(), /8 characters/);
  await signup(page, 'Zaid', 'zaid@example.com');
  await go(page, '/profile'); await page.waitForSelector('.me-head h1');
  assert.equal(await page.locator('.me-head h1').innerText(), 'Zaid');
  assert.ok(!(await page.locator('main').innerText()).includes('null'), 'no stray "null" text');
});

test('duplicate signup and wrong password are rejected with friendly messages', async () => {
  const { page } = visitor;
  await go(page, '/signup'); await page.fill('#nm', 'Dup'); await page.fill('#em', 'zaid@example.com'); await page.fill('#pw', PW); await page.check('#ag'); await page.click('form button[type=submit]');
  await page.waitForSelector('.err:not(:empty)'); assert.match(await page.locator('.err').innerText(), /already exists/);
  await go(page, '/login'); await page.fill('#em', 'zaid@example.com'); await page.fill('#pw', 'wrongpassword'); await page.click('form button[type=submit]');
  await page.waitForSelector('.err:not(:empty)'); assert.match(await page.locator('.err').innerText(), /Wrong email or password/);
});

test('private pages redirect a visitor to login', async () => {
  const { page } = visitor;
  for (const p of ['/ask', '/my-questions', '/settings', '/dashboard', '/admin', '/messages', '/consultations']) { await go(page, p); await page.waitForFunction(() => location.pathname === '/login', null, { timeout: 6000 }); }
});

// ============================== questions ==============================
test('asking: contact details are blocked, a clean question is accepted as pending and stays hidden from the public', async () => {
  const { page } = user;
  await go(page, '/ask'); await page.waitForSelector('#qt');
  await page.fill('#qt', 'Please call me on 9876543210 about zakat on gold'); await page.selectOption('#qc', catId('zakat'));
  await page.click('form button[type=submit]'); await page.waitForSelector('.err:not(:empty)');
  assert.match(await page.locator('.err').innerText(), /phone numbers/i);
  await page.fill('#qt', 'Is zakat due on gold jewellery worn every day?'); await page.fill('#qb', 'It is worn regularly and not kept for sale.');
  await page.evaluate(() => window.scrollTo(0, 0)); await shot(page, '03-ask');
  await page.click('form button[type=submit]'); await page.waitForSelector('.card.center h2');
  qid = sql(`select id from questions where title like 'Is zakat due%'`);
  assert.ok(qid); assert.equal(sql(`select status || '/' || visibility || '/' || is_anonymous from questions where id='${qid}'`), 'pending_review/public/true');
  await go(visitor.page, '/q/' + qid); await visitor.page.waitForSelector('.empty, .qd');
  assert.ok(await visitor.page.locator('.empty').count(), 'a pending question must not be visible to visitors');
  await go(page, '/my-questions'); await page.waitForSelector('.card.q');
  assert.match(await page.locator('.card.q').first().innerText(), /In review/);
});

test('a PRIVATE question is stored as private', async () => {
  const { page } = user;
  await go(page, '/ask'); await page.waitForSelector('#qt');
  await page.click('.seg button:has-text("Private")');
  assert.match(await page.locator('form').innerText(), /Only you, verified scholars \(so that one of them can answer\) and admins/);
  await page.fill('#qt', 'A private family matter about inheritance shares'); await page.selectOption('#qc', catId('family'));
  await page.click('form button[type=submit]'); await page.waitForSelector('.card.center h2');
  qpriv = sql(`select id from questions where title like 'A private family%'`);
  assert.equal(sql(`select visibility from questions where id='${qpriv}'`), 'private');
});

test('admin: non-admin is refused, promoted admin sees stats and approves both questions', async () => {
  const { page } = admin;
  await signup(page, 'Boss', 'boss@example.com');
  await go(page, '/admin'); await page.waitForSelector('.notice.bad');
  assert.match(await page.locator('.notice.bad').innerText(), /Administrators only/);
  const r = await api(page, '/rest/v1/rpc/admin_stats', { method: 'POST', body: '{}' });   // the database decides, not the page
  assert.ok(r.status >= 400 && /FORBIDDEN/.test(await r.text()), 'non-admin RPC must be FORBIDDEN');

  sql(`update profiles set role='admin' where id='${uid('boss@example.com')}'`);
  await go(page, '/admin'); await page.waitForSelector('.kpis .kpi');
  assert.match(await page.locator('.kpis').innerText(), /Waiting for review/);
  await shot(page, '10-admin');
  await page.click('button.chip:has-text("Questions")'); await page.waitForSelector('.card.q h3');
  assert.equal(await page.locator('.card.q').count(), 2);
  await page.click('.card.q button:has-text("Approve")'); await page.waitForFunction(() => document.querySelectorAll('.card.q').length === 1);
  await page.click('.card.q button:has-text("Approve")'); await page.waitForFunction(() => document.querySelectorAll('.card.q').length === 0);
  assert.equal(sql(`select string_agg(status, ',') from questions`), 'open,open');
  assert.equal(sql(`select count(*) from audit_logs where action='moderate_question'`), '2');
  // settings screen (D3 / 015): read, refuse an out-of-range number in the browser, save, audited, put back
  await go(page, '/admin?tab=settings'); const ring = page.locator('.card:has-text("calls.ring_timeout_seconds")'); await ring.waitFor();
  assert.equal(await page.locator('main .card').count(), 8, 'all eight settings are listed');
  assert.equal(await ring.locator('input').inputValue(), '45');
  await ring.locator('input').fill('500'); await ring.locator('button:has-text("Save")').click();
  assert.match(await toastText(page), /whole number from 15 to 120/); assert.equal(sql(`select count(*) from app_settings`), '0');
  await page.waitForSelector('.toast', { state: 'detached', timeout: 9000 });
  await ring.locator('input').fill('30'); await ring.locator('button:has-text("Save")').click(); assert.match(await toastText(page), /Saved/);
  assert.equal(sql(`select value from app_settings where key='calls.ring_timeout_seconds'`), '30');
  assert.equal(sql(`select count(*) from audit_logs where action='setting_changed' and target='calls.ring_timeout_seconds'`), '1');
  await page.waitForSelector('.toast', { state: 'detached', timeout: 9000 });
  const mfa = page.locator('.card:has-text("admin.mfa_required")');
  await mfa.locator('select').selectOption('true'); await mfa.locator('button:has-text("Save")').click();
  assert.match(await toastText(page), /MFA_FIRST/, 'two-step verification cannot be made compulsory without using it first');
  sql(`delete from app_settings`);
});

test('visitor sees the public question in "All questions" (asker hidden) and never the private one', async () => {
  const { page } = visitor;
  await go(page, '/qa'); await page.waitForSelector('.qrow h3');
  assert.equal(await page.locator('.qrow').count(), 1);
  const txt = await page.locator('.qrows').innerText();
  assert.match(txt, /zakat due on gold/); assert.ok(!/Zaid|private family/.test(txt));
  await shot(page, '15-all-questions');
  await page.click('button.chip:has-text("Unanswered")'); await page.waitForSelector('.qrow h3'); assert.equal(await page.locator('.qrow').count(), 1);
  await go(page, '/q/' + qid); await page.waitForSelector('.qd h1');
  const html = await page.content(); assert.ok(!html.includes('zaid@example.com')); assert.match(await page.locator('.asker').innerText(), /Anonymous/);
  await go(page, '/q/' + qpriv); await page.waitForSelector('.empty'); assert.equal(await page.locator('.qd').count(), 0);
  const direct = await fetch((await page.evaluate(() => window.ASKDEEN.SUPABASE_URL)) + `/rest/v1/questions?id=eq.${qpriv}&select=title`, { headers: { apikey: await page.evaluate(() => window.ASKDEEN.SUPABASE_ANON_KEY) } });
  assert.ok(direct.status >= 400 || (await direct.json()).length === 0, 'private question must not be readable through the API either');
});

// ============================== scholars ==============================
test('scholar: applies, admin verifies, scholar answers the public and the private question', async () => {
  const { page } = scholar;
  await signup(page, 'Mufti Rashid', 'rashid@example.com'); SCH = uid('rashid@example.com');
  await go(page, '/become-scholar'); await page.waitForSelector('#bq');
  await page.fill('#bq', 'Alimiyyah, Ifta course 2018'); await page.click('button.chip:has-text("Zakat")'); await page.fill('#bn', 'Studied at Madrasa X, graduated 2016, teacher Mufti Y can confirm.');
  await page.fill('#bb', 'Call me on 9876543210'); await page.click('form button[type=submit]'); await page.waitForSelector('.err:not(:empty)');
  assert.match(await page.locator('.err').innerText(), /phone numbers/i);
  // 015: a certificate goes into the private scholar-docs bucket; a wrong file type is refused in the browser
  await page.setInputFiles('#bd', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await page.fill('#bb', 'Teaches fiqh of worship and family matters.'); await page.click('form button[type=submit]'); await page.waitForSelector('.err:not(:empty)');
  assert.match(await page.locator('.err').innerText(), /PDF, JPG, PNG or WebP/);
  await page.setInputFiles('#bd', { name: 'sanad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%test certificate\n') });
  await page.click('form button[type=submit]'); await page.waitForSelector('.tag.warn');
  assert.equal(sql(`select status from scholar_applications`), 'pending');
  const docPath = sql(`select documents[1] from scholar_applications`);
  assert.match(docPath, new RegExp(`^${SCH}/[0-9a-f-]{36}\\.pdf$`)); assert.equal(sql(`select cardinality(documents) from scholar_applications`), '1');
  await page.waitForSelector('text=1 file(s) attached');
  const otherSign = await api(user.page, `/storage/v1/object/sign/scholar-docs/${docPath}`, { method: 'POST', body: '{"expiresIn":60}' });
  assert.equal(otherSign.status, 400, 'another user cannot open the certificate');

  const sv = await api(page, '/rest/v1/profiles?id=eq.' + SCH, { method: 'PATCH', body: JSON.stringify({ role: 'admin' }) });
  assert.ok(sv.status >= 400, 'role escalation must be rejected'); assert.equal(sql(`select role from profiles where id='${SCH}'`), 'user');

  const ap = admin.page; await go(ap, '/admin?tab=scholars'); await ap.waitForSelector('button:has-text("Approve & verify")');
  assert.match(await ap.content(), /Madrasa X/);
  await ap.waitForSelector('.app-docs button:has-text("File 1 (PDF)")');
  const adminSign = await api(ap, `/storage/v1/object/sign/scholar-docs/${docPath}`, { method: 'POST', body: '{"expiresIn":60}' });
  assert.equal(adminSign.status, 200, 'the admin can open the certificate');
  await ap.click('.app-docs button:has-text("File 1 (PDF)")'); await ap.waitForSelector('.sheet a.doc-open');
  const link = await ap.getAttribute('.sheet a.doc-open', 'href');
  assert.match(link, /\/storage\/v1\/object\/signed\/scholar-docs\//);
  const file = await fetch(link); assert.equal(file.status, 200); assert.match(await file.text(), /test certificate/);
  await ap.keyboard.press('Escape'); await ap.waitForSelector('.sheet', { state: 'detached' });
  await ap.click('button:has-text("Approve & verify")'); await ap.waitForSelector('.toast');
  assert.equal(sql(`select verified from scholars where id='${SCH}'`), 't');

  await go(page, '/dashboard'); await page.waitForSelector('.card.q h3');
  assert.equal(await page.locator('.card.q').count(), 2);
  assert.match(await page.locator('.card.q:has-text("private family")').innerText(), /Private/);
  assert.ok(!/Zaid|zaid@/.test(await page.content()), 'scholar must not see who asked');
  await shot(page, '08-scholar-dashboard');
  const answer = async (title, text, ref) => {
    await go(page, '/dashboard'); await page.waitForSelector('.card.q h3');
    await page.click(`.card.q:has-text("${title}")`); await page.waitForSelector('form textarea');
    const ta = page.locator('form textarea'); await ta.nth(0).fill(text);
    if (ref) { await ta.nth(1).fill(ref); await page.click('form input[type=checkbox]'); }
    await page.click('form button[type=submit]'); await page.waitForSelector('article.ans');
    assert.match(await page.locator('article.ans').innerText(), /Mufti Rashid/);
  };
  await answer('zakat due on gold', 'Zakat is due on gold jewellery if it reaches the nisab and a lunar year passes, according to the Hanafi position.', 'Surah At-Tawbah 9:34');
  await answer('private family', 'Inheritance shares depend on exactly which heirs are alive. Please list them so the shares can be worked out.');
  assert.equal(sql(`select count(*) from answers`), '2'); assert.equal(sql(`select string_agg(status, ',') from questions`), 'answered,answered');
});

test('private answer: the asker reads it, a visitor cannot, and it is not in any public list', async () => {
  const { page } = user;
  await go(page, '/q/' + qpriv); await page.waitForSelector('article.ans');
  assert.match(await page.locator('.qd').innerText(), /Private/); assert.match(await page.locator('article.ans').innerText(), /Inheritance shares depend/);
  const v = visitor.page;
  await go(v, '/q/' + qpriv); await v.waitForSelector('.empty'); assert.equal(await v.locator('article.ans').count(), 0);
  await go(v, '/qa'); await v.waitForSelector('.qrow'); assert.equal(await v.locator('.qrow').count(), 1, 'only the public question is listed');
  assert.ok(!/inheritance/i.test(await v.locator('main').innerText()), 'private question and answer never appear in the public list');
  await go(v, '/search?q=inheritance'); await v.waitForSelector('main .lb-found, main .empty, main a.card.q');   // the library has an article about inheritance
  assert.equal(await v.locator('main a.card.q').count(), 0, 'search never finds the private question');
  await go(v, '/search?q=inheritance&tab=qa'); await v.waitForSelector('main .empty, main a.card.q'); assert.equal(await v.locator('main a.card.q').count(), 0, 'nor does its list of questions');
  await go(v, '/scholar/' + SCH); await v.waitForSelector('.sp-head h1'); await v.waitForSelector('.card.q');
  assert.equal(await v.locator('.card.q').count(), 1, 'only the public answer is listed on the scholar profile');
});

test('asker is notified, sees the best answer, marks it helpful, saves it and follows the scholar', async () => {
  const { page } = user;
  await go(page, '/notifications'); await page.waitForSelector('.card.notif');
  assert.match(await page.locator('main').innerText(), /Mufti Rashid answered your question/);
  await go(page, '/q/' + qid); await page.waitForSelector('article.ans');
  assert.match(await page.locator('main').innerText(), /Best answer/);
  await page.click('article.ans button:has-text("Helpful")'); await page.click('article.ans button:has-text("Save")'); await page.waitForTimeout(500);
  assert.equal(sql(`select helpful_count from answers where question_id='${qid}'`), '1'); assert.equal(sql(`select count(*) from saved_answers`), '1');
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForSelector('.toast', { state: 'detached', timeout: 9000 }); await shot(page, '05-question-detail');
  await go(page, '/scholar/' + SCH); await page.waitForSelector('.sp-actions button');
  await page.click('.sp-actions button'); await page.waitForFunction(() => /Following/.test(document.querySelector('.sp-actions button').textContent));
  assert.equal(sql(`select count(*) from scholar_followers`), '1');
  assert.match(await page.locator('.sp-stats').innerText(), /1\s*followers/i);
  await go(page, '/saved'); await page.waitForSelector('.card');
  // bookmarks kept on this device (Quran, hadith, duas): a count for each, linking to its list; none -> no section
  assert.equal(await page.locator('.sv-device').count(), 0);
  await page.evaluate(() => { localStorage.setItem('alfrzo.quran.marks', '[[2,255],[1,1]]'); localStorage.setItem('alfrzo.hadith.marks', '[["bukhari",9,521]]'); });
  await page.reload(); await page.waitForSelector('.sv-device');
  assert.deepEqual(await page.locator('.sv-device a').evaluateAll(a => a.map(x => [x.getAttribute('href'), x.querySelector('.sv-n').textContent])), [['/quran', '2'], ['/hadith', '1']]);
  assert.match(await page.locator('.sv-device').innerText(), /Saved on this device[\s\S]*Quran verses[\s\S]*Hadith[\s\S]*kept in this browser/);
  await page.click('.sv-device a[href="/hadith"]'); await page.waitForSelector('.hd-marks .qr-markrow');
  await page.evaluate(() => { localStorage.removeItem('alfrzo.quran.marks'); localStorage.removeItem('alfrzo.hadith.marks'); });
  // the search (Explore) finds the answered question
  await go(page, '/'); await page.waitForSelector('.h8-tool'); await shot(page, '02-home');
  await go(page, '/explore'); await page.waitForSelector('#exq');
  await page.fill('#exq', 'zakat'); await page.click('form.searchbar button.go');
  await page.waitForFunction(() => location.pathname === '/search' && location.search.includes('zakat')); await page.waitForSelector('main a.card.q');
  assert.match(await page.locator('main').innerText(), /zakat due on gold/);
});

// ============================== consultations + messages ==============================
test('scholar sets services and switches available on / off; a paid service cannot be booked while payments are off', async () => {
  const { page } = scholar;
  await go(page, '/dashboard?tab=consults'); await page.waitForSelector('label.switch:has-text("Chat")');
  await page.check('label.switch:has-text("Chat") input'); await page.check('label.switch:has-text("Video call") input');
  await page.fill('input[aria-label="Video call: Price (₹)"]', '299');
  await page.click('button:has-text("Save")'); assert.match(await toastText(page), /Saved/);
  assert.equal(sql(`select string_agg(kind || ':' || price_paise, ',' order by kind) from scholar_services where active`), 'chat:0,video:29900');
  // one button instead of open times
  assert.equal(await page.locator('#sl').count(), 0, 'times cannot be added any more');
  const u = user.page, shown = () => sql(`select available_now from scholar_directory where id='${SCH}'`);
  await page.waitForSelector('.toast', { state: 'detached', timeout: 9000 });
  await page.waitForSelector('#avbtn:has-text("Go available")');
  await go(u, '/consult/' + SCH); await u.waitForSelector('.empty'); assert.match(await u.locator('main').innerText(), /not available right now/);
  await page.click('#avbtn'); await page.waitForSelector('#avbtn:has-text("Go unavailable")'); assert.equal(shown(), 't');
  await go(u, '/consult/' + SCH); await u.waitForSelector('.consult-now [data-callnow]');
  // run out after 12 hours: shown as unavailable, and one press starts a new 12 hours
  sql(`alter table scholars disable trigger scholars_profile_check; update scholars set available_since = now() - interval '13 hours' where id='${SCH}'; alter table scholars enable trigger scholars_profile_check`);
  assert.equal(shown(), 'f');
  await go(page, '/dashboard?tab=consults'); await page.waitForSelector('#avbtn:has-text("Go available")');
  await page.click('#avbtn'); await page.waitForSelector('#avbtn:has-text("Go unavailable")'); assert.equal(shown(), 't');
  await page.click('#avbtn'); await page.waitForSelector('#avbtn:has-text("Go available")'); assert.equal(shown(), 'f');
  // times opened before the button existed: still listed (to delete) and still bookable
  sql(`insert into scholar_slots(scholar_id, starts_at) select '${SCH}', date_trunc('hour', now()) + interval '1 day' + n * interval '1 hour' from generate_series(1, 3) n`);
  await go(page, '/dashboard?tab=consults'); await page.waitForFunction(() => document.querySelectorAll('button[aria-label="Delete"]').length === 3);
  await page.click('button[aria-label="Delete"] >> nth=2'); await page.waitForFunction(() => document.querySelectorAll('button[aria-label="Delete"]').length === 2);
  assert.equal(sql(`select count(*) from scholar_slots where status='open'`), '2');
  await page.evaluate(() => window.scrollTo(0, 0)); await shot(page, '09-scholar-consultations');

  await go(u, '/consult/' + SCH); await u.waitForSelector('.svc button');
  assert.equal(await u.locator('.svc button').count(), 2);
  await u.click('.slots .chip'); await u.click('.svc button:has-text("Video call")');
  assert.match(await u.locator('main').innerText(), /payments are not switched on/i);
  assert.ok(await u.locator('main > button.btn.block').isDisabled(), 'paid booking must be disabled without a payment gateway');
  const forced = await api(u, '/rest/v1/consultations', { method: 'POST', body: JSON.stringify({ user_id: uid('zaid@example.com'), scholar_id: SCH, kind: 'video', price_paise: 0, duration_min: 30, starts_at: new Date().toISOString(), status: 'confirmed' }) });
  assert.ok(forced.status >= 400, 'a client can never write a booking row directly');
});

test('user books a free chat consultation: confirmed at once, slot taken, private thread opens', async () => {
  const u = user.page;
  await go(u, '/consult/' + SCH); await u.waitForSelector('.svc button');
  await u.click('.svc button:has-text("Chat")'); await u.click('.slots .chip >> nth=0');
  await u.fill('#ct', 'Call me at 9876543210'); await u.click('main > button.btn.block'); await u.waitForSelector('.err:not(:empty)');
  assert.match(await u.locator('.err').innerText(), /phone numbers/i);
  await u.fill('#ct', 'Questions about inheritance shares');
  await shot(u, '06-book-consultation');
  await u.click('main > button.btn.block'); await u.waitForFunction(() => location.pathname === '/consultations', null, { timeout: 8000 });
  await u.waitForSelector('.card h3');
  assert.equal(sql(`select status || '/' || kind || '/' || price_paise from consultations`), 'confirmed/chat/0');
  assert.equal(sql(`select string_agg(status, ',' order by starts_at) from scholar_slots`), 'booked,open');
  convId = sql(`select id from conversations`); assert.ok(convId);
  assert.match(await u.locator('main .card:has(h3)').first().innerText(), /Mufti Rashid[\s\S]*Confirmed|Confirmed[\s\S]*Mufti Rashid/);
  // one button: the member shows or hides their name; the scholar's booking list follows, hidden first
  const seen = async () => { await go(scholar.page, '/dashboard?tab=consults'); await scholar.page.waitForSelector('main .card h3 >> text=/Anonymous user|Zaid/'); return scholar.page.locator('main').innerText(); };
  const real = sql(`select display_name from profiles where id='${uid('zaid@example.com')}'`);
  assert.match(await seen(), /Anonymous user/);
  await u.click('[data-name-choice="show"]'); await u.waitForSelector('[data-name-choice="hide"]');
  const now = await seen(); assert.ok(now.includes(real)); assert.doesNotMatch(now, /Anonymous user/);
  await u.click('[data-name-choice="hide"]'); await u.waitForSelector('[data-name-choice="show"]');
  assert.match(await seen(), /Anonymous user/);
});

test('messages: both sides talk privately, contact details are blocked in the page and in the database, strangers see nothing', async () => {
  const u = user.page, s = scholar.page;
  await go(u, '/messages'); await u.waitForSelector('.convo'); await u.click('.convo'); await u.waitForSelector('#mi');
  await u.fill('#mi', 'Assalamu alaikum, my number is 9876543210'); await u.keyboard.press('Enter');
  assert.match(await toastText(u), /phone numbers/i); assert.equal(sql('select count(*) from messages'), '0');
  const raw = await api(u, '/rest/v1/messages', { method: 'POST', body: JSON.stringify({ conversation_id: convId, sender_id: uid('zaid@example.com'), body: 'mail me at zaid@example.com' }) });
  assert.ok(raw.status >= 400 && /CONTACT_INFO/.test(await raw.text()), 'the database itself must refuse contact details');
  await u.fill('#mi', 'Assalamu alaikum, there are three heirs.'); await u.keyboard.press('Enter'); await u.waitForSelector('.bub.me');

  await go(s, '/messages'); await s.waitForSelector('.convo');
  const row = await s.locator('.convo').innerText();
  assert.match(row, /Anonymous user/); assert.ok(!/Zaid|zaid@/.test(row), 'scholar must not learn who an anonymous user is');
  assert.match(row, /three heirs/);
  await s.click('.convo'); await s.waitForSelector('.bub'); await s.fill('#mi', 'Wa alaikum assalam. Please name the three heirs.'); await s.keyboard.press('Enter'); await s.waitForSelector('.bub.me');
  await u.waitForSelector('.bub:not(.me)', { timeout: 9000 });   // arrives by polling
  assert.equal(sql('select count(*) from messages'), '2');
  await u.waitForSelector('.toast', { state: 'detached', timeout: 9000 }); await shot(u, '07-messages');
  const boss = await api(admin.page, `/rest/v1/conversation_list?select=id`); assert.equal((await boss.json()).length, 0, 'not a participant: nothing in the inbox');
  const peek = await fetch((await u.evaluate(() => window.ASKDEEN.SUPABASE_URL)) + '/rest/v1/messages?select=body', { headers: { apikey: await u.evaluate(() => window.ASKDEEN.SUPABASE_ANON_KEY) } });
  assert.ok(peek.status >= 400 || (await peek.json()).length === 0, 'logged-out visitors read no messages');
});

test('cancelling a booking frees the time and closes the thread', async () => {
  const u = user.page;
  await go(u, '/consultations'); await u.waitForSelector('button:has-text("Cancel booking")');
  await u.click('button:has-text("Cancel booking")'); await u.click('.sheet button.danger'); await u.waitForSelector('.tag.red');
  assert.equal(sql('select status from consultations'), 'cancelled'); assert.equal(sql(`select count(*) from scholar_slots where status='open'`), '2');
  await go(u, '/messages/' + convId); await u.waitForSelector('.notice.warn'); assert.equal(await u.locator('#mi').count(), 0);
  const late = await api(u, '/rest/v1/messages', { method: 'POST', body: JSON.stringify({ conversation_id: convId, sender_id: uid('zaid@example.com'), body: 'one more thing' }) });
  assert.ok(late.status >= 400, 'no messages after the consultation is closed');
});

// ============================== reels ==============================
test('reels: only a verified scholar can upload; the video plays for visitors; likes are counted', { skip: false }, async t => {
  if (!VIDEO) return t.skip('ffmpeg missing: video upload not tested');
  const video = fs.readFileSync(VIDEO);
  const cfgUrl = await user.page.evaluate(() => window.ASKDEEN.SUPABASE_URL), userTok = await user.page.evaluate(() => JSON.parse(localStorage.getItem('askdeen.session.v1')).access_token);
  const denied = await fetch(`${cfgUrl}/storage/v1/object/reels/${uid('zaid@example.com')}/${crypto.randomUUID()}.webm`, { method: 'POST', headers: { Authorization: 'Bearer ' + userTok, 'Content-Type': 'video/webm' }, body: video });
  assert.equal(denied.status, 403, 'a normal user cannot upload into the reels bucket');

  const s = scholar.page;
  await go(s, '/dashboard?tab=reels'); await s.waitForSelector('#rf');
  await s.setInputFiles('#rf', VIDEO); await s.fill('#rc', 'WhatsApp me on 9876543210'); await s.click('form button[type=submit]'); await s.waitForSelector('.err:not(:empty)');
  await s.fill('#rc', 'The purpose of the five daily prayers'); await s.click('form button[type=submit]');
  // 015: a new scholar's first reels wait for an admin; nobody else can see or fetch the file meanwhile
  assert.match(await toastText(s), /Reel received/);
  assert.equal(sql('select status from reels'), 'pending'); assert.equal(sql(`select count(*) from storage.objects where bucket_id='reels'`), '1');
  await s.waitForSelector('.tag.warn:has-text("Waiting for review")');
  const v = visitor.page;
  await go(v, '/reels'); await v.waitForSelector('.empty');
  await v.waitForFunction(() => document.querySelector('.rl-strip img')?.naturalWidth > 0); assert.equal(await v.locator('.rl-strip h1').innerText(), 'Reels'); // the picture at the top, with a real title and button
  await go(v, '/learn'); await v.click('nav.bottomnav a[href="/reels"]'); await v.click('.rl-strip .back'); await v.waitForFunction(() => location.pathname === '/learn'); await go(v, '/reels'); await v.waitForSelector('.empty');
  const path = sql('select video_path from reels');
  assert.equal((await fetch(`${cfgUrl}/storage/v1/object/public/reels/${path}`)).status, 400, 'the reels bucket is not public');
  const anonKey = await v.evaluate(() => window.ASKDEEN.SUPABASE_ANON_KEY);
  const sig = await fetch(`${cfgUrl}/storage/v1/object/sign/reels/${path}`, { method: 'POST', headers: { apikey: anonKey, Authorization: 'Bearer ' + anonKey, 'Content-Type': 'application/json' }, body: '{"expiresIn":60}' });
  assert.equal(sig.status, 400, 'a visitor cannot get a link to a reel that waits for review');
  const ap = admin.page; await go(ap, '/admin?tab=reels'); await ap.waitForSelector('.reel-review video');
  await ap.waitForFunction(() => document.querySelector('.reel-review video').readyState >= 1, null, { timeout: 10000 });
  await ap.click('.reel-review button:has-text("Approve")'); assert.match(await toastText(ap), /Reel published/);
  assert.equal(sql('select status from reels'), 'published');
  assert.equal(sql(`select count(*) from audit_logs where action='reel_approved'`), '1');

  await go(v, '/reels'); await v.waitForSelector('article.reel video');
  await v.waitForFunction(() => document.querySelector('article.reel video').readyState >= 1, null, { timeout: 10000 });
  assert.ok(await v.evaluate(() => document.querySelector('article.reel video').videoWidth) > 0, 'the uploaded video really decodes');
  assert.match(await v.locator('article.reel').innerText(), /Mufti Rashid[\s\S]*five daily prayers/);
  await shot(v, '04-reels');
  const u = user.page; await go(u, '/reels'); await u.waitForSelector('article.reel button[aria-label="Like"]');
  await u.click('article.reel button[aria-label="Like"]'); await u.waitForFunction(() => document.querySelector('article.reel button[aria-label="Like"]').getAttribute('aria-pressed') === 'true');
  assert.equal(sql('select likes_count from reels'), '1');
  await go(v, '/scholar/' + SCH); await v.waitForSelector('.sp-head h1'); await shot(v, '11-scholar-profile');
  await v.click('.utabs button:has-text("Reels")'); await v.waitForSelector('.vgrid video');
});

// ============================== moderation ==============================
test('reporting: user reports an answer and a reel, admin hides both, they disappear for the public', async () => {
  const { page } = user; await go(page, '/q/' + qid); await page.waitForSelector('article.ans');
  await page.click('article.ans button:has-text("Report")'); await page.waitForSelector('.sheet select'); await page.selectOption('.sheet select', 'wrong_ref'); await page.click('.sheet button:has-text("Send report")');
  assert.match(await toastText(page), /Report received/); assert.equal(sql(`select count(*) from reports`), '1');
  const ap = admin.page; await go(ap, '/admin?tab=reports'); await ap.waitForSelector('button:has-text("Hide content")');
  assert.match(await ap.locator('main .card').first().innerText(), /Wrong Quran\/Hadith reference/);
  await ap.click('button:has-text("Hide content")'); await ap.click('.sheet button.danger'); await ap.waitForFunction(() => !document.querySelector('button.danger'), null, { timeout: 8000 });
  assert.equal(sql(`select status from answers where question_id='${qid}'`), 'hidden'); assert.equal(sql(`select status from reports`), 'resolved');
  await go(visitor.page, '/q/' + qid); await visitor.page.waitForSelector('.qd h1'); await visitor.page.waitForTimeout(300);
  assert.equal(await visitor.page.locator('article.ans').count(), 0);

  if (sql('select count(*) from reels') === '1') {
    await go(page, '/reels'); await page.waitForSelector('article.reel button[aria-label="Report"]'); await page.click('article.reel button[aria-label="Report"]');
    await page.waitForSelector('.sheet select'); await page.click('.sheet button:has-text("Send report")'); await page.waitForSelector('.sheet', { state: 'detached' });
    await go(ap, '/admin?tab=reports'); await ap.waitForSelector('button:has-text("Hide content")');
    await ap.click('button:has-text("Hide content")'); await ap.click('.sheet button.danger'); await ap.waitForFunction(() => !document.querySelector('button.danger'), null, { timeout: 8000 });
    assert.equal(sql('select status from reels'), 'hidden');
    await go(visitor.page, '/reels'); await visitor.page.waitForSelector('.empty'); assert.equal(await visitor.page.locator('article.reel').count(), 0);
  }
});

// ============================== articles (017) ==============================
test('articles: a scholar writes, it waits for an admin, then everyone can read, save and find it in the topic', async () => {
  const sp = scholar.page, ap = admin.page, vp = visitor.page, up = user.page;
  const BODY = 'Zakat is paid once a year on savings above the nisab.\n\nThis article shows how to work it out with a simple example from daily life.';
  // a normal user cannot write
  await go(up, '/write'); await up.waitForSelector('.empty'); assert.match(await up.locator('.empty').innerText(), /Only verified scholars and admins/);
  // the scholar: contact details are refused in the browser already
  await go(sp, '/write?cat=zakat'); await sp.waitForSelector('#ab');
  assert.equal(await sp.locator('#ac').inputValue(), catId('zakat'), 'topic pre-selected from ?cat=');
  await sp.fill('#at', 'How to work out zakat on savings'); await sp.fill('#as', 'A short step by step guide.'); await sp.fill('#ab', BODY + ' Call 9876543210');
  await sp.click('button:has-text("Send for review")'); assert.match(await toastText(sp), /phone|contact|e-mail|link/i);
  assert.equal(sql(`select count(*) from articles`), '0');
  await sp.fill('#ab', BODY); await sp.click('button:has-text("Send for review")');
  await sp.waitForURL(/\/articles\/[0-9a-f-]{36}$/); const id = sp.url().split('/').pop();
  await sp.waitForSelector('.art-view .notice.warn'); assert.match(await sp.locator('.art-view .notice').innerText(), /not public yet \(In review\)/);
  assert.equal(sql(`select status from articles where id='${id}'`), 'pending');
  // nobody else sees it yet
  await go(vp, '/articles/' + id); await vp.waitForSelector('.empty'); assert.match(await vp.locator('.empty').innerText(), /not found/);
  // the admin publishes it
  await go(ap, '/admin?tab=articles'); await ap.waitForSelector('.card:has-text("How to work out zakat on savings")');
  await shot(ap, '17-admin-articles');
  await ap.locator('.card:has-text("How to work out zakat on savings") button:has-text("Publish")').click(); assert.match(await toastText(ap), /Article published/);
  assert.equal(sql(`select status||'|'||(published_at is not null) from articles where id='${id}'`), 'published|true');
  assert.equal(sql(`select count(*) from audit_logs where action='article_review' and target='${id}'`), '1');
  // the visitor finds it on the topic page and the group dashboard, and reads it
  await go(vp, '/c/islamic-spirituality'); await vp.waitForSelector('.art-sec a.art-card');
  await go(vp, '/c/islamic-spirituality/zakat'); await vp.waitForSelector('.art-sec a.art-card');
  assert.equal(await vp.locator('.art-sec a.btn:has-text("Write an article")').count(), 0, 'no write button for a visitor');
  await vp.click('.art-sec a.art-card'); await vp.waitForSelector('.art-view h1');
  assert.equal(await vp.locator('.art-view h1').innerText(), 'How to work out zakat on savings');
  assert.equal(await vp.locator('.art-body p').count(), 2, 'paragraphs from the empty line');
  assert.equal(await vp.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no sideways scroll');
  await shot(vp, '18-article');
  // a signed-in user saves it; it shows on Saved
  await go(up, '/articles/' + id); await up.waitForSelector('.art-save');
  await up.click('.art-save'); await up.waitForSelector('.art-save[aria-pressed="true"]');
  await go(up, '/saved'); await up.waitForSelector('.art-list a.art-card'); assert.match(await up.locator('main').innerText(), /Saved articles/);
  // the scholar sees it as published in "My articles" and editing sends it back for review
  await go(sp, '/my-articles'); await sp.waitForSelector('.art-mine .tag'); assert.equal(await sp.locator('.art-mine .tag').first().innerText(), 'Published');
  await go(sp, `/write/${id}`); await sp.waitForSelector('#ab'); await sp.fill('#at', 'How to work out zakat on your savings');
  await sp.click('button:has-text("Send for review")'); await sp.waitForURL('**/articles/' + id);
  assert.equal(sql(`select status from articles where id='${id}'`), 'pending');
  await go(vp, '/articles/' + id); await vp.waitForSelector('.empty');
  // the scholar deletes it
  await go(sp, `/write/${id}`); await sp.waitForSelector('#ab'); await sp.click('button:has-text("Delete article")');
  await sp.locator('.sheet button:has-text("Delete article")').click(); await sp.waitForURL('**/my-articles');
  assert.equal(sql(`select count(*) from articles`), '0');
});

// ============================== Ulama directory + reviews (018) ==============================
test('ulama: a scholar fills languages and goes "available now"; visitors filter; a client rates a finished consultation; an admin hides it', async () => {
  const sp = scholar.page, vp = visitor.page, up = user.page, ap = admin.page;
  // the scholar fills the new profile fields and switches "available now" on
  await go(sp, '/dashboard?tab=profile'); await sp.waitForSelector('#avnow');
  await sp.locator('input[aria-label^="Languages"]').fill('Urdu, Hindi, English');
  await sp.locator('input[aria-label="Experience (years)"]').fill('12');
  await sp.locator('input[aria-label^="Education"]').fill('Darul Uloom, Alimiyat');
  await sp.click('form.card button[type=submit]'); assert.match(await toastText(sp), /saved/i);
  assert.equal(sql(`select cardinality(languages)||'|'||experience_years||'|'||education from scholars where id='${SCH}'`), '3|12|Darul Uloom, Alimiyat');
  await sp.waitForSelector('.toast', { state: 'detached', timeout: 9000 });
  await sp.click('label.avail-switch'); assert.match(await toastText(sp), /available/i);
  assert.equal(sql(`select available_now from scholar_directory where id='${SCH}'`), 't');
  // the Ulama directory: the visitor sees the badge, the facts and can filter
  await go(vp, '/ulama'); await vp.waitForSelector('.ul-card');
  const card = vp.locator(`.ul-card[data-id="${SCH}"]`);
  assert.match(await card.innerText(), /Available now[\s\S]*No reviews yet[\s\S]*Urdu, Hindi, English[\s\S]*12 years of experience/);
  assert.equal(await vp.locator('select.ul-city').count(), 0, 'no scholar has a city yet: no city filter');
  assert.doesNotMatch(await vp.locator('main').innerText(), /\bnull\b/, 'and no stray "null" in its place');
  await vp.click('button.chip.avail'); assert.equal(await vp.locator('.ul-card').count(), 1, 'available now: only this scholar');
  await vp.click('button.chip:has-text("Urdu")'); assert.equal(await vp.locator('.ul-card').count(), 1);
  assert.equal(await vp.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no sideways scroll');
  await shot(vp, '19-ulama');
  sql(`update scholars set available_now=false where id='${SCH}'`);
  await vp.reload(); await vp.waitForSelector('.ul-card'); await vp.click('button.chip.avail'); await vp.waitForSelector('.empty');
  // a finished consultation of the user with this scholar: the user rates it
  const zaid = uid('zaid@example.com');
  const k = sql(`insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status) values ('${zaid}','${SCH}','video',0,30,now()-interval '3 hours','completed') returning id`).split('\n')[0];
  await go(up, '/consultations'); await up.waitForSelector(`button[data-rate="${k}"]`); await up.click(`button[data-rate="${k}"]`);
  await up.click('.sheet button:has-text("Send review")'); assert.match(await up.locator('.sheet .err').innerText(), /at least one star/);
  await up.click('.rate-stars button[aria-label="5 / 5"]'); await up.fill('.sheet textarea', 'Very patient and clear.');
  await up.click('.sheet button:has-text("Send review")'); assert.match(await toastText(up), /Thank you/);
  await up.waitForSelector(`button[data-rate="${k}"]:has-text("Your rating: 5")`);
  // everyone sees it on the scholar's page, without the reviewer's name
  await go(vp, `/scholar/${SCH}`); await vp.waitForSelector('.sp-rating .stars'); assert.match(await vp.locator('.sp-rating').innerText(), /5\.0 \(1\)/);
  await vp.click('.utabs button:has-text("Reviews")'); await vp.waitForSelector('.review');
  const rtext = await vp.locator('.review').innerText(); assert.match(rtext, /Very patient and clear/); assert.ok(!/Zaid/.test(rtext), 'no reviewer name');
  await shot(vp, '20-scholar-reviews');
  // the admin hides it; it disappears for the public
  await go(ap, '/admin?tab=reviews'); await ap.waitForSelector('.card:has-text("Very patient and clear.")');
  await ap.locator('.card:has-text("Very patient and clear.") button:has-text("Hide")').click(); assert.match(await toastText(ap), /Review hidden/);
  assert.equal(sql(`select count(*) from audit_logs where action='review_hidden'`), '1');
  await go(vp, `/scholar/${SCH}`); await vp.waitForSelector('.sp-rating'); assert.match(await vp.locator('.sp-rating').innerText(), /No reviews yet/);
  sql(`delete from scholar_reviews; delete from consultations where id='${k}'`);
});

// ============================== instant revisits ==============================
test('a page seen before appears at once on a slow network, then the fresh page replaces it; copies are per person', async () => {
  const { page } = user;
  const nav = href => page.evaluate(x => { const a = document.createElement('a'); a.href = x; document.body.append(a); a.click(); a.remove(); }, href);
  await go(page, '/my-questions'); await page.waitForSelector('main .card'); await page.waitForFunction(() => !document.querySelector('main .skeleton'));
  const firstText = await page.locator('main#view').innerText();
  await nav('/saved'); await page.waitForFunction(() => location.pathname === '/saved' && !document.querySelector('main .skeleton'));
  // the database answers slowly from now on
  await page.route(/\/rest\/v1\/questions/, async r => { await new Promise(res => setTimeout(res, 1500)); r.continue(); });
  const t0 = Date.now(); await nav('/my-questions');
  await page.waitForSelector('main.snap', { timeout: 500 });
  assert.ok(Date.now() - t0 < 500, 'the earlier picture shows at once');
  assert.equal(await page.locator('main.snap').innerText(), firstText, 'the picture is the page as it was');
  assert.equal(await page.locator('main.snap').evaluate(e => e.inert), true, 'the picture cannot be clicked');
  assert.equal(await page.locator('main.snap [id]').count(), 0, 'no duplicate ids');
  await page.waitForSelector('main.snap', { state: 'detached', timeout: 8000 });
  assert.ok(Date.now() - t0 >= 1400, 'it stays until the fresh data has arrived');
  assert.equal(await page.locator('main#view').isVisible(), true);
  assert.equal(await page.locator('main').count(), 1);
  await page.unroute(/\/rest\/v1\/questions/);
  // never for forms / settings
  await nav('/settings'); await page.waitForSelector('#dn'); await nav('/saved'); await page.waitForFunction(() => location.pathname === '/saved');
  await nav('/settings'); assert.equal(await page.locator('main.snap').count(), 0);
  await page.waitForSelector('#dn');
});

// ============================== account ==============================
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC', 'base64');
test('profile: header, statistics from the database, completion and recent activity', async () => {
  const { page } = user, me = uid('zaid@example.com');
  await go(page, '/profile'); await page.waitForSelector('.stat-grid a.stat');
  const n = q => Number(sql(q));
  const stats = await page.locator('.stat-grid a.stat b').allInnerTexts();
  assert.deepEqual(stats.map(Number), [
    n(`select count(*) from questions where user_id='${me}'`), n(`select count(*) from questions where user_id='${me}' and status='answered'`),
    n(`select count(*) from questions where user_id='${me}' and status in ('open','pending_review')`), n(`select count(*) from consultations where user_id='${me}'`),
    n(`select count(*) from saved_answers where user_id='${me}'`), n(`select count(*) from scholar_followers where user_id='${me}'`)]);
  assert.match(await page.locator('.me-tags').innerText(), /Email not confirmed/);
  assert.match(await page.locator('.complete').innerText(), /Add a profile photo/);
  assert.equal(await page.locator('.activity a.li').count() > 0, n(`select count(*) from questions where user_id='${me}'`) > 0);
  assert.equal(await page.locator('main a[href="/settings"]:not(.complete a)').count(), 1, 'one way to settings on the profile page (no duplicate items)');
  const rows = await page.locator('main .card.list a.li').evaluateAll(els => els.map(e => e.getAttribute('href')));
  assert.equal(new Set(rows).size, rows.length, 'no duplicate rows: ' + rows.join(' '));
});

test('settings: name validation, unicode names, persistence after reload, language', async () => {
  const { page } = user, me = uid('zaid@example.com'), dn = () => sql(`select display_name from profiles where id='${me}'`);
  await go(page, '/settings'); await page.waitForSelector('#dn');
  const before = dn();
  await page.fill('#dn', '   '); await page.click('#profile form button[type=submit]'); assert.match(await page.locator('#profile .err').innerText(), /valid name/);
  await page.fill('#dn', 'call 98765 43210'); await page.click('#profile form button[type=submit]'); assert.match(await page.locator('#profile .err').innerText(), /phone numbers/);
  assert.equal(dn(), before, 'nothing saved for invalid names');
  // the database refuses invisible characters even if the page check is skipped
  const bad = await api(page, `/rest/v1/profiles?id=eq.${me}`, { method: 'PATCH', body: JSON.stringify({ display_name: 'Ali​Khan' }) });
  assert.ok(bad.status >= 400); assert.equal(dn(), before);
  // unicode names are stored and shown exactly (no encoding damage)
  const uni = 'ज़ैद π ʒ^07 !';
  await page.fill('#dn', uni); await page.click('#profile form button[type=submit]'); await page.waitForSelector('.toast');
  assert.equal(dn(), uni);
  await go(page, '/profile'); await page.waitForSelector('.me-head h1'); assert.equal(await page.locator('.me-head h1').innerText(), uni);
  await go(page, '/settings'); await page.waitForSelector('#dn'); assert.equal(await page.inputValue('#dn'), uni);
  await page.fill('#dn', '  Zaid   Khan '); await page.click('#profile form button[type=submit]'); await page.waitForSelector('.toast');
  assert.equal(dn(), 'Zaid Khan');
  await page.reload(); await page.waitForSelector('#dn'); assert.equal(await page.inputValue('#dn'), 'Zaid Khan');
  assert.ok(await page.locator('#profile form button[type=submit]').isDisabled(), 'save stays disabled until something changes');
  await shot(page, '15-settings');
  await go(page, '/profile'); await page.waitForSelector('.me-head h1'); await shot(page, '13-my-profile');
  await page.click('button.li:has-text("Language")'); await page.click('.lang-sheet [data-lang=hi]'); await page.waitForFunction(() => document.documentElement.lang === 'hi');
  await page.waitForSelector('.me-head h1'); assert.equal(await page.locator('.me-head h1').innerText(), 'Zaid Khan');
  assert.match(await page.locator('nav.bottomnav').innerText(), /होम/);
  // the page switches language at once; the saved preference reaches the database a moment later
  for (let i = 0; i < 50 && sql(`select language from profiles where id='${me}'`) !== 'hi'; i++) await page.waitForTimeout(100);
  assert.equal(sql(`select language from profiles where id='${me}'`), 'hi');
  await page.click('button.li:has-text("भाषा")'); await page.click('.lang-sheet [data-lang=en]'); await page.waitForFunction(() => document.documentElement.lang === 'en');
});

test('settings: privacy and notification switches persist; consultation notifications follow the switch; other users cannot change them', async () => {
  const { page } = user, me = uid('zaid@example.com'), col = c => sql(`select ${c} from profiles where id='${me}'`);
  await go(page, '/settings'); await page.waitForSelector('#notifications label.switch');
  await page.uncheck('label.switch:has-text("Hide my name") input'); await page.waitForSelector('.toast');
  // the same "saved" message is not stacked any more, so wait for the second change to reach the database
  await page.uncheck('label.switch:has-text("Consultation updates") input');
  for (let i = 0; i < 50 && col('notify_consult') !== 'f'; i++) await page.waitForTimeout(100);
  assert.equal(col('default_anonymous'), 'f'); assert.equal(col('notify_consult'), 'f');
  assert.ok(await page.locator('label.switch.locked input').isDisabled(), 'important account notifications cannot be switched off');
  await page.reload(); await page.waitForSelector('#notifications label.switch');
  assert.equal(await page.isChecked('label.switch:has-text("Hide my name") input'), false);
  assert.equal(await page.isChecked('label.switch:has-text("Consultation updates") input'), false);
  assert.equal(await page.isChecked('label.switch:has-text("my question is answered") input'), true);
  const c0 = Number(sql(`select count(*) from notifications where user_id='${me}'`));
  sql(`insert into notifications(user_id,type,data) values ('${me}','consult','{}'),('${me}','system','{}')`);
  assert.equal(Number(sql(`select count(*) from notifications where user_id='${me}'`)), c0 + 1, 'only the account notification was created');
  await page.check('label.switch:has-text("Consultation updates") input'); await page.waitForFunction(() => document.querySelectorAll('.toast').length >= 1);
  await page.waitForTimeout(400); assert.equal(col('notify_consult'), 't');
  // someone else's profile: the update silently matches nothing (RLS), and photo paths must stay in the owner's folder
  const other = scholar.page, before = sql(`select notify_consult::text || default_anonymous::text || coalesce(avatar_path,'') from profiles where id='${me}'`);
  const r = await api(other, `/rest/v1/profiles?id=eq.${me}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ notify_consult: false, default_anonymous: true }) });
  assert.deepEqual(await r.json(), []);
  assert.equal(sql(`select notify_consult::text || default_anonymous::text || coalesce(avatar_path,'') from profiles where id='${me}'`), before);
  const sp = await api(other, `/rest/v1/profiles?id=eq.${SCH}`, { method: 'PATCH', body: JSON.stringify({ avatar_path: `${me}/avatar-1732600000000.webp` }) });
  assert.ok(sp.status >= 400, 'a photo path in another person\'s folder is refused');
});

test('settings: profile photo upload, private storage, change and remove', async () => {
  const { page } = user, me = uid('zaid@example.com');
  await go(page, '/settings'); await page.waitForSelector('#profile .photo-row input[type=file]', { state: 'attached' });
  await page.setInputFiles('#profile .photo-row input[type=file]', { name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('#profile .photo-row .avatar img');
  const p1 = sql(`select avatar_path from profiles where id='${me}'`);
  assert.match(p1, new RegExp(`^${me}/avatar-\\d+\\.(webp|jpg)$`));
  assert.equal(sql(`select count(*) from storage.objects where bucket_id='avatars' and name='${p1}'`), '1');
  // nobody else can read it, and nobody can upload into this person's folder
  const sig = await api(scholar.page, `/storage/v1/object/sign/avatars/${p1}`, { method: 'POST', body: JSON.stringify({ expiresIn: 60 }) });
  assert.ok(sig.status >= 400, 'another user cannot get a link to the photo');
  const up = await api(scholar.page, `/storage/v1/object/avatars/${me}/avatar-1.webp`, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: PNG });
  assert.ok(up.status >= 400, 'another user cannot upload into this folder');
  await page.setInputFiles('#profile .photo-row input[type=file]', { name: 'me2.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForFunction(old => document.querySelector('#profile .photo-row img') && !document.querySelector('#profile .photo-row[aria-busy=true]'), p1);
  await page.waitForTimeout(500);
  const p2 = sql(`select avatar_path from profiles where id='${me}'`);
  assert.notEqual(p2, p1); assert.equal(sql(`select count(*) from storage.objects where bucket_id='avatars' and owner='${me}'`), '1', 'the old photo file is removed');
  await go(page, '/profile'); await page.waitForSelector('.me-head .avatar img'); assert.doesNotMatch(await page.locator('.complete').innerText(), /Add a profile photo/);
  await go(page, '/settings'); await page.click('#profile button:has-text("Remove")'); await page.waitForSelector('#profile button:has-text("Upload photo")');
  assert.equal(sql(`select coalesce(avatar_path,'none') from profiles where id='${me}'`), 'none');
  assert.equal(sql(`select count(*) from storage.objects where bucket_id='avatars' and owner='${me}'`), '0');
  // keep one photo for the account-deletion test
  await page.setInputFiles('#profile .photo-row input[type=file]', { name: 'me.png', mimeType: 'image/png', buffer: PNG }); await page.waitForSelector('#profile .photo-row .avatar img');
});

test('scholar photo (migration 014): a verified scholar\'s photo is shown to signed-out visitors; a regular user\'s photo stays private', async () => {
  const sp = scholar.page, sid = SCH;
  await go(sp, '/settings'); await sp.waitForSelector('#profile .photo-row input[type=file]', { state: 'attached' });
  await sp.setInputFiles('#profile .photo-row input[type=file]', { name: 's.png', mimeType: 'image/png', buffer: PNG });
  await sp.waitForSelector('#profile .photo-row .avatar img');
  const sPath = sql(`select avatar_path from profiles where id='${sid}'`);
  assert.equal(sql(`select avatar_path from scholar_directory where id='${sid}'`), sPath, 'the directory carries the photo path');
  const { page } = visitor;
  await go(page, '/scholars'); await page.waitForSelector('.card.scholar .avatar img'); await shot(page, '28-scholars-photo');
  await go(page, `/scholar/${sid}`); await page.waitForSelector('.sp-head .avatar img');
  // the signed-out visitor cannot get a link to a regular user's photo
  const cfg = await page.evaluate(() => window.ASKDEEN), zp = sql(`select avatar_path from profiles where id='${uid('zaid@example.com')}'`);
  assert.ok(zp, 'the user still has a photo (previous test)');
  const anonSign = p => fetch(`${cfg.SUPABASE_URL}/storage/v1/object/sign/avatars/${p}`, { method: 'POST', headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 60 }) });
  assert.ok((await anonSign(zp)).status >= 400, 'a regular user\'s photo stays private');
  assert.equal((await anonSign(sPath)).status, 200, 'the scholar\'s current photo can be linked');
  await shot(page, '29-scholar-photo');
});

test('settings: password change needs the current password, a match and a letter + number', async () => {
  const { page } = user;
  await go(page, '/settings'); await page.waitForSelector('#cpw');
  const submit = () => page.click('#security form button[type=submit]'), err = () => page.locator('#security .err').innerText();
  await page.fill('#cpw', PW); await page.fill('#npw', 'abcdefgh'); await page.fill('#npw2', 'abcdefgh'); await submit(); assert.match(await err(), /one letter and one number/);
  await page.fill('#npw', 'NewPassw0rd!'); await page.fill('#npw2', 'NewPassw0rd?'); await submit(); assert.match(await err(), /do not match/);
  await page.fill('#cpw', 'wrong-pass1'); await page.fill('#npw2', 'NewPassw0rd!'); await submit(); await page.waitForFunction(() => /not correct/.test(document.querySelector('#security .err').textContent));
  await page.fill('#cpw', PW); await submit(); assert.match(await toastText(page), /Password changed/);
  assert.equal(await page.inputValue('#cpw'), ''); assert.equal(await page.inputValue('#npw'), '');
  // the new password works, the old one does not
  const v = await mk('en', 'pwcheck'); await go(v.page, '/login'); await v.page.fill('#em', 'zaid@example.com'); await v.page.fill('#pw', PW); await v.page.click('form button[type=submit]');
  await v.page.waitForSelector('.err:not(:empty)');
  await v.page.fill('#pw', 'NewPassw0rd!'); await v.page.click('form button[type=submit]'); await atHome(v.page); await v.ctx.close();
});

test('settings: email status + resend, download my data (no secrets), log out from all devices', async () => {
  const { page } = user, me = uid('zaid@example.com');
  await go(page, '/settings'); await page.waitForSelector('#security');
  assert.match(await page.locator('#security').innerText(), /Email not confirmed/);
  await page.click('#security button:has-text("Send confirmation email again")'); assert.match(await toastText(page), /Confirmation email sent/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#security button:has-text("Download my data")')]);
  const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  assert.equal(data.account.id, me); assert.equal(data.profile[0].display_name, 'Zaid Khan');
  assert.equal(data.questions.length, Number(sql(`select count(*) from questions where user_id='${me}'`)));
  assert.doesNotMatch(JSON.stringify(data), /access_token|refresh_token|password/i);
  const v = await mk('en', 'logoutall'); await go(v.page, '/login'); await v.page.fill('#em', 'zaid@example.com'); await v.page.fill('#pw', 'NewPassw0rd!'); await v.page.click('form button[type=submit]'); await atHome(v.page);
  await go(v.page, '/settings'); await v.page.click('button:has-text("Log out from all devices")'); await v.page.click('.sheet button.danger'); await atHome(v.page);
  assert.equal(await v.page.evaluate(() => localStorage.getItem('askdeen.session.v1')), null); await v.ctx.close();
});

test('premium: with no gateway configured the page says so and offers no buy button', async () => {
  const { page } = user; await go(page, '/premium'); await page.waitForSelector('.premium');
  await page.waitForSelector('.premium .notice.warn');          // "payments are not switched on" appears once the profile has loaded
  assert.equal(await page.locator('.premium button').count(), 0);
});

test('phone layout: no page scrolls sideways', async () => {
  const { page } = user;
  for (const p of ['/', '/explore', '/qa', '/q/' + qid, '/scholars', '/scholar/' + SCH, '/consult/' + SCH, '/reels', '/messages', '/consultations', '/profile', '/settings', '/premium', '/privacy', '/ask']) {
    await go(page, p); await page.waitForSelector('main > *'); await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${p} overflows sideways by ${over}px`);
  }
});

test('privacy page renders and the account can be deleted completely (bookings, threads and messages go with it)', async () => {
  const { page } = user; await go(page, '/privacy'); await page.waitForSelector('section.card'); assert.ok((await page.locator('section.card').count()) >= 9);
  await go(page, '/settings'); await page.waitForSelector('button.danger'); await page.click('button.danger');
  await page.fill('#delpw', 'wrong-pass1'); await page.click('.sheet button.danger'); await page.waitForFunction(() => /not correct/.test(document.querySelector('.sheet .err').textContent));
  assert.equal(sql(`select count(*) from auth.users where email='zaid@example.com'`), '1', 'a wrong password deletes nothing');
  const zid = uid('zaid@example.com');
  await page.fill('#delpw', 'NewPassw0rd!'); await page.click('.sheet button.danger'); await atHome(page);
  assert.equal(sql(`select count(*) from storage.objects where bucket_id='avatars' and owner='${zid}'`), '0', 'the profile photo file is deleted too');
  assert.equal(sql(`select count(*) from storage.objects where bucket_id='avatars' and owner='${SCH}'`), '1', 'the scholar\'s photo is not touched');
  assert.equal(sql(`select count(*) from auth.users where email='zaid@example.com'`), '0');
  assert.equal(sql(`select (select count(*) from questions) + (select count(*) from consultations) + (select count(*) from conversations) + (select count(*) from messages)`), '0');
  const v = await mk('en', 'relogin'); await go(v.page, '/login'); await v.page.fill('#em', 'zaid@example.com'); await v.page.fill('#pw', 'NewPassw0rd!'); await v.page.click('form button[type=submit]');
  await v.page.waitForSelector('.err:not(:empty)');
});

// ============================== admin two-step verification (015) ==============================
test('admin two-step verification: set up with an authenticator, made compulsory, then admin work needs the code', async () => {
  const ap = admin.page;
  await go(ap, '/settings'); await ap.waitForSelector('.mfa-sec button:has-text("Turn on")');
  await ap.click('.mfa-sec button:has-text("Turn on")'); await ap.waitForSelector('.mfa-secret');
  assert.ok(await ap.locator('img.mfa-qr').count() === 1, 'a QR code is shown');
  const secret = (await ap.locator('.mfa-secret').innerText()).trim();
  await ap.fill('#mfae', '000000'); await ap.click('.mfa-form button[type=submit]');
  await ap.waitForSelector('.mfa-form .err:not(:empty)'); assert.match(await ap.locator('.mfa-form .err').innerText(), /Wrong or expired/);
  await ap.fill('#mfae', totp(secret)); await ap.click('.mfa-form button[type=submit]');
  assert.match(await toastText(ap), /Two-step verification is on/); await ap.waitForSelector('.mfa-sec .tag:has-text("On")');
  // this session used the code: the requirement can be switched on now
  await go(ap, '/admin?tab=settings'); const mfa = ap.locator('.card:has-text("admin.mfa_required")'); await mfa.waitFor();
  await mfa.locator('select').selectOption('true'); await mfa.locator('button:has-text("Save")').click(); assert.match(await toastText(ap), /Saved/);
  assert.equal(sql(`select value from app_settings where key='admin.mfa_required'`), 'true');

  // a new sign-in: the password alone is not enough for admin work
  const fresh = await mk('en', 'admin2fa'); const p = fresh.page;
  await go(p, '/login?next=/%5Cevil.example'); await p.fill('#em', 'boss@example.com'); await p.fill('#pw', PW); await p.click('form button[type=submit]');   // another site as the page to return to: ignored
  await p.waitForSelector('#mfac'); assert.equal(await p.locator('a:has-text("Later")').getAttribute('href'), '/');
  await p.click('a:has-text("Later")'); await atHome(p);
  const denied = await api(p, '/rest/v1/rpc/admin_stats', { method: 'POST', body: '{}' });
  assert.ok(denied.status >= 400 && /FORBIDDEN/.test(await denied.text()), 'the database refuses admin work without the code');
  await go(p, '/admin'); await p.waitForSelector('#mfaa'); assert.equal(await p.locator('.kpis').count(), 0);
  await p.fill('#mfaa', totp(secret)); await p.click('.mfa-form button[type=submit]');
  await p.waitForSelector('.kpis .kpi');
  assert.equal((await api(p, '/rest/v1/rpc/admin_stats', { method: 'POST', body: '{}' })).status, 200);
  // sign-in with the code straight away
  const third = await mk('en', 'admin2fa-b'); const q = third.page;
  await go(q, '/login?next=/admin'); await q.fill('#em', 'boss@example.com'); await q.fill('#pw', PW); await q.click('form button[type=submit]');
  await q.fill('#mfac', totp(secret)); await q.click('.mfa-form button[type=submit]'); await q.waitForSelector('.kpis .kpi');
  // switch the requirement off again (an aal2 session) so the following checks run as before
  await go(q, '/admin?tab=settings'); const m2 = q.locator('.card:has-text("admin.mfa_required")'); await m2.waitFor();
  await m2.locator('select').selectOption('false'); await m2.locator('button:has-text("Save")').click(); assert.match(await toastText(q), /Saved/);
  assert.equal(sql(`select value from app_settings where key='admin.mfa_required'`), 'false');
  await fresh.ctx?.close?.(); await third.ctx?.close?.();
});

test('scholar lists: a chip or search used before the list arrived is kept and applied (no error, no false "none")', async () => {
  const { ctx, page } = await mk('en', 'early');
  await page.route(/\/rest\/v1\/scholar_directory/, async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); });
  await go(page, '/scholars'); await page.waitForSelector('.chips .chip:nth-child(2)');
  await page.click('.chips .chip:nth-child(2)'); await page.fill('input[type=search]', 'zzzz-nobody');
  assert.equal(await page.locator('.chips .chip:nth-child(2)').getAttribute('aria-pressed'), 'true');
  await page.waitForSelector('.empty', { timeout: 8000 });   // the list arrived and the search was applied to it
  assert.equal(await page.inputValue('input[type=search]'), 'zzzz-nobody');
  await go(page, '/ulama'); await page.waitForSelector('input[type=search]');
  await page.fill('input[type=search]', 'zzzz'); await page.waitForTimeout(400);
  assert.equal(await page.locator('.ul-list .empty').count(), 0, 'no "no scholars" while the list is still loading');
  await page.waitForSelector('.ul-list .empty, .ul-list .card', { timeout: 8000 });
  await ctx.close();
});

test('no uncaught JavaScript errors happened in any flow', () => { assert.deepEqual(errors, []); });
