// The article library in the browser: Learn -> category -> topic -> article; search, levels, languages; the reading tools
// (text size, light / dark, listen, bookmark, share, progress); every category, topic and article opens; the numbers of
// migration 028 ("Popular", "Most read") - and the site without them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { startStack, sql } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const LIST = JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/articles/index.json.gz', import.meta.url))));
let stack, browser; const errors = [];
const device = async ({ width = 390, lang = 'en', init = null } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  await ctx.addInitScript(l => { try { if (!localStorage.getItem('askdeen.lang')) localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(stack.url)) errors.push(r.status() + ' ' + r.url()); });
  return { ctx, page };
};
const until = async (fn, ok, ms = 9000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (ok(v)) return v; await new Promise(r => setTimeout(r, 100)); } return v; };
const titles = (page, sel) => page.$$eval(sel + ' .lb-card h3', x => x.map(e => e.textContent));

before(async () => { stack = await startStack(); browser = await chromium.launch({ channel: 'chromium' }); });
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('LB1: Learn -> category -> article; levels, search and the reading language work', async () => {
  const { ctx, page } = await device();
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.lb-learn .lb-sect');
  assert.equal(await page.locator('.lb-learn .lb-sect').count(), 8, 'the eight categories');
  // each is a strip after the owner's picture, with a real name and number that stay inside it
  const strips = await page.evaluate(() => Promise.all([...document.querySelectorAll('.lb-learn .lb-pix')].map(async a => { const i = a.querySelector('img'), q = a.getBoundingClientRect(), s = a.querySelector('span').getBoundingClientRect(); i.loading = 'eager'; await i.decode(); return [i.naturalWidth, !!a.querySelector('b').textContent, /\d/.test(a.querySelector('small').textContent), s.top >= q.top && s.bottom <= q.bottom && s.right < q.right, !!a.querySelector('.go svg')]; })));
  assert.deepEqual(strips, Array(8).fill([981, true, true, true, true]));
  // search in every article, also in Hindi and Roman Hindi words
  for (const [q, s] of [['zakat', 'zakat'], ['रोज़ा', 'roza'], ['qarz', 'loans']]) {
    await page.fill('.lb-learn input[type=search]', q);
    await until(() => page.$$eval('.lb-learn .lb-card', x => x.map(e => e.dataset.s)), x => x.includes(s) && x.length < 40);
    assert.ok((await page.$$eval('.lb-learn .lb-card', x => x.map(e => e.dataset.s))).includes(s), q);
  }
  await page.fill('.lb-learn input[type=search]', 'qqqqzz'); await page.waitForFunction(() => /qqqqzz/.test(document.querySelector('.lb-learn')?.textContent));
  await page.fill('.lb-learn input[type=search]', ''); await page.waitForSelector('.lb-sect:visible');
  await page.click('.lb-sect[href="/c/health-wellness"]'); await page.waitForSelector('.lb-grid .lb-card');
  assert.equal(await page.locator('.lb-grid .lb-card').count(), 10); assert.match(await page.textContent('.cat-by'), /CC BY 2\.0/);
  const imgs = await page.$$eval('.lb-grid .lb-card img', x => x.map(e => e.getAttribute('src'))); assert.equal(new Set(imgs).size, imgs.length, 'a different photo on every card');
  // levels: the number on the button is the number of articles
  for (const l of [1, 2, 3, 0]) {
    const b = page.locator('.lb-levels .chip').nth(l), n = Number(await b.locator('small').textContent()); await b.click();
    assert.equal(await page.locator('.lb-grid .lb-card').count(), n, 'level ' + l);
  }
  await page.click('.lb-langs [data-l=ro]');
  assert.ok((await titles(page, '.lb-grid')).includes(LIST.find(a => a.s === 'diet').t.ro), 'Roman Hindi titles');
  await page.click('.lb-grid .lb-card[data-s=diet] .btn'); await page.waitForSelector('.rd h1');
  assert.equal(new URL(page.url()).pathname, '/articles/diet'); assert.equal(await page.textContent('.rd h1'), LIST.find(a => a.s === 'diet').t.ro, 'the article opens in the chosen language');
  await page.click('.rd .lb-langs [data-l=hi]'); assert.equal(await page.textContent('.rd h1'), LIST.find(a => a.s === 'diet').t.hi);
  assert.ok(!/(^|\s)(null|undefined|NaN)(\s|$)/.test(await page.evaluate(() => document.querySelector('.rd-page').innerText)));
  await ctx.close();
});

test('LB2: text size, light / dark, bookmark, share, progress and "continue reading" - kept for the next visit', async () => {
  const { ctx, page } = await device({ init: () => { navigator.share = async d => { window.shared = d; }; } });
  await page.goto(stack.url + '/articles/namaz'); await page.waitForSelector('.rd-body p');
  const px = () => page.$eval('.rd-body > p[data-i="0"], .rd-body p[data-i]', e => parseFloat(getComputedStyle(e).fontSize)), h2 = () => page.$eval('.rd-body h2', e => parseFloat(getComputedStyle(e).fontSize));
  const base = await px(), head = await h2(); assert.equal(await page.locator('[data-t=reset]').isDisabled(), true);
  await page.click('[data-t=inc]'); await page.click('[data-t=inc]'); assert.ok(await px() > base * 1.15 && await h2() > head * 1.1, 'the whole article grows');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.reload(); await page.waitForSelector('.rd-body p'); assert.ok(await px() > base * 1.15, 'kept');
  await page.click('[data-t=reset]'); assert.equal(await px(), base); await page.click('[data-t=dec]'); assert.ok(await px() < base); await page.click('[data-t=reset]');
  const bg = () => page.$eval('.rd', e => { let x = e, c; do { c = getComputedStyle(x).backgroundColor; x = x.parentElement; } while (x && /rgba\(.*, 0\)|transparent/.test(c)); return c; });
  await page.click('[data-t=dark]'); assert.equal(await page.evaluate(() => document.body.classList.contains('qn-night')), true); assert.equal(await page.getAttribute('[data-t=dark]', 'aria-pressed'), 'true'); const night = await bg();
  await page.click('[data-t=light]'); assert.equal(await page.evaluate(() => document.body.classList.contains('qn-day')), true); assert.notEqual(await bg(), night);
  await page.click('.rd-tools .lb-mark'); assert.equal(await page.getAttribute('.rd-tools .lb-mark', 'aria-pressed'), 'true');
  await page.click('[data-t=share]'); assert.equal(await page.evaluate(() => window.shared.url), stack.url + '/articles/namaz');
  assert.match(await page.textContent('.rd-meta'), /\d+ min/);
  // the line at the top follows the reading; the place is kept
  await page.evaluate(() => scrollTo(0, document.querySelector('.rd-body').offsetHeight * .5)); await until(() => page.getAttribute('.rd-bar', 'aria-valuenow'), v => +v > 25);
  const p = Number(await page.getAttribute('.rd-bar', 'aria-valuenow')); assert.ok(p > 25 && p < 90, String(p));
  await page.click('.bottomnav a[href="/learn"]'); await page.waitForSelector('.lb-learn .lb-strip');
  const go = page.locator('.lb-learn .lb-strip').first(); assert.equal(await go.locator('.lb-card').first().getAttribute('data-s'), 'namaz', 'continue reading');
  assert.equal(await page.locator('.lb-learn .lb-strip').nth(1).locator('.lb-card').first().getAttribute('data-s'), 'namaz', 'bookmarked');
  await go.locator('.btn').first().click(); await page.waitForSelector('.rd-back'); await page.click('.rd-back'); await until(() => page.evaluate(() => scrollY), y => y > 800); assert.ok(await page.evaluate(() => scrollY) > 800, 'back to the place');
  // previous / next, related articles, the photographers
  const next = await page.getAttribute('.rd-step.next', 'href'); await page.click('.rd-step.next'); await page.waitForFunction(h => location.pathname === h && document.querySelector('.rd h1'), next); assert.equal(await page.evaluate(() => scrollY < 200), true, 'a new article starts at its top');
  assert.equal(await page.getAttribute('.rd-step.prev', 'href'), '/articles/namaz'); assert.ok(await page.locator('.rd-after .lb-grid .lb-card').count() >= 3); assert.ok(await page.locator('.rd-credits li').count() === 3);
  await ctx.close();
});

test('LB3: "Listen" reads the article aloud part by part, pauses, changes speed and stops; without a voice it says so', async () => {
  const voices = `(() => { const said = window.said = []; let cur = null;
    class U { constructor(t) { this.text = t; } } window.SpeechSynthesisUtterance = U;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => window.noVoice ? [] : [{ lang: 'en-US' }, { lang: 'en-IN', name: 'E' }, { lang: 'hi-IN', name: 'H' }], addEventListener() {}, removeEventListener() {},
      speak(u) { cur = u; said.push([u.lang, u.rate, u.text]); }, cancel() { cur = null; } } }); window.spoken = () => { const u = cur; cur = null; u?.onend?.(); }; })()`;
  const { ctx, page } = await device({ init: voices });
  await page.goto(stack.url + '/articles/budgeting'); await page.waitForSelector('.rd-body p'); const a = LIST.find(x => x.s === 'budgeting');
  await page.click('[data-t=listen]'); await page.waitForFunction(() => window.said.length === 1);
  assert.deepEqual((await page.evaluate(() => window.said[0])).slice(0, 2), ['en-IN', 1]); assert.ok(a.t.en.startsWith((await page.evaluate(() => window.said[0][2])).replace(/[:.]$/, '')), 'the title first');
  for (let i = 0; i < 6; i++) await page.evaluate(() => window.spoken()); assert.equal(await page.locator('.rd-now').count(), 1, 'the part being read is marked');
  await page.click('[data-t=speed]'); assert.equal(await page.evaluate(() => window.said.at(-1)[1]), 1.25);
  const n = await page.evaluate(() => window.said.length); await page.click('[data-t=listen]'); await page.evaluate(() => window.spoken()); assert.equal(await page.evaluate(() => window.said.length), n, 'paused');
  await page.click('[data-t=listen]'); assert.equal(await page.evaluate(k => window.said.length === k + 1 && window.said.at(-1)[2] === window.said.at(-2)[2], n), true, 'goes on at the same sentence');
  await page.click('[data-t=stop]'); assert.equal(await page.locator('.rd-now').count(), 0); assert.equal(await page.locator('[data-t=stop]').isVisible(), false);
  await page.click('.rd .lb-langs [data-l=ro]'); await page.click('[data-t=listen]'); await page.waitForFunction(k => window.said.length > k + 1, n); assert.equal(await page.evaluate(() => window.said.at(-1)[0]), 'hi-IN', 'Roman Hindi is read by a Hindi voice from the Hindi text'); await page.click('[data-t=stop]');
  await page.evaluate(() => { window.noVoice = true; }); await page.click('[data-t=listen]'); await page.waitForSelector('.toast', { timeout: 6000 }); assert.equal(await page.locator('[data-t=stop]').isVisible(), false);
  await ctx.close();
});

test('LB4: every category, every topic and every article opens on a small phone, in all three languages, without errors', async () => {
  const tree = JSON.parse(sql(`select json_agg(json_build_object('g', g.slug, 'c', c.slug) order by g.sort_order, c.sort_order) from categories c join categories g on g.id = c.parent_id where c.active`));
  const { ctx, page } = await device({ width: 360 });
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.lb-learn .lb-sect');
  const go = p => page.evaluate(x => { history.pushState(null, '', x); dispatchEvent(new PopStateEvent('popstate')); }, p);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), bad = [];
  for (const g of [...new Set(tree.map(x => x.g))]) {
    await go('/c/' + g); const want = LIST.filter(a => tree.some(x => x.g === g && x.c === a.c)).length;
    const n = await until(() => page.evaluate(k => (document.querySelector('.cat-ph')?.getAttribute('src')?.endsWith(k + '.webp') ? document.querySelectorAll('.lb-grid .lb-card').length : 0), 'group-' + g), v => v === want); if (n !== want || await wide() > 0) bad.push(`${g}: ${n} of ${want}`);
  }
  for (const { g, c } of tree) {
    await go(`/c/${g}/${c}`); const ok = await until(() => page.evaluate(k => document.querySelector('.cat-ph')?.getAttribute('src') === `/img/articles/cat-${k}.webp` && !!document.querySelector('.lb-sec .lb-grid .lb-card') && document.querySelector('.lb-intro')?.textContent.length > 20, c), v => v);
    if (!ok || await wide() > 0) bad.push(`${g}/${c}`);
  }
  for (const a of LIST) {
    await go('/articles/' + a.s);
    for (const l of ['hi', 'ro', 'en']) {
      await until(() => page.evaluate(s => document.querySelector('.rd')?.dataset.slug === s && !!document.querySelector('.rd h1'), a.s), v => v); await page.click(`.rd .lb-langs [data-l=${l}]`);
      const r = await page.evaluate(() => ({ t: document.querySelector('.rd h1').textContent, w: document.documentElement.scrollWidth - innerWidth, keys: document.querySelectorAll('.rd-keys li').length, pics: document.querySelectorAll('.rd-pic img').length, odd: /(^|\s)(null|undefined|NaN|\[object)/.test(document.querySelector('.rd-page').innerText) }));
      if (r.t !== a.t[l] || r.w > 0 || r.keys < 4 || r.pics !== 2 || r.odd) bad.push(`${a.s} ${l} ${JSON.stringify(r)}`);
    }
  }
  assert.deepEqual(bad, []); assert.deepEqual(errors, []);
  await ctx.close();
});

test('LB5: "Popular" and "Most read" come from real reads only; before migration 028 they are not shown and nothing breaks', async () => {
  sql('truncate library_reads');
  const a = await device(); await a.page.goto(stack.url + '/c/wealth-finance'); await a.page.waitForSelector('.lb-grid .lb-card'); await a.page.waitForTimeout(500);
  const heads = p => p.$$eval('.lb-sec .lb-h h2', x => x.map(e => e.textContent)); assert.ok(!(await heads(a.page)).includes('Most read articles'), 'nobody has read yet');
  await a.page.goto(stack.url + '/articles/saving'); await a.page.waitForSelector('.rd h1'); assert.equal(await until(() => sql(`select coalesce(sum(reads), 0) from library_reads where slug = 'saving'`), v => v === '1'), '1');
  await a.page.reload(); await a.page.waitForSelector('.rd h1'); await a.page.waitForTimeout(400); assert.equal(sql(`select reads from library_reads where slug = 'saving'`), '1', 'counted once a day on a device');
  await a.page.goto(stack.url + '/c/wealth-finance'); const h = await until(() => heads(a.page), x => x.includes('Most read articles')); assert.ok(h.includes('Most read articles') && h.some(x => /Popular/.test(x)), h.join());
  await a.ctx.close();
  // the database without 028: both functions answer 404
  const b = await device(); let asked = 0; const skip = errors.length;
  await b.page.route(/\/rest\/v1\/rpc\/library_/, r => { asked++; r.fulfill({ status: 404, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":"PGRST202","message":"Could not find the function"}' }); });
  await b.page.goto(stack.url + '/c/wealth-finance'); await b.page.waitForSelector('.lb-grid .lb-card'); await until(() => asked, n => n > 0);
  await b.page.goto(stack.url + '/articles/saving'); await b.page.waitForSelector('.rd h1'); await b.page.goto(stack.url + '/learn'); await b.page.waitForSelector('.lb-learn .lb-sect'); await b.page.waitForTimeout(400);
  assert.equal(asked, 1, 'asked once, then not again that day'); assert.ok(!(await heads(b.page)).some(x => /Popular|Most read/.test(x))); assert.equal(errors.length, skip);
  await b.ctx.close();
});

test('LB6: Home shows the newest articles, the same as Learn; "See All" goes to the library; without the list the section is gone', async () => {
  const { ctx, page } = await device({ lang: 'hi' });
  await page.goto(stack.url + '/'); await page.waitForSelector('.lb-home'); await page.locator('.lb-home').scrollIntoViewIfNeeded(); await page.waitForSelector('.lb-home .lb-card');
  const slugs = sel => page.$$eval(sel + ' .lb-card', x => x.map(e => e.dataset.s)), home = await slugs('.lb-home');
  assert.equal(home.length, 10); assert.equal(await page.locator('.lb-home h2').innerText(), 'नए लेख');
  assert.equal((await titles(page, '.lb-home'))[0], LIST.find(a => a.s === home[0]).t.hi, 'in the language of the app');
  assert.equal(await page.locator('.art-empty').count(), 0, 'no "no articles yet"'); assert.equal(await page.locator('.art-sec h2').count(), 0, 'articles by scholars: only when there are some');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing wider than the phone');
  await page.click('.lb-home .h8-all'); await page.waitForURL('**/learn#library'); await page.waitForSelector('.lb-learn .lb-sect');
  const top = await until(() => page.evaluate(() => Math.round(document.querySelector('#library').getBoundingClientRect().top)), v => v >= 0 && v < 200); assert.ok(top >= 0 && top < 200, 'the library is in view: ' + top);
  assert.deepEqual(await page.evaluate(() => [...[...document.querySelectorAll('.lb-learn .lb-h')].find(e => /नए लेख/.test(e.textContent)).nextElementSibling.querySelectorAll('.lb-card')].map(e => e.dataset.s)), home);
  await page.goto(stack.url + '/'); await page.waitForSelector('.lb-home'); await page.locator('.lb-home').scrollIntoViewIfNeeded();
  await page.click('.lb-home .lb-card .btn'); await page.waitForSelector('.rd h1'); assert.equal(new URL(page.url()).pathname, '/articles/' + home[0]);
  await page.route('**/data/articles/index.json.gz', r => r.abort());
  await page.goto(stack.url + '/'); await page.waitForSelector('.h8-tool'); await page.locator('.h8-tools').scrollIntoViewIfNeeded(); await page.waitForSelector('.lb-home', { state: 'detached' });
  await ctx.close();
});

test('LB7: the app\'s own ad: marked, at the end of an article and in the gallery, nowhere on Home or in the Quran; not in the Play Store app while it leads outside the store', async () => {
  const { ctx, page } = await device({ lang: 'hi' });
  for (const p of ['/articles/saving', '/wallpapers']) {
    await page.goto(stack.url + p); const ad = page.locator('.adcard'); await ad.waitFor(); assert.equal(await ad.count(), 1); await ad.scrollIntoViewIfNeeded();
    assert.equal(await ad.locator('small').innerText(), 'विज्ञापन'); assert.match(await ad.getAttribute('rel'), /sponsored/); assert.match(await ad.getAttribute('href'), /^https:\/\//);
    assert.ok(await until(() => ad.locator('img').evaluate(i => i.naturalWidth), n => n > 0), 'its picture'); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  for (const [p, sel] of [['/', '.lb-home'], ['/quran', '.mq'], ['/dua', 'h1']]) { await page.goto(stack.url + p); await page.waitForSelector(sel); assert.equal(await page.locator('.adcard').count(), 0, p); }
  await page.goto(stack.url + '/?source=play'); await page.waitForSelector('.h8-tool'); await page.goto(stack.url + '/articles/saving'); await page.waitForSelector('.rd-after'); assert.equal(await page.locator('.adcard').count(), 0, 'in the Play Store app');
  await ctx.close();
});

test('LB8: articles on glass: a look of its own for each, the words that matter on pills, the photo stays clear, nothing overlaps or runs out of its card', async () => {
  const seen = new Set(), look = () => {
    const box = e => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1, bad = [];
    for (const c of document.querySelectorAll('.lb-sec .lb-grid .lb-card')) {
      const r = box(c), pic = box(c.querySelector('.lb-pic')), s = c.dataset.s, parts = ['.lb-cat', 'h3', 'p', '.lb-f'].map(x => box(c.querySelector(x)));
      for (const p of parts) { if (hit(p, pic)) bad.push(s + ' something on the photo'); if (p.left < r.left - 1 || p.right > r.right + 1 || p.bottom > r.bottom + 1) bad.push(s + ' outside the card'); }
      for (let i = 1; i < parts.length; i++) if (hit(parts[i - 1], parts[i])) bad.push(s + ' overlap ' + i);
      for (const k of c.querySelectorAll('.hl')) for (const q of k.getClientRects()) if (q.right > r.right - 5 || q.left < r.left + 5) bad.push(s + ' pill ' + k.textContent);
      for (const k of c.querySelectorAll('.lb-f>*')) for (const m of c.querySelectorAll('.lb-f>*')) if (k !== m && hit(box(k), box(m))) bad.push(s + ' foot');
      const leaf = getComputedStyle(c.querySelector('.lb-b'), '::before'), b = box(c.querySelector('.lb-b')); if (parseFloat(leaf.top) + parseFloat(leaf.height) > parts[1].top - b.top + 6) bad.push(s + ' leaf on the title'); const w = 8 + parseFloat(leaf.width) - 4; if (document.documentElement.dir === 'rtl' ? parts[0].left < b.left + w : parts[0].right > b.right - w) bad.push(s + ' leaf on the topic');
    }
    return { bad, wide: document.documentElement.scrollWidth - innerWidth, looks: [...document.querySelectorAll('.lb-sec .lb-grid .lb-card')].map(c => [...c.classList].filter(x => /^(gl|a)-/.test(x)).join(' ') + ' ' + [...c.querySelectorAll('h3 .hl')].map(k => [...k.classList].find(x => x.startsWith('c-'))).join(' ')) };
  };
  for (const [width, lang, read, fs] of [[320, 'hi', 'hi', 1.3], [390, 'en', 'en', 1], [390, 'ur', 'ro', 1], [820, 'hi', 'hi', 1], [1280, 'ta', 'en', 1]]) {
    const { ctx, page } = await device({ width, lang, init: `localStorage.setItem('alfrzo.read.lang', JSON.stringify('${read}'))` });
    for (const g of width === 390 && lang === 'en' ? ['islamic-spirituality', 'health-wellness', 'wealth-finance', 'career-education', 'family-life', 'personal-development', 'knowledge-learning', 'lifestyle-daily-life'] : ['islamic-spirituality', 'family-life']) {
      await page.goto(stack.url + '/c/' + g); await page.waitForSelector('.lb-grid .lb-card'); await page.evaluate(n => document.documentElement.style.setProperty('--fs', n), fs); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
      const x = await page.evaluate(look); assert.deepEqual(x.bad, [], `${g} ${width} ${lang}`); assert.ok(x.wide <= 0, `${g} ${width}: ${x.wide} px too wide`); assert.ok(new Set(x.looks).size > x.looks.length * 0.8, g + ': different colours');
    }
    await ctx.close();
  }
  const { ctx, page } = await device({ lang: 'hi' });
  await page.goto(stack.url + '/c/family-life/family'); await page.waitForSelector('.lb-card.wide');
  // the words are still one text, for the search, the screen reader and the voice
  const a = LIST.find(y => y.s === 'family'), card = page.locator('.lb-card.wide'); assert.equal(await card.locator('h3').textContent(), a.t.hi); assert.equal(await card.locator('p').textContent(), a.x.hi);
  assert.deepEqual(await card.locator('h3 .hl').allTextContents(), ['छोटी आदतें', 'बड़ा असर']); assert.deepEqual(await card.locator('p .hl').allTextContents(), ['दस्तरख़्वान', 'इंसाफ़', 'साझा घर', 'अलग घर', 'मदद']);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.lb-card.wide .hl')].every(e => getComputedStyle(e).backgroundImage.includes('gradient'))));
  await card.locator('.btn').click(); await page.waitForSelector('.rd h1'); assert.equal(await page.textContent('.rd h1'), a.t.hi); assert.equal(await page.textContent('.rd-head .rd-intro'), a.x.hi); assert.equal(await page.locator('.rd-head .hl').count(), 7);
  const first = await page.getAttribute('.rd-head', 'class'); await page.reload(); await page.waitForSelector('.rd h1'); assert.equal(await page.getAttribute('.rd-head', 'class'), first, 'the same look every time'); seen.add(first);
  await page.goto(stack.url + '/articles/quran'); await page.waitForSelector('.rd h1'); assert.notEqual(await page.getAttribute('.rd-head', 'class'), first, 'another article, other colours');
  for (const f of ['leaf-a', 'leaf-b', 'book-open']) assert.equal((await page.request.get(`${stack.url}/img/look/${f}.webp`)).status(), 200, f);
  await ctx.close();
});

test('LB9: wallpapers on glass in many colours: the name stands below the photo, never on it', async () => {
  for (const [width, lang, fs] of [[320, 'ta', 1.3], [390, 'hi', 1], [820, 'ur', 1], [1280, 'en', 1]]) {
    const { ctx, page } = await device({ width, lang });
    for (const p of ['/wallpapers', '/wallpapers/c/makkah', '/wallpapers/c/quran', '/wallpapers/c/mosques']) {
      await page.goto(stack.url + p); await page.waitForSelector('.wpg-card:not(.wpg-skel)'); await page.evaluate(n => document.documentElement.style.setProperty('--fs', n), fs); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
      const x = await page.evaluate(() => {
        const bad = [], box = e => e.getBoundingClientRect();
        for (const [card, pic, text] of [['.wpg-card:not(.wpg-skel)', '.wpg-img', '.wpg-cap'], ['.wpg-cat', 'img', '.wpg-cat-t'], ['.wpg-hero', 'img', '.wpg-hero-t']]) for (const c of document.querySelectorAll(card)) { const t = c.querySelector(text); if (!t || !t.offsetHeight) continue; const i = box(c.querySelector(pic)), b = box(t), r = box(c); if (i.height < 60) bad.push('no photo ' + t.textContent); if (b.top < i.bottom - 1) bad.push('on the photo: ' + t.textContent); if (b.bottom > r.bottom + 1 || t.scrollWidth > t.clientWidth + 1) bad.push('cut off: ' + t.textContent); }
        return { bad, wide: document.documentElement.scrollWidth - innerWidth, looks: new Set([...document.querySelectorAll('.glass')].map(c => [...c.classList].filter(y => /^(gl|a)-/.test(y)).join(' '))).size };
      });
      assert.deepEqual(x.bad, [], `${p} ${width} ${lang}`); assert.ok(x.wide <= 0, `${p} ${width}: ${x.wide}`); assert.ok(x.looks >= (p === '/wallpapers' ? 15 : 3), `${p}: ${x.looks} looks`);
    }
    await ctx.close();
  }
  // the maker: a sheet of glass as a design, more colours, and the size of a tablet
  const { ctx, page } = await device({ lang: 'hi' }); await page.goto(stack.url + '/wallpapers/make'); await page.waitForSelector('canvas.wp-canvas[data-state]');
  const mid = () => page.locator('canvas.wp-canvas').evaluate(c => [c.width, c.height, ...c.getContext('2d').getImageData(c.width / 2, c.height * 0.4, 1, 1).data.slice(0, 3)]);
  await page.click('.chip[data-v=glass]'); await page.click('.chip[data-v=tablet]'); const seen = new Set();
  for (const p of ['night', 'sky', 'emerald', 'ivory', 'sea', 'violet', 'rose', 'sunrise']) { await page.click(`.chip[data-k=palette][data-v=${p}]`); const [w, h, ...rgb] = await mid(); assert.deepEqual([w, h], [1536, 2048]); assert.ok(Math.min(...rgb) > 150, `${p}: light glass ${rgb}`); seen.add(rgb.join()); }
  assert.equal(seen.size, 8, 'each in its own colours'); assert.deepEqual(errors.splice(0), []); await ctx.close();
});

