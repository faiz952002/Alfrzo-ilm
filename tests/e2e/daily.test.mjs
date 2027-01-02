// Daily features: /daily, /prayer, /calendar, /tasbeeh (pages/daily.js, pages/tasbeeh.js) and the Home strip.
// Everything runs on the device; the browser clock is fixed so the expected times and dates are exact.
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startStack, sql } from './harness.mjs';
import { NULL_PARTS, nullProblems } from './nullparts.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser; const errors = [];
before(async () => { stack = await startStack(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

// 2026-12-09 10:00 in India (Dhuhr 11:37 IST at Dhanbad, Karachi/Hanafi)
const NOW = new Date('2026-12-09T04:30:00Z');
// before(page): what must be in place before the page opens. An answer for another site set later can be passed over: the
// site's service worker takes the page over at that moment, and the request goes to the real site
const open = async (lang, path, extra = {}, before = null) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata', ...extra });
  await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', e => errors.push(`${lang} ${path}: ${e.message}`));
  await before?.(page);
  await page.goto(stack.url + path); await page.waitForSelector('h1');
  return { ctx, page };
};
const text = page => page.locator('#root').innerText();
const SHOTS = process.env.SHOTS || '';
// fullPage = false for very long pages (al-Baqarah with a translation is too tall for one full-page picture)
const shot = async (page, name, fullPage = true) => { if (SHOTS) { const fs = await import('node:fs'); fs.mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); } };

test('T1: tasbeeh counts, keeps the count after a reload, phrases and target; the hub shows today\'s total', async () => {
  const { ctx, page } = await open('en', '/tasbeeh');
  assert.equal(await page.locator('h1').innerText(), 'Tasbeeh');
  assert.equal(await page.locator('.tb-ar').innerText(), 'سُبْحَانَ ٱللَّٰهِ');
  for (let i = 0; i < 33; i++) await page.click('.tb-btn');
  assert.equal(await page.locator('.tb-num').innerText(), '33');
  await page.waitForSelector('text=MashaAllah! 33 completed');
  await page.reload(); await page.waitForSelector('.tb-num');
  assert.equal(await page.locator('.tb-num').innerText(), '33');
  await page.click('.chip[data-k="hamd"]');
  assert.equal(await page.locator('.tb-ar').innerText(), 'ٱلْحَمْدُ لِلَّٰهِ');
  assert.equal(await page.locator('.tb-num').innerText(), '0');
  await page.click('.chip[data-n="99"]'); assert.equal(await page.locator('.tb-of').innerText(), '/ 99');
  for (let i = 0; i < 7; i++) await page.click('.tb-btn');
  assert.match(await text(page), /Today in total: 40 \/ 100/);
  page.once('dialog', d => d.accept()); await page.click('button:has-text("Reset")');
  assert.equal(await page.locator('.tb-num').innerText(), '0');
  assert.match(await text(page), /Today in total: 40 \/ 100/, 'reset clears the counter, not the day\'s total');

  await page.goto(stack.url + '/daily'); await page.waitForSelector('.dy-links a'); await page.waitForSelector('h1:has-text("Daily")');
  assert.match(await text(page), /40 \/ 100 · Today in total/);
  await ctx.close();
});

test('T1b: tasbeeh device: the LCD shows the count, the small button resets, the chosen look is kept', async () => {
  const { ctx, page } = await open('en', '/tasbeeh');
  for (let i = 0; i < 12; i++) await page.click('.tb-btn');
  assert.equal(await page.locator('.tb-num').innerText(), '12');
  // the two lit digits on the LCD are 1 and 2 (segments b,c and a,b,g,e,d)
  const lit = await page.locator('.tbd-digit').evaluateAll(gs => gs.map(g => [...g.querySelectorAll('rect.on')].map(r => r.dataset.s).sort().join('')));
  assert.deepEqual(lit, ['', '', 'bc', 'abdeg']);
  await page.click('button[aria-label="Change look"]');
  await page.click('.tb-sw[data-skin="clay"]');
  assert.equal(await page.locator('.tbd-body').getAttribute('fill'), 'url(#d-sk-clay)');
  page.once('dialog', d => d.accept()); await page.click('.tb-reset');
  assert.equal(await page.locator('.tb-num').innerText(), '0');
  await page.reload(); await page.waitForSelector('.tbd-body');
  assert.equal(await page.locator('.tbd-body').getAttribute('fill'), 'url(#d-sk-clay)');
  await ctx.close();
});

test('T2: prayer times for a chosen city (Hindi and English), method and Asr change the times, next prayer marked', async () => {
  const { ctx, page } = await open('en', '/prayer');
  assert.match(await text(page), /Choose your city or share your location/);
  await page.selectOption('.dy-place select', 'Dhanbad');
  await page.waitForSelector('.dy-times');
  const times = async () => Object.fromEntries(await page.locator('.dy-times li').evaluateAll(ls => ls.map(l => [l.dataset.p, l.querySelector('b').textContent])));
  const hanafi = await times();
  // the same as tests/daily.test.mjs D1 (UTC 23:25 00:45 06:07 09:52 11:28 12:48) in Indian time (+5:30)
  assert.deepEqual(Object.values(hanafi).map(s => s.replace(/\s/g, ' ').toLowerCase()),
    ['4:55 am', '6:15 am', '11:37 am', '3:22 pm', '4:58 pm', '6:18 pm']);
  assert.equal(await page.locator('.dy-times li.next').getAttribute('data-p'), 'dhuhr');
  assert.match(await page.locator('.dy-next').innerText(), /Dhuhr · 11:37\s?am/i);
  assert.match(await page.locator('.dy-next').innerText(), /1h 37m left · Dhanbad/);
  await page.selectOption('label:has-text("Asr time") select', 'shafi');
  assert.notEqual((await times()).asr, hanafi.asr);
  await page.click('button[aria-label="Next day"]');
  assert.match(await text(page), /Thursday/);

  await page.goto(stack.url + '/'); await page.waitForSelector('.h8-tool');
  assert.match(await page.locator('.h8-tool[href="/prayer"]').innerText(), /Next prayer: Dhuhr 11:37/i);
  assert.match(await page.locator('.h8-tool[href="/calendar"]').innerText(), /29 Jumada al-Akhirah/);
  await ctx.close();

  const hi = await open('hi', '/prayer');
  await hi.page.selectOption('.dy-place select', 'Dhanbad');
  assert.equal(await hi.page.locator('h1').innerText(), 'नमाज़ के वक़्त');
  assert.match(await hi.page.locator('.dy-times').innerText(), /फ़ज्र[\s\S]*ज़ुहर[\s\S]*अस्र[\s\S]*मग़रिब[\s\S]*इशा/);
  await hi.ctx.close();
});

test('T3: "use my location" works and stays on the device; the Hijri calendar shows the month, events and the shift', async () => {
  const { ctx, page } = await open('en', '/prayer', { permissions: ['geolocation'], geolocation: { latitude: 23.79571, longitude: 86.43042 } });
  await page.click('button:has-text("Use my location")');
  await page.waitForSelector('.dy-times');
  assert.match(await page.locator('.dy-next').innerText(), /My location/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('az.daily.v1')).place);
  assert.deepEqual([saved.lat, saved.lng], [23.8, 86.43]); assert.match(saved.tz, /^Asia\/(Kolkata|Calcutta)$/);

  // it does not work: a second try with the GPS itself when the phone is slow or gives none, and the reason stays on the page
  const tap = async answers => {
    await page.goto(stack.url + '/prayer'); await page.waitForSelector('.dy-place');
    await page.evaluate(list => { window.asked = []; navigator.geolocation.getCurrentPosition = (ok, no, o) => { window.asked.push(o.enableHighAccuracy); const a = list.shift(); setTimeout(() => (a ? no({ code: a }) : ok({ coords: { latitude: 12.97, longitude: 77.59 } })), 20); }; }, answers);
    await page.click('button:has-text("Use my location")');
  };
  for (const [answers, tries, said] of [[[1], [false], /not allowed[\s\S]*Permissions/], [[2, 2], [false, true], /Turn on Location \(GPS\)/], [[3, 3], [false, true], /taking too long/]]) {
    await tap(answers); await page.waitForSelector('.dy-gpsnote .notice'); assert.match(await page.locator('.dy-gpsnote').innerText(), said);
    assert.deepEqual(await page.evaluate(() => window.asked), tries); assert.equal(await page.locator('button:has-text("Use my location")').isEnabled(), true);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('az.daily.v1')).place.lat), 23.8, 'the place chosen before is kept');
  }
  // only roughly known: the GPS is asked too and the better answer counts; a city chosen while the phone still searches is kept
  await page.goto(stack.url + '/prayer'); await page.waitForSelector('.dy-place');
  await page.evaluate(() => { navigator.geolocation.getCurrentPosition = (ok, no, o) => setTimeout(() => ok({ coords: o.enableHighAccuracy ? { latitude: 28.61, longitude: 77.21, accuracy: 20 } : { latitude: 27, longitude: 76, accuracy: 60000 } }), 20); });
  await page.click('button:has-text("Use my location")'); await page.waitForSelector('.dy-gpsok:has-text("near Delhi")');
  await page.evaluate(() => { navigator.geolocation.getCurrentPosition = ok => { window.late = () => ok({ coords: { latitude: 12.97, longitude: 77.59, accuracy: 20 } }); }; });
  await page.click('button:has-text("Use my location")'); await page.selectOption('.dy-place select', 'Patna'); await page.evaluate(() => window.late()); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('az.daily.v1')).place.name), 'Patna');
  await tap([3, 0]); await page.waitForFunction(() => JSON.parse(localStorage.getItem('az.daily.v1')).place.lat === 12.97); assert.equal(await page.locator('.dy-gpsnote .notice').count(), 0);

  await page.goto(stack.url + '/calendar'); await page.waitForSelector('.dy-cal');
  assert.match(await page.locator('.dy-month').innerText(), /Jumada al-Akhirah 1448/);
  assert.equal(await page.locator('.dy-cal .day.now b').innerText(), '29');
  assert.match(await text(page), /Isra and Mi'raj/);
  await page.click('button[aria-label="Next month"]');
  assert.match(await page.locator('.dy-month').innerText(), /Rajab 1448/);
  assert.equal(await page.locator('.dy-cal .day.ev').count(), 1, '27 Rajab is marked');
  await page.click('button[aria-label="Previous month"]');
  await page.selectOption('label:has-text("Adjust the date") select', '-1');
  assert.equal(await page.locator('.dy-cal .day.now b').innerText(), '28');
  await ctx.close();
});

test('T4: reachable from the menu and Home; public pages that search engines may index; no page errors', async () => {
  const { ctx, page } = await open('hi', '/');
  await page.waitForSelector('.h8-tool');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main.fade-in')).animationFillMode), 'none', 'a held animation leaves the page unpainted now and then');
  await page.click('.h8-tool[href="/tasbeeh"]'); await page.waitForSelector('h1:has-text("तस्बीह")');
  await page.click('header.topbar button.menu');
  await page.click('.drawer a[href="/daily"]'); await page.waitForSelector('h1:has-text("रोज़ाना")');
  for (const p of ['/daily', '/prayer', '/calendar', '/tasbeeh', '/qibla', '/zakat', '/wallpapers', '/hadith', '/hadith/bukhari', '/hadith/bukhari/1']) {
    const r = await fetch(stack.url + p); const html = await r.text();
    assert.equal(r.status, 200, p); assert.ok(!html.includes('noindex'), p);
  }
  const sm = await (await fetch(stack.url + '/sitemap.xml')).text();
  for (const p of ['/daily', '/prayer', '/calendar', '/tasbeeh', '/qibla', '/zakat', '/wallpapers', '/hadith', '/hadith/muslim']) assert.ok(sm.includes(`${p}</loc>`), p);
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('T5: Qibla direction with a (simulated) compass, and the zakat calculator', async () => {
  const { ctx, page } = await open('en', '/qibla', { permissions: ['accelerometer', 'gyroscope', 'magnetometer', 'geolocation'], geolocation: { latitude: 23.79571, longitude: 86.43042, accuracy: 40 } });
  assert.match(await text(page), /Choose your city or share your location to see the Qibla/);
  await page.selectOption('.dy-place select', 'Dhanbad');
  await page.waitForSelector('.qb-dial');
  assert.match(await page.locator('.qb-deg').innerText(), /276°\s+west/i);
  // the map is drawn, and the line from the reader's sign to Makkah's has the angle of the Qibla
  await page.waitForSelector('.qb-map.on', { timeout: 15000 });
  const seen = () => page.evaluate(() => { const at = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y]; }; const [a, b] = at('.qb-me'), [x, y] = at('.qb-mk'); return (Math.atan2(x - a, b - y) * 180 / Math.PI + 360) % 360; });
  assert.ok(Math.abs(await seen() - 276.4) < 1, 'Makkah on the map: ' + await seen());
  assert.deepEqual(await page.locator('.qb-at .qb-name').allInnerTexts(), ['Dhanbad', 'Makkah']);
  assert.ok(await page.evaluate(() => { const c = document.querySelector('.qb-map'), p = (x, y) => [...c.getContext('2d').getImageData(c.width * x, c.height * y, 1, 1).data]; const land = p(.7, .47), sea = p(.5, .62); return land[0] > land[2] && sea[2] > sea[0] + 40; }), 'land around Dhanbad, the Arabian Sea south-west of it');
  await shot(page, 'qibla-phone');
  assert.match(await text(page), /From Dhanbad · Makkah 4,770 km/);
  await page.click('button:has-text("Start compass")');
  // the phone points north-west (heading 300°): the Qibla (276°) is 24° to the left; then it turns to face it
  const turn = alpha => page.evaluate(a => {
    const e = new Event('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation');
    Object.assign(e, { alpha: a, absolute: true }); window.dispatchEvent(e); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, alpha);
  await page.waitForSelector('text=Hold the phone flat and turn slowly');   // the listener is on
  await turn(60);
  await page.waitForSelector('text=Turn 24° left');
  await turn(360 - 276.4);
  await page.waitForSelector('text=You are facing the Qibla ✓');
  assert.equal(await page.locator('.qb-dial.aligned').count(), 1);
  await page.waitForTimeout(400); const up = await seen(); assert.ok(up < 1.5 || up > 358.5, 'Makkah is straight ahead: ' + up);
  // over the north the dial takes the short way (1° -> 359° is a step of 2°, not a full turn)
  const r = () => page.locator('.qb-dial').evaluate(d => parseFloat(d.style.getPropertyValue('--r')));
  await turn(359); const r1 = await r(); await turn(1); assert.ok(Math.abs(Math.abs(await r() - r1) - 2) < .1, 'short way over the north');
  // "Use my location", again and again: the running compass runs on, the map never goes away, and the page says what was found
  await turn(60); await page.waitForSelector('text=Turn 24° left');
  await page.evaluate(() => { const c = document.querySelector('.qb-map'); window.empty = 0; window.seenMap = c; window.watching = setInterval(() => { const m = document.querySelector('.qb-map'); if (m !== c || !m.getContext('2d').getImageData(m.width / 2, m.height / 2, 1, 1).data[3]) window.empty++; }, 8); });
  for (let k = 0; k < 3; k++) {
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));
    await page.click('button:has-text("Use my location")'); await page.waitForSelector('.toast:has-text("Your location is set ✓")');
    await page.waitForFunction(() => document.querySelector('.qb-me .qb-name').textContent === 'My location');
    assert.equal(await page.locator('button:has-text("Start compass")').isVisible(), false); assert.equal(await page.locator('.qb-status').innerText(), 'Turn 24° left');
  }
  assert.match(await page.locator('.dy-gpsok').innerText(), /Location found: 23\.80° N, 86\.43° E · near Dhanbad/);
  await turn(90); await page.waitForSelector('text=Turn 6° right');                     // it still follows the phone
  await page.selectOption('.dy-place select', 'London'); await page.waitForFunction(() => document.querySelector('.qb-deg').textContent.startsWith('119°'));
  assert.equal(await page.locator('.qb-me .qb-name').innerText(), 'London'); assert.equal(await page.locator('.dy-gpsok').count(), 0); await page.waitForSelector('text=Turn 151° left');
  assert.equal(await page.evaluate(() => { clearInterval(window.watching); return window.empty; }), 0, 'the map was gone for a moment');

  await page.goto(stack.url + '/zakat');
  await page.waitForSelector('h1:has-text("Zakat calculator")');
  assert.equal(await page.locator('.zk-res').isVisible(), false); await page.click('.zk-go');
  assert.match(await page.locator('.zk-res').innerText(), /Enter the silver price/);
  assert.doesNotMatch(await page.locator('.zk-res').innerText(), /\bnull\b/, 'no stray "null" before a price is given');
  await page.click('.zk-more');
  for (const [k, val] of [['cash', '80000'], ['goldG', '10'], ['goldPrice', '7000'], ['silverPrice', '100'], ['business', '20000'], ['owed', '5000'], ['debts', '15000']])
    await page.fill(`input[name="${k}"]`, val);
  const res = await page.locator('.zk-res').innerText();
  assert.match(res, /Total assets\s+₹1,75,000/); assert.match(res, /Zakatable wealth\s+₹1,60,000/); assert.match(res, /Nisab \(612\.36 g silver\)\s+₹61,236/);
  assert.match(await page.locator('.zk-say.ok').innerText(), /Zakat due \(2\.5%\)\s+₹4,000/); assert.equal(await page.locator('.zk-sum').innerText(), '₹ 4,000');
  await page.selectOption('select[name="basis"]', 'gold');
  assert.match(await page.locator('.zk-res').innerText(), /below the nisab/); assert.equal(await page.locator('.zk-sum').innerText(), '₹ 0');
  assert.equal(await page.locator('.notice a[href="/ask"]').count(), 1);
  await page.goto(stack.url + '/daily'); await page.waitForSelector('.dy-links a');
  assert.equal(await page.locator('.dy-links a[href="/qibla"]').count(), 1);
  assert.equal(await page.locator('.dy-links a[href="/zakat"]').count(), 1);
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('T6: wallpapers are drawn on the device; choices change the picture; the download is a real PNG of the chosen size', async () => {
  const { ctx, page } = await open('en', '/wallpapers/make', { acceptDownloads: true });
  await page.waitForSelector('canvas.wp-canvas[data-state]');
  assert.equal(await page.locator('h1').innerText(), 'Islamic wallpapers');
  const size = () => page.locator('canvas.wp-canvas').evaluate(c => `${c.width}x${c.height}`);
  const pixels = () => page.locator('canvas.wp-canvas').evaluate(c => c.toDataURL().length + ':' + Array.from(c.getContext('2d').getImageData(5, 5, 1, 1).data).join(','));
  assert.equal(await size(), '1080x2340');
  const night = await pixels();
  await shot(page, 'wallpapers-phone');
  await page.click('.chip[data-k="palette"][data-v="sky"]');
  assert.notEqual(await pixels(), night, 'another colour set gives another picture');
  assert.equal(await page.locator('.chip[data-k="palette"][data-v="sky"]').getAttribute('aria-pressed'), 'true');
  const sky = await pixels();
  await page.click('.chip[data-k="design"][data-v="arch"]'); assert.notEqual(await pixels(), sky);
  await page.click('.chip[data-k="text"][data-v="none"]');
  await page.click('.chip[data-k="size"][data-v="desktop"]'); assert.equal(await size(), '1920x1080');
  if (SHOTS) { await page.setViewportSize({ width: 1280, height: 800 }); await shot(page, 'wallpapers-desktop'); }

  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download")')]);
  assert.equal(dl.suggestedFilename(), 'alfrzo-ilm-arch-sky-desktop.png');
  const file = await dl.path(); const b = (await import('node:fs')).readFileSync(file);
  assert.equal(b.subarray(1, 4).toString(), 'PNG');
  assert.equal(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, '1920x1080');
  await page.goto(stack.url + '/daily'); await page.waitForSelector('.dy-links a');
  assert.equal(await page.locator('.dy-links a[href="/wallpapers"]').count(), 1);
  await ctx.close();
});

test('T6b: photo gallery - 20 categories from the database, search, a category, a photo with its licence, download, favourite and recently viewed', async () => {
  const SHIP = JSON.parse((await import('node:fs')).readFileSync(new URL('../../public/data/wallpapers.json', import.meta.url), 'utf8')), MORE = JSON.parse((await import('node:fs')).readFileSync(new URL('../../public/data/wallpapers-more.json', import.meta.url), 'utf8'));
  const { ctx, page } = await open('en', '/wallpapers', { acceptDownloads: true });
  await page.waitForSelector('.wpg-cat');
  assert.equal(await page.locator('h1').innerText(), 'Islamic wallpapers');
  assert.equal(await page.locator('.wpg-cat').count(), 20, 'every category has its tile');
  assert.equal(await page.locator('.wpg-daily').count(), 1, "today's wallpaper");
  await shot(page, 'gallery-home');
  // every category tile opens a page with its own photos (none empty)
  for (const slug of ['makkah', 'kaaba', 'quran', 'dark']) {
    await page.goto(stack.url + '/wallpapers/c/' + slug); await page.waitForSelector('.wpg-hero h1');
    const n = SHIP.wallpapers.filter(w => w.category === slug).length + MORE.photos.filter(x => x[1] === slug).length;   // both sets together
    assert.ok(n >= 3, slug + ' has photos'); assert.match(await page.locator('.wpg-hero small').innerText(), new RegExp('\\b' + n + '\\b'));
    assert.equal(await page.locator('.wpg-card').count(), Math.min(n, 12), slug);
  }
  await shot(page, 'gallery-category');
  // search by title and category
  await page.goto(stack.url + '/wallpapers?q=kaaba'); await page.waitForSelector('.wpg-ltitle');
  assert.ok(await page.locator('.wpg-card').count() >= 3);
  await page.goto(stack.url + '/wallpapers?q=zzzzqqq'); await page.waitForSelector('.empty');
  // one photo
  const w = SHIP.wallpapers.find(x => x.category === 'kaaba');
  await page.goto(stack.url + '/wallpapers/w/' + w.id); await page.waitForSelector('.wpg-info h1');
  assert.equal(await page.locator('.wpg-info h1').innerText(), w.title);
  assert.equal(await page.locator('.wpg-size').innerText(), '1440 × 2560 · 9:16');
  assert.equal(await page.locator('.wpg-credit a[rel~="license"]').innerText(), w.license);
  assert.ok((await page.locator('.wpg-credit').innerText()).includes(w.photographer.slice(0, 20)));
  await page.waitForFunction(() => document.querySelector('.wpg-full')?.classList.contains('sharp'));
  assert.equal(await page.locator('.wpg-full').evaluate(i => i.naturalWidth), 1440, 'the full picture arrives');
  await shot(page, 'gallery-photo');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download wallpaper")')]);
  const b = (await import('node:fs')).readFileSync(await dl.path());
  assert.equal(b.subarray(8, 12).toString(), 'WEBP'); assert.ok(dl.suggestedFilename().startsWith('alfrzo-ilm-kaaba-'));
  await page.click('.wpg-fav'); assert.equal(await page.locator('.wpg-fav').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.locator('.wpg-grid .wpg-card').count() >= 6, 'related wallpapers');
  await page.goto(stack.url + '/wallpapers?tab=favorites'); await page.waitForSelector('.wpg-card:not(.wpg-skel)');
  assert.equal(await page.locator('.wpg-card').getAttribute('data-id'), w.id);
  await page.goto(stack.url + '/wallpapers?tab=recent'); await page.waitForSelector('.wpg-card:not(.wpg-skel)');
  assert.equal(await page.locator('.wpg-card').first().getAttribute('data-id'), w.id);
  // the old maker is still there
  await page.goto(stack.url + '/wallpapers'); await page.waitForSelector('.wpg-make');
  await page.click('.wpg-make'); await page.waitForSelector('canvas.wp-canvas');
  await ctx.close();
});

test('T6e: the second set (not in the database) - a photo with its credit, favourite on the device also for a member, nothing asked of the database; the list grows while scrolling; without the file the first set is there', async () => {
  const MORE = JSON.parse((await import('node:fs')).readFileSync(new URL('../../public/data/wallpapers-more.json', import.meta.url), 'utf8')), N = MORE.photos.length;
  const [id, , n, by, lic] = MORE.photos.find(x => x[4].startsWith('CC BY')), full = '00000000-0000-4000-8000-' + id;
  const { ctx, page } = await open('en', '/wallpapers/w/' + full, { serviceWorkers: 'block' }); const asked = []; page.on('request', r => { if (/wallpaper_(seen|downloaded|favorites)/.test(r.url())) asked.push(r.url()); });
  await page.waitForSelector('.wpg-info h1'); assert.equal(await page.locator('.wpg-info h1').innerText(), MORE.names[n][0]); assert.equal(await page.locator('.wpg-size').innerText(), '1080 × 1920 · 9:16');
  const credit = await page.locator('.wpg-credit').innerText(); for (const x of [MORE.by[by], lic, 'commons.wikimedia.org']) assert.ok(credit.includes(x), x);
  await page.waitForFunction(() => document.querySelector('.wpg-full')?.classList.contains('sharp')); assert.equal(await page.locator('.wpg-full').evaluate(i => i.naturalWidth), 1080);
  await page.click('.wpg-fav'); await page.waitForSelector('.wpg-fav[aria-pressed=true]'); await page.goto(stack.url + '/wallpapers?tab=favorites'); await page.waitForSelector(`.wpg-card[data-id="${full}"]`); assert.deepEqual(asked.filter(u => /seen|downloaded/.test(u)), []);
  // a long list comes in steps
  const big = Object.entries(MORE.photos.reduce((a, x) => ({ ...a, [x[1]]: (a[x[1]] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1])[0]; await page.goto(stack.url + '/wallpapers/c/' + big[0]); await page.waitForSelector('.wpg-card:not(.wpg-skel)');
  const before = await page.locator('.wpg-card').count(); assert.ok(before <= 36, String(before)); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForFunction(k => document.querySelectorAll('.wpg-card').length > k, before);
  assert.ok(N >= 1000);
  // the file does not come: the gallery works with the first set
  await page.route(/wallpapers-more\.json/, r => r.abort()); await page.goto(stack.url + '/wallpapers/c/kaaba'); await page.waitForSelector('.wpg-card:not(.wpg-skel)'); assert.equal(await page.locator('.wpg-card').count(), 6);
  await ctx.close();
});

test('T6d: photo gallery while the database does not answer - the shipped photos after a few seconds, the database again from the next page on', async () => {
  const { ctx, page } = await open('en', '/privacy', { serviceWorkers: 'block' });   // so that the test can hold the requests
  let release; const held = new Promise(r => { release = r; });
  await page.route(/\/rest\/v1\/wallpaper(s|_categories)\?/, async r => { await held; await r.continue().catch(() => {}); });
  sql(`update wallpapers set title = 'Named by the admin' where title = 'Mount Uhud'`);
  try {
    const t0 = Date.now(); await page.goto(stack.url + '/wallpapers/c/madinah'); await page.waitForSelector('.wpg-cap', { timeout: 15000 });
    const ms = Date.now() - t0; assert.ok(ms >= 5000, `the database is waited for first (${ms} ms)`); assert.ok((await page.locator('.wpg-cap').allTextContents()).includes('Mount Uhud'));
    const answered = page.waitForResponse(/\/rest\/v1\/wallpapers\?/); release(); await answered; await page.waitForTimeout(300);
    await page.click('.wpg-crumb'); await page.waitForSelector('.wpg-cat'); await page.locator('a[href="/wallpapers/c/madinah"]').first().click();
    await page.waitForFunction(() => [...document.querySelectorAll('.wpg-cap')].some(x => x.textContent === 'Named by the admin'));
  } finally { release(); sql(`update wallpapers set title = 'Mount Uhud' where title = 'Named by the admin'`); }
  await ctx.close();
});

test('T6c: photo gallery in Hindi, Urdu and Arabic - names of photos and categories, search in the own script, a photo renamed by an admin, language change, 320 px', async () => {
  const N = JSON.parse((await import('node:fs')).readFileSync(new URL('../../public/data/wallpaper-names.json', import.meta.url), 'utf8'));
  const SHIP = JSON.parse((await import('node:fs')).readFileSync(new URL('../../public/data/wallpapers.json', import.meta.url), 'utf8'));
  const uhud = SHIP.wallpapers.find(w => w.title === 'Mount Uhud'), quba = SHIP.wallpapers.find(w => w.title === 'Quba Mosque');
  await Promise.all([['hi', 'कुबा'], ['ur', 'قباء'], ['ar', 'قباء']].map(async ([lang, q], i) => {
    const { ctx, page } = await open(lang, '/wallpapers/c/madinah', { viewport: { width: 320, height: 700 } });
    await page.waitForSelector('.wpg-card:not(.wpg-skel)');
    const shown = await page.locator('.wpg-cap').allTextContents();
    assert.deepEqual(shown.slice(0, 10).sort(), SHIP.wallpapers.filter(w => w.category === 'madinah').map(w => N.titles[w.title][i]).sort(), lang + ': all ten names');
    assert.ok(shown.every(x => /[\u0600-\u06ff\u0900-\u097f]/.test(x)), lang + ': also those of the second set');
    assert.equal(await page.locator('.wpg-hero p').innerText(), N.blurbs[SHIP.categories.find(c => c.slug === 'madinah').blurb][i]);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang + ' fits 320 px');
    if (lang === 'hi') await shot(page, 'gallery-hi');
    // search: the word as people type it (also without the dot under the letter)
    await page.goto(stack.url + '/wallpapers?q=' + encodeURIComponent(q)); await page.waitForSelector('.wpg-ltitle');
    assert.ok(await page.locator('.wpg-card').count() >= 3, lang + ': the photos of Quba'); for (const x of await page.locator('.wpg-cap').allTextContents()) assert.match(x.replace(/\u093c|क़/g, m => (m === 'क़' ? 'क' : '')), new RegExp(q));
    // one photo; its credit stays as the licence asks
    await page.goto(stack.url + '/wallpapers/w/' + uhud.id); await page.waitForSelector('.wpg-info h1');
    assert.equal(await page.locator('.wpg-info h1').innerText(), N.titles['Mount Uhud'][i]);
    assert.ok((await page.title()).includes(N.titles['Mount Uhud'][i]));
    assert.ok((await page.locator('.wpg-credit').innerText()).includes(uhud.attribution));
    await ctx.close();
  }));
  // a photo that an admin gave another name shows that name in every language
  const { ctx, page } = await open('en', '/', {});
  await page.route(/rest\/v1\/wallpapers\?/, async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: (await res.json()).map(w => w.id === quba.id ? { ...w, title: 'My own name' } : w) }); });
  await page.goto(stack.url + '/wallpapers/w/' + quba.id); await page.waitForSelector('.wpg-info h1');
  assert.equal(await page.locator('.wpg-info h1').innerText(), 'My own name');
  await page.click('.topbar .lang-btn'); await page.click('.lang-sheet [data-lang=hi]'); await page.waitForSelector(`.wpg-cap:has-text("${N.titles['Mount Uhud'][0]}")`);
  assert.equal(await page.locator('.wpg-info h1').innerText(), 'My own name');
  assert.ok((await page.locator('.wpg-grid .wpg-cap').allTextContents()).includes(N.titles['Mount Uhud'][0]), 'the others keep theirs');
  await ctx.close();
});

test('T7: hadith - the day\'s hadith, the collections, a chapter as a book with pages and as a list, going to a number, more on request; Arabic only', async () => {
  const { ctx, page } = await open('en', '/hadith');
  assert.equal(await page.locator('h1').innerText(), 'Hadith');
  await page.waitForSelector('.hd-day .hd-card');
  // 2026-12-09: the same one for everyone that day (an-Nawawi's Forty in turn)
  const days = Math.floor(Date.UTC(2026, 11, 9) / 864e5), n = (days % 42) + 1;
  assert.equal(await page.locator('.hd-day .hd-card').getAttribute('data-n'), String(n));
  assert.equal(await page.locator('.hd-day .hd-ar').getAttribute('lang'), 'ar');
  assert.equal(await page.locator('.hd-coll').count(), 9);
  // sharing opens the hadith in its book (not book = number)
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared = d.url; } }));
  await page.click('.hd-day .hd-card button[aria-label="Share"]');
  assert.equal(await page.waitForFunction(() => window.__shared).then(x => x.jsonValue()), `${stack.url}/hadith/nawawi/1#h-${n}`);
  await shot(page, 'hadith-home');
  await page.click('.hd-coll[data-c="bukhari"]'); await page.waitForSelector('.hd-books li');
  assert.equal(await page.locator('h1').innerText(), 'Sahih al-Bukhari');
  assert.equal(await page.locator('.hd-books li').count(), 97);
  assert.match(await page.locator('#root').innerText(), /7,580 hadith · 97 books/);
  await page.fill('.hd-go input', '99999'); await page.click('.hd-go button'); await page.waitForSelector('text=No hadith with this number');
  await page.fill('.hd-go input', '521'); await page.click('.hd-go button');
  // it opens as a book, at this hadith: pages turn (with the sound of paper), ten colours, and an honest word about translations
  await page.waitForSelector('.mq.ready .mq-page [data-h$=":521"].on'); assert.equal(new URL(page.url()).pathname + new URL(page.url()).hash, '/hadith/bukhari/9#h-521');
  assert.match(await page.locator('.mq-where').innerText(), /^Times of the Prayers · Chapter 9\/97 · Pages? 1/); assert.equal(await page.locator('.mq-ayaof').innerText(), 'Hadith 521');
  await page.click('.mq-turn.next'); await page.waitForFunction(() => /Pages? [34]/.test(document.querySelector('.mq-where').textContent)); assert.equal(await page.getAttribute('.mq-sound', 'data-on'), 'true');
  await page.click('.mq-turn.prev'); await page.waitForFunction(() => /Pages? 1/.test(document.querySelector('.mq-where').textContent) && !document.querySelector('.mq-leaf:not([hidden])'));
  await page.click('[data-t="colours"]'); assert.equal(await page.locator('.mq-col').count(), 10); await page.keyboard.press('Escape');
  await page.click('[data-t="translation"]'); assert.deepEqual(await page.locator('.mq-sheet [data-tr]').evaluateAll(l => l.map(b => b.dataset.tr)), JSON.parse(fs.readFileSync(new URL('../../public/data/hadith/tr.json', import.meta.url))).reduce((a, x) => (x.c.includes('bukhari') ? [...a, x.id] : a), ['none']));
  // Hindi chosen: HadeethEnc has none for 521, and the page says so (527 has one); then Arabic only again
  assert.match(await page.locator('.mq-sheet').innerText(), /सिर्फ़ उन हदीसों|stands only under hadith/); await page.click('.mq-sheet [data-tr="he-hi"]'); await page.waitForSelector('.hb-notr'); assert.equal(await page.getAttribute('.hb-notr a', 'href'), '/hadith/hadeethenc'); assert.equal(await page.locator('.mq-trtext').count(), 0);
  await page.click('.mq-sheet [data-tr="none"]'); await page.waitForFunction(() => !document.querySelector('.hb-notr')); await page.keyboard.press('Escape');
  assert.equal(await page.locator('.hb-one .hd-card').getAttribute('data-n'), '521'); await shot(page, 'hadith-open-book');
  // and as a list, a choice that is kept
  await page.click('[data-t="more"]'); await page.click('.mq-sheet [data-m="list"]');
  await page.waitForSelector('#h-521.hl');
  assert.equal(new URL(page.url()).pathname, '/hadith/bukhari/9');
  assert.equal(await page.locator('h1').innerText(), 'Times of the Prayers');
  assert.equal(await page.locator('.hd-list .hd-card').count(), 40);
  await shot(page, 'hadith-book');
  // save a hadith (this device only): listed on /hadith, opens it in its book, can be removed
  assert.equal(await page.getAttribute('#h-521 .hd-mark', 'aria-pressed'), 'false');
  await page.click('#h-521 .hd-mark'); await page.waitForSelector('#toasts .toast:has-text("Bookmarked")');
  assert.equal(await page.getAttribute('#h-521 .hd-mark', 'aria-pressed'), 'true');
  await page.goto(stack.url + '/hadith'); await page.waitForSelector('.hd-marks .qr-markrow');
  assert.equal(await page.locator('.hd-marks .qr-markrow').count(), 1);
  assert.match(await page.locator('.hd-marks').innerText(), /My saved hadith[\s\S]*Sahih al-Bukhari #521/);
  await page.click('.hd-marks a'); await page.waitForSelector('#h-521.hl'); assert.equal(new URL(page.url()).pathname, '/hadith/bukhari/9');
  assert.equal(await page.getAttribute('#h-521 .hd-mark', 'aria-pressed'), 'true');
  await page.goto(stack.url + '/hadith'); await page.waitForSelector('.hd-marks');
  await page.click('.hd-marks .qr-markrow button'); assert.equal(await page.locator('.hd-marks').count(), 0);
  await page.goto(stack.url + '/hadith/bukhari/9#h-521'); await page.waitForSelector('#h-521.hl');
  await page.click('button:has-text("Show more hadith")');
  assert.equal(await page.locator('.hd-list .hd-card').count(), 80);
  await page.click('button:has-text("Show more hadith")');
  assert.equal(await page.locator('.hd-list .hd-card').count(), 82); assert.ok(await page.locator('button:has-text("Show more hadith")').isHidden());
  assert.doesNotMatch(await page.locator('.hd-list').innerText().then(x => x.replace(/#\d+|Sahih al-Bukhari \d+/g, '')), /[a-zA-Z]{4,}/, 'no translation text');
  await page.click('.hd-nav a:has-text("Next")'); await page.waitForSelector('h1:has-text("Call to Prayers")');
  // at-Tirmidhi: book 32 holds a stray far-off number, so its range overlaps book 33's; 2158 is in book 33
  await page.goto(stack.url + '/hadith/tirmidhi'); await page.waitForSelector('.hd-books li');
  await page.fill('.hd-go input', '2158'); await page.click('.hd-go button');
  await page.waitForSelector('#h-2158.hl');
  assert.equal(new URL(page.url()).pathname, '/hadith/tirmidhi/33');
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared = d.url; } }));
  await page.click('#h-2158 button[aria-label="Share"]');
  assert.equal(await page.waitForFunction(() => window.__shared).then(x => x.jsonValue()), stack.url + '/hadith/tirmidhi/33#h-2158');
  // a deep link opened directly, and unknown books
  await page.goto(stack.url + '/hadith/nawawi/1#h-42'); await page.waitForSelector('#h-42.hl');
  assert.equal(await page.locator('.hd-list .hd-card').count(), 42);
  await page.goto(stack.url + '/hadith/nope'); await page.waitForSelector('text=This book was not found');
  await page.goto(stack.url + '/hadith/bukhari/500'); await page.waitForSelector('text=This book was not found');
  await page.goto(stack.url + '/daily'); await page.waitForSelector('.dy-links a');
  assert.equal(await page.locator('.dy-links a[href="/hadith"]').count(), 1);
  // the language of every part: changed inside the chapters popup (which stays open) and with the button on every page
  const chapters = '.mq-sheet[data-sheet=chapters]', third = () => page.locator(`${chapters} .mq-list .mq-row`).nth(2).innerText();
  await page.evaluate(() => localStorage.removeItem('alfrzo.hadith.view')); // the book again, not the list
  await page.goto(stack.url + '/hadith/bukhari/1'); await page.waitForSelector('.mq.ready'); await page.click('.mq-tool[data-t=chapters]');
  await page.waitForSelector(`${chapters} .mq-row`); assert.match(await third(), /Knowledge/); assert.equal(await page.locator('.lang-row').count(), 0);
  await page.click(`${chapters} .lang-chip`); assert.equal(await page.locator('.lang-row button').count(), 12); await page.click('.lang-row [data-lang=hi]');
  await page.waitForFunction(q => /इल्म/.test(document.querySelectorAll(q)[2]?.textContent), `${chapters} .mq-list .mq-row`); assert.equal(await page.evaluate(() => document.documentElement.lang), 'hi');
  await page.fill(`${chapters} input[type=search]`, 'नमाज़'); assert.ok(await page.locator(`${chapters} .mq-list .mq-row:visible`).count() > 2, 'found by the Hindi name');
  await page.click(`${chapters} .lang-chip`); await page.click('.lang-row [data-lang=ur]');
  await page.waitForFunction(q => /علم/.test(document.querySelectorAll(q)[2]?.textContent) && document.documentElement.dir === 'rtl', `${chapters} .mq-list .mq-row`); await shot(page, 't7-chapters-ur', false);
  await page.keyboard.press('Escape'); await page.click('.topbar .lang-btn'); await page.click('.lang-sheet [data-lang=ar]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar' && /الأبواب/.test(document.querySelector('.mq-tool[data-t=chapters]')?.textContent));
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem('askdeen.lang'), document.documentElement.dir]), ['ar', 'rtl'], 'kept for the next visit');
  await ctx.close();
});

test('T8: duas - the dua of the day, the reading of the hour, a section with Arabic, transliteration, meaning and source', async () => {
  const { ctx, page } = await open('hi', '/dua');   // 10:00 in India: the morning adhkar are suggested
  assert.equal(await page.locator('h1').innerText(), 'दुआ और अज़कार');
  await page.waitForSelector('.hd-day .du-card');
  assert.equal(await page.locator('.du-now').getAttribute('href'), '/dua/morning-dhikr');
  assert.equal(await page.locator('.du-cat').count(), 5);
  assert.match(await page.locator('.hd-src').innerText(), /fitrahive\/dua-dhikr · MIT/);
  await shot(page, 'dua-home');
  // find a dua: all words in any order, in the title, Arabic, transliteration, meaning or reference
  await page.fill('.du-find input', 'sleeping before');
  await page.waitForSelector('.du-hit');
  assert.equal(await page.locator('.du-hitcount').innerText(), '1 दुआ मिली', 'one: singular');
  assert.equal(await page.locator('.du-hit').getAttribute('href'), '/dua/daily-dua#d-1');
  assert.match(await page.locator('.du-hit b').innerText(), /Supplication Before Sleeping/);
  assert.ok(await page.locator('.hd-day').isHidden(), 'the dua of the day steps aside while searching');
  assert.equal(new URL(page.url()).searchParams.get('q'), 'sleeping before');
  await page.fill('.du-find input', 'كرسيه'); await page.waitForSelector('.du-hit >> nth=2');
  assert.ok(await page.locator('.du-hit').count() >= 3, 'Arabic without marks (Ayat al-Kursi)');
  await page.fill('.du-find input', 'zzqq'); await page.waitForSelector('text=कोई दुआ नहीं मिली।');
  await page.fill('.du-find input', ''); await page.waitForSelector('.hd-day', { state: 'visible' });
  assert.equal(await page.locator('.du-hit').count(), 0); assert.equal(new URL(page.url()).search, '');
  await page.goto(stack.url + '/dua?q=sleeping'); await page.waitForSelector('.du-hit');
  await page.click('.du-hit[href="/dua/daily-dua#d-1"]'); await page.waitForSelector('#d-1.hl');
  await page.goto(stack.url + '/dua'); await page.waitForSelector('.du-cat');
  await page.click('.du-cat[data-c="morning-dhikr"]'); await page.waitForSelector('.du-card');
  assert.equal(await page.locator('h1').innerText(), 'सुबह के अज़कार');
  assert.equal(await page.locator('.du-card').count(), 19);
  const first = page.locator('#d-1');
  assert.equal(await first.locator('.du-t').innerText(), 'Ayatul Kursi');
  // exactly the published text (public/data/dua, checked against the pinned source by tests/dua.test.mjs)
  const { gunzipSync } = await import('node:zlib'), { readFileSync } = await import('node:fs');
  const data = JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/dua/dua.json.gz', import.meta.url))));
  const ayat = data.categories[0].items[0];
  assert.equal(await first.locator('.hd-ar').innerText(), ayat.arabic);
  assert.equal(await first.locator('.du-lat').innerText(), ayat.latin);
  assert.equal(await first.locator('.du-mean').innerText(), ayat.meaning);
  assert.ok((await first.locator('.du-src').innerText()).trim().length > 2);
  await shot(page, 'dua-morning');
  await page.goto(stack.url + '/dua/daily-dua#d-5'); await page.waitForSelector('#d-5.hl');
  // save a dua (this device only): listed on /dua, opens it in its section, can be removed
  await page.click('#d-5 .hd-mark'); await page.waitForSelector('#toasts .toast:has-text("बुकमार्क हो गया")');
  assert.equal(await page.getAttribute('#d-5 .hd-mark', 'aria-pressed'), 'true');
  await page.goto(stack.url + '/dua'); await page.waitForSelector('.du-marks .qr-markrow');
  assert.match(await page.locator('.du-marks').innerText(), new RegExp(`मेरी सेव की हुई दुआएँ[\\s\\S]*${data.categories.find(c => c.slug === 'daily-dua').items[4].title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  await page.fill('.du-find input', 'sleeping'); assert.ok(await page.locator('.du-marks').isHidden(), 'saved duas step aside while searching');
  await page.fill('.du-find input', ''); await page.click('.du-marks a'); await page.waitForSelector('#d-5.hl');
  assert.equal(new URL(page.url()).pathname, '/dua/daily-dua');
  await page.goto(stack.url + '/dua'); await page.click('.du-marks .qr-markrow button'); assert.equal(await page.locator('.du-marks').count(), 0);
  // at night there is no reading of the hour: nothing else is shown in its place (no stray "null")
  await page.clock.setFixedTime(new Date('2026-12-09T17:30:00Z')); await page.goto(stack.url + '/dua'); await page.waitForSelector('.hd-day .du-card');
  assert.equal(await page.locator('.du-now').count(), 0); assert.doesNotMatch(await text(page), /\bnull\b/);
  await page.goto(stack.url + '/dua/nope'); await page.waitForSelector('text=यह हिस्सा नहीं मिला');
  const lic = await fetch(stack.url + '/data/dua/LICENSE.txt'); assert.equal(lic.status, 200); assert.match(await lic.text(), /MIT License/);
  await page.goto(stack.url + '/daily'); await page.waitForSelector('.dy-links a');
  assert.equal(await page.locator('.dy-links a[href="/dua"]').count(), 1);
  await ctx.close();
});

test('T9: learn - today\'s hadith and dua (the same as on their pages), reading tiles, daily tools; in the menu', async () => {
  const { ctx, page } = await open('en', '/');
  await page.click('header.topbar button.menu'); await page.click('.drawer a[href="/learn"]');
  await page.waitForSelector('h1:has-text("Learn")');
  await page.waitForSelector('.ln-hadith .ln-ref');
  const days = Math.floor(Date.UTC(2026, 11, 9) / 864e5), n = (days % 42) + 1;
  assert.equal(await page.locator('.ln-hadith').getAttribute('href'), `/hadith/nawawi/1#h-${n}`);
  assert.match(await page.locator('.ln-hadith .ln-ref').innerText(), new RegExp(`Forty Hadith of an-Nawawi ${n}$`));
  await page.waitForSelector('.ln-dua b');
  const { gunzipSync } = await import('node:zlib'), { readFileSync } = await import('node:fs');
  const daily = JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/dua/dua.json.gz', import.meta.url)))).categories.find(c => c.slug === 'daily-dua').items;
  const i = days % daily.length;
  assert.equal(await page.locator('.ln-dua').locator('b').innerText(), daily[i].title);
  assert.equal(await page.locator('.ln-dua').getAttribute('href'), `/dua/daily-dua#d-${i + 1}`);
  assert.equal(await page.locator('.ln-big[data-k="dua"]').getAttribute('href'), '/dua/morning-dhikr', '10:00: the morning adhkar');
  // the owner's picture: banner, eight picture cards in this order, coloured pictures in the bottom bar - and every one of them loads
  assert.deepEqual(await page.locator('.ln-big').evaluateAll(l => l.map(e => e.dataset.k)), ['dua', 'qa', 'rulings', 'names', 'cats', 'ask', 'quran', 'hadith']);
  assert.match(await page.locator('.lk-hero').innerText(), /Seek Knowledge…\s+Build a Better Life/);
  await page.waitForFunction(() => document.querySelector('.lk-hero img')?.naturalWidth > 0); // the banner's photo is there
  assert.equal(await page.locator('.brand').evaluate(e => e.querySelector('span').firstChild.data + e.querySelector('em').textContent), 'Alfrzo Ilm');
  const broken = await page.locator('.ln-pic, .bottomnav img, .brand img, .premium-btn img').evaluateAll(async l => { for (const i of l) i.loading = 'eager'; await Promise.all(l.map(i => i.decode().catch(() => {}))); return [l.length, ...l.filter(i => !i.naturalWidth || Math.abs(i.naturalWidth / i.naturalHeight - i.getAttribute('width') / i.getAttribute('height')) > .03).map(i => i.src)]; });
  assert.deepEqual(broken, [15]);
  assert.deepEqual(await page.locator('.ln-rows').evaluateAll(l => l.map(e => e.querySelectorAll('.ln-row').length)), [6, 6], 'daily tools: six rows; worship and learning: six rows');
  assert.deepEqual(await page.locator('.ln-rows').first().locator('img').evaluateAll(l => l.map(i => i.getAttribute('src'))), ['prayer', 'hijri', 'tasbeeh', 'qibla', 'zakat', 'wallpapers'].map(k => `/img/home10/${k}.webp`), 'the daily tools have the photos of Home');
  await shot(page, 'learn');
  await page.click('.ln-big[data-k="hadith"]'); await page.waitForSelector('h1:has-text("Hadith")');
  const r = await fetch(stack.url + '/learn'); assert.equal(r.status, 200); assert.match(await r.text(), /<title>सीखें · Learn/);
  await ctx.close();
});

test('T10: the 99 Names - name of the day (also on Learn), all 99 in order, find by number, name or meaning, references', async () => {
  const { readFileSync } = await import('node:fs');
  const names = JSON.parse(readFileSync(new URL('../../public/data/names/names.json', import.meta.url)));
  const day = names[Math.floor(Date.UTC(2026, 11, 9) / 864e5) % 99];
  const { ctx, page } = await open('en', '/asma-ul-husna');
  assert.equal(await page.locator('h1').innerText(), 'Asma-ul-Husna');
  await page.waitForSelector('.an-grid .an-card');
  assert.equal(await page.locator('.an-grid .an-card').count(), 99);
  assert.equal(await page.locator('.an-day .an-card').getAttribute('data-n'), String(day.n));
  assert.equal(await page.locator('.an-day .an-ar').innerText(), day.arabic);
  const first = page.locator('.an-grid #n-1');
  assert.equal(await first.locator('.an-ar').innerText(), names[0].arabic);
  assert.equal(await first.locator('.an-lat').innerText(), names[0].latin);
  assert.equal(await first.locator('.an-mean').innerText(), names[0].meaning);
  await first.locator('summary').click();
  assert.match(await first.locator('.an-refs').innerText(), new RegExp(names[0].refs[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await shot(page, 'names');
  const visible = () => page.locator('.an-grid .an-card:visible').count();
  await page.fill('.an-find input', '99'); assert.equal(await visible(), 1);
  await page.fill('.an-find input', 'merciful'); assert.ok(await visible() >= 1);
  // spaces instead of the hyphen, and Arabic without its vowel marks
  await page.fill('.an-find input', 'Ar Rahmaan'); assert.ok(await page.locator('.an-grid #n-1').isVisible()); assert.ok(await visible() < 5);
  await page.fill('.an-find input', 'الرحمن'); assert.ok(await page.locator('.an-grid #n-1').isVisible()); assert.ok(await visible() < 5, 'Arabic filters (not all 99)');
  await page.fill('.an-find input', 'الودود'); assert.equal(await visible(), 1);
  await page.fill('.an-find input', 'zzzz'); assert.equal(await visible(), 0); assert.ok(await page.locator('text=No name found').isVisible());
  await page.fill('.an-find input', ''); assert.equal(await visible(), 99);
  assert.match(await page.locator('.hd-src').innerText(), /wnr-code\/asmaul_husna · MIT/);
  await page.goto(stack.url + '/asma-ul-husna#n-67'); await page.waitForSelector('#n-67.hl[open]');
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.ln-name .an-ar');
  assert.equal(await page.locator('.ln-name').getAttribute('href'), `/asma-ul-husna#n-${day.n}`);
  assert.equal(await page.locator('.ln-big[data-k="names"]').count(), 1);
  await ctx.close();
});

test('T11: the Quran - 114 surahs, find, juz, a surah exactly as in the data, Bismillah, sajda, juz mark, go to verse, text size, continue reading', async () => {
  const { readFileSync } = await import('node:fs'); const { gunzipSync } = await import('node:zlib');
  const dir = new URL('../../public/data/quran/', import.meta.url);
  const index = JSON.parse(readFileSync(new URL('index.json', dir))), surah = n => JSON.parse(gunzipSync(readFileSync(new URL(`${n}.json.gz`, dir))));
  const first = (page, v) => page.$eval(`#v-${v} .qr-ar`, e => e.childNodes[0].nodeValue);
  const { ctx, page } = await open('en', '/quran');
  assert.equal(await page.locator('h1').textContent(), 'The Holy Quran');
  await page.waitForSelector('.qr-list .qr-row');
  assert.equal(await page.locator('.qr-list .qr-row').count(), 114);
  assert.equal(await page.locator('.qr-cont').count(), 0, 'nothing read yet');
  assert.equal(await page.locator('.qr-row[data-n="36"] .qr-ar').innerText(), index.surahs[35].ar);
  const visible = () => page.locator('.qr-list .qr-row:visible').count();
  // the first eight surahs, then all of them; the search looks through all 114 either way
  assert.equal(await visible(), 8);
  await page.fill('.an-find input', '36'); assert.equal(await visible(), 1);
  await page.fill('.an-find input', index.surahs[17].en.toLowerCase()); assert.ok(await page.locator('.qr-row[data-n="18"]').isVisible());
  await page.fill('.an-find input', 'zzzz'); assert.equal(await visible(), 0); assert.ok(await page.locator('text=No surah found.').isVisible());
  await page.fill('.an-find input', ''); assert.equal(await visible(), 8);
  await page.click('.qn-all'); assert.equal(await visible(), 114); await page.reload(); await page.waitForSelector('.qr-row'); assert.equal(await visible(), 114, 'stays open in this tab');
  await page.click('.qn-all'); assert.equal(await visible(), 8); await page.click('.qn-all');
  await shot(page, 'quran');
  await page.click('button[data-tab="juzs"]'); assert.equal(await page.locator('.qr-juz .card:visible').count(), 30); assert.ok(await page.locator('.qr-list').isHidden());
  assert.equal(await page.locator('.qr-juz .card[data-j="2"]').getAttribute('href'), '/quran/2#v-142');
  await page.click('button[data-tab="surahs"]');
  assert.match(await page.locator('.hd-src').innerText(), /Tanzil Quran Text \(Simple, Version 1\.1\) · CC BY 3\.0/);

  await page.click('.qr-row[data-n="112"]'); await page.waitForSelector('.qr-aya');
  assert.equal(await page.locator('h1').innerText(), index.surahs[111].name);
  const s112 = surah(112);
  assert.equal(await page.locator('.qr-aya').count(), s112.length);
  for (let v = 1; v <= s112.length; v++) assert.equal(await first(page, v), s112[v - 1], `112:${v} as in the data`);
  assert.equal(await page.locator('.qr-bism').innerText(), index.bismillah);
  await shot(page, 'quran-112');
  await page.goto(stack.url + '/quran/1'); await page.waitForSelector('.qr-aya');
  assert.equal(await page.locator('.qr-bism').count(), 0); assert.equal(await first(page, 1), index.bismillah);
  await page.goto(stack.url + '/quran/9'); await page.waitForSelector('.qr-aya'); assert.equal(await page.locator('.qr-bism').count(), 0);
  await page.goto(stack.url + '/quran/95'); await page.waitForSelector('.qr-aya'); assert.equal(await page.locator('.qr-bism').innerText(), index.surahs[94].bism, "Tanzil's own spelling in 95");
  await page.goto(stack.url + '/quran/96#v-19'); await page.waitForSelector('#v-19.hl');
  assert.equal(await page.locator('#v-19 .qr-sajda').innerText(), 'Sajda (obligatory)');
  await page.goto(stack.url + '/quran/2#v-142'); await page.waitForSelector('#v-142.hl');
  assert.equal(await page.locator('#v-142 .qr-juzmark').innerText(), 'Juz 2');
  assert.equal(await page.locator('.qr-aya').count(), 286);
  const size = () => page.$eval('#v-1 .qr-ar', e => parseFloat(getComputedStyle(e).fontSize));
  const before = await size(); await page.click('button[aria-label="Text size +"]'); assert.ok(await size() > before);
  await page.fill('.hd-go input', '999'); await page.click('.hd-go button'); await page.waitForSelector('text=This surah has no verse with that number.');
  await page.fill('.hd-go input', '255'); await page.click('.hd-go button'); await page.waitForSelector('#v-255.hl');
  assert.equal(await first(page, 255), surah(2)[254]);
  await page.waitForFunction(() => /"v":25[45]\}/.test(localStorage.getItem('alfrzo.quran.last')));
  await page.waitForTimeout(1500);   // a late scroll save must not move it
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-cont');
  assert.match(await page.locator('.qr-cont').getAttribute('href'), /^\/quran\/2#v-25[45]$/);
  await page.goto(stack.url + '/quran/2'); await page.waitForSelector('.qr-aya'); assert.ok(await size() > before, 'the text size is kept');
  // verse of the day (all 6236 in turn), on /quran and on Learn
  let k = Math.floor(Date.UTC(2026, 11, 9) / 864e5) % 6236, ds = 1; while (k >= index.surahs[ds - 1].ayas) { k -= index.surahs[ds - 1].ayas; ds++; }
  const dv = k + 1;
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-day .qr-ar');
  assert.equal(await page.locator('.qr-day').getAttribute('href'), `/quran/${ds}#v-${dv}`);
  assert.equal(await page.locator('.qr-day .qr-ar').innerText(), surah(ds)[dv - 1]);
  // bookmarks: on the verse, listed on /quran, removable there
  assert.equal(await page.locator('.qr-marks').count(), 0);
  await page.goto(stack.url + '/quran/112'); await page.waitForSelector('.qr-aya');
  await page.click('#v-2 .qr-mark'); await page.waitForSelector('text=Bookmarked (on this device only)');
  assert.equal(await page.locator('#v-2 .qr-mark').getAttribute('aria-pressed'), 'true');
  await page.click('#v-4 .qr-mark');
  await page.reload(); await page.waitForSelector('.qr-aya'); assert.equal(await page.locator('#v-2 .qr-mark').getAttribute('aria-pressed'), 'true');
  await page.click('#v-4 .qr-mark'); assert.equal(await page.locator('#v-4 .qr-mark').getAttribute('aria-pressed'), 'false');
  await page.click('#v-4 .qr-mark');
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-marks');
  assert.deepEqual(await page.locator('.qr-markrow').evaluateAll(r => r.map(x => x.dataset.m)), ['112:4', '112:2']);
  await shot(page, 'quran-marks');
  await page.click('.qr-markrow[data-m="112:4"] button'); assert.equal(await page.locator('.qr-markrow').count(), 1);
  await page.click('.qr-markrow[data-m="112:2"] a'); await page.waitForSelector('#v-2.hl');
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.ln-aya .hd-ar');
  assert.equal(await page.locator('.ln-aya').getAttribute('href'), `/quran/${ds}#v-${dv}`);
  assert.equal(await page.locator('.ln-aya .hd-ar').innerText(), surah(ds)[dv - 1]);
  await page.goto(stack.url + '/quran/115'); await page.waitForSelector('text=This surah was not found.');
  await page.goto(stack.url + '/learn'); await page.click('.ln-big[data-k="quran"]'); await page.waitForSelector('.qr-row');
  await page.goto(stack.url + '/daily'); await page.waitForSelector('.dy-links a'); assert.equal(await page.locator('.dy-links a[href="/quran"]').count(), 1);
  // the bottom bar: Home, Quran, Reels, Learn, Profile; the daily tools count as Learn, a surah as Quran
  const current = () => page.locator('nav.bottomnav a[aria-current="page"]').getAttribute('href');
  assert.equal(await current(), '/learn');
  await page.click('nav.bottomnav a[href="/quran"]'); await page.waitForSelector('.qr-row'); assert.equal(await current(), '/quran');
  await page.click('.qr-row[data-n="1"]'); await page.waitForSelector('.qr-aya'); assert.equal(await current(), '/quran');
  await page.click('nav.bottomnav a[href="/learn"]'); await page.waitForSelector('.ln-big'); assert.equal(await current(), '/learn');
  // a question or a category page counts as Learn too
  for (const p of ['/c/fiqh', '/q/70e00000-0000-4000-8000-00000000a001']) { await page.goto(stack.url + p); await page.waitForSelector('nav.bottomnav'); await page.waitForTimeout(300); assert.equal(await current(), '/learn', p); }
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.ln-big');
  await page.click('button.menu'); assert.equal(await page.locator('.drawer a[href="/search"]').count(), 1); assert.equal(await page.locator('.drawer a[href="/saved"]').count(), 1);
  await page.keyboard.press('Escape');
  await shot(page, 'bottomnav');
  await ctx.close();
  // the Mushaf on a phone with a finger: both pages are seen, with the words of the data
  const b = await open('en', '/quran?p=3', { isMobile: true, hasTouch: true }), bp = b.page; await bp.waitForSelector('.mq.ready .mq-page');
  const chunk = JSON.parse(gunzipSync(readFileSync(new URL('mushaf/1.json.gz', dir)))), num = n => '۝' + String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const shown = () => bp.evaluate(() => [...document.querySelectorAll('.mq-page')].sort((x, y) => x.dataset.p - y.dataset.p).map(e => [+e.dataset.p, [...e.querySelectorAll('.mq-a')].map(a => a.dataset.a + ' ' + a.textContent.trim().replace(/\s+/g, ' '))]));
  const data = p => [p, chunk[p - 1].flatMap(l => (Array.isArray(l) ? l.map(([s, v, x, end]) => `${s}:${v} ${x}${end ? ' ' + num(v) : ''}`) : []))];
  assert.deepEqual(await shown(), [data(3), data(4)], 'pages 3 and 4 as in the data');
  const place = () => bp.locator('.mq-where').innerText(), at = async re => { try { await bp.waitForFunction(x => new RegExp(x).test(document.querySelector('.mq-where').textContent) && document.querySelector('.mq-leaf').hidden, re, { timeout: 6000 }); } catch { assert.fail(`${re}: ${await place()}`); } };
  assert.match(await place(), /^Pages 3–4 of 604/); const box = await bp.locator('.mq-persp').boundingBox(), cdp = await b.ctx.newCDPSession(bp);
  const pull = async (from, to) => { const y = box.y + box.height * 0.6, x = k => box.x + box.width * k, t = (type, q) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: q == null ? [] : [{ x: x(q), y }] }); await t('touchStart', from); for (let i = 1; i <= 6; i++) await t('touchMove', from + (to - from) * i / 6); assert.equal(await bp.locator('.mq-leaf').isVisible(), true, 'the paper follows the finger'); await t('touchEnd'); };
  await pull(0.12, 0.7); await at('^Pages 5–6'); assert.deepEqual(await shown(), [data(5), data(6)]);
  await pull(0.88, 0.3); await at('^Pages 3–4'); await bp.click('.mq-turn.next'); await at('^Pages 5–6'); await bp.click('.mq-turn.prev'); await at('^Pages 3–4');
  // an ayah: chosen with a tap, its translation, marks and favourites; letters, colours and pages are kept
  await bp.locator('.mq-a[data-a="2:8"]').first().click(); assert.match(await bp.locator('.mq-cart').innerText(), /Al-Baqara\s+Ayat 8 of 286/);
  const en8 = JSON.parse(gunzipSync(readFileSync(new URL('tr/english_rwwad/2.json.gz', dir))))[7]; await bp.waitForFunction(x => document.querySelector('.mq-trtext')?.textContent.includes(x), Array.isArray(en8) ? en8[0] : en8);
  const shut = () => bp.locator('.mq-sheet .iconbtn').first().click(), fs = () => bp.$eval('.mq-text', e => parseFloat(getComputedStyle(e).fontSize)), small = await fs();
  await bp.click('[data-t="bookmark"]'); for (const k of ['aya', 'page', 'fav']) await bp.click(`.mq-sheet [data-k="${k}"]`); await shut();
  await bp.click('[data-t="size"]'); for (let i = 0; i < 3; i++) await bp.click('[data-sz="+"]'); await bp.click('[data-v="one"]'); await shut(); assert.ok(await fs() > small * 1.4);
  await bp.click('[data-t="colours"]'); assert.equal(await bp.locator('.mq-col').count(), 10); await bp.click('[data-c="emerald"]'); await shut(); await shot(bp, 'mushaf');
  await bp.reload(); await bp.waitForSelector('.mq.ready .mq-page'); assert.deepEqual([await bp.locator('.mq').getAttribute('data-th'), await bp.locator('.mq-page').count()], ['emerald', 1]); assert.ok(await fs() > small * 1.4);
  assert.deepEqual(await bp.evaluate(() => ['pmarks', 'favs'].map(k => localStorage.getItem('alfrzo.quran.' + k))), ['[3]', '[[2,8]]']);
  await bp.click('[data-t="bookmark"]'); assert.equal(await bp.locator('.mq-sheet [data-k="aya"]').getAttribute('aria-pressed'), 'true', 'the ayah is still bookmarked'); await shut();
  // to any page, by the list and by the search; full screen and back
  await bp.click('[data-t="index"]'); await bp.click('.mq-seg [data-v="page"]'); await bp.fill('.mq-pagego input[type="number"], .mq-pagego input[inputmode="numeric"]', '604'); await bp.click('.mq-pagego button[type="submit"]'); await at('^Page 604 of 604'); assert.ok(await bp.locator('.mq-turn.next').isDisabled());
  await bp.click('[data-t="search"]'); await bp.fill('.mq-find input', '2:255'); await bp.locator('.mq-sheet .mq-row, .mq-sheet .mq-hit').first().click(); await at('^Page 42 of 604'); assert.match(await bp.locator('.mq-cart').innerText(), /Ayat 255 of 286/);
  await bp.click('[data-t="full"]'); await bp.waitForSelector('body > .mq.full'); await bp.click('[data-fb="next"]'); await at('Page 43 of 604'); await bp.click('[data-fb="exit"]'); await bp.waitForSelector('main .mq:not(.full)');
  await b.ctx.close();
  const hi = await open('hi', '/quran'); assert.equal(await hi.page.locator('h1').textContent(), 'क़ुरआन मजीद');
  const r = await fetch(stack.url + '/quran/36'); assert.equal(r.status, 200); assert.match(await r.text(), new RegExp(`<title>सूरह ${index.surahs[35].name}`));
  await hi.ctx.close();
  assert.deepEqual(errors, []);
});

test('T11b: the Quran page of the design - verse of the day in three languages, menu, tafsir, recitation, night mode, offline copy, share', async () => {
  const { readFileSync } = await import('node:fs'); const { gunzipSync } = await import('node:zlib');
  const data = f => JSON.parse(gunzipSync(readFileSync(new URL('../../public/data/quran/' + f, import.meta.url))));
  // the recordings are on another site: a short silent sound stands in for them here
  const wav = Buffer.alloc(44 + 1600); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 1600, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(1600, 40); wav.fill(128, 44);
  const heard = []; let broken = false;
  const { ctx, page } = await open('en', '/quran', {}, p => p.route('https://cdn.islamic.network/**', r => { heard.push(new URL(r.request().url()).pathname); return broken ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }); }));
  await page.waitForSelector('.qn-tr');
  const [ds, dv] = (await page.locator('.qr-day').getAttribute('href')).match(/^\/quran\/(\d+)#v-(\d+)$/).slice(1).map(Number);
  const tr = id => { const x = data(`tr/${id}/${ds}.json.gz`)[dv - 1]; return Array.isArray(x) ? x[0] : x; };
  assert.deepEqual(await page.locator('.qn-tr p').evaluateAll(a => a.map(x => [x.lang, x.textContent])), [['hi', tr('hindi_omari')], ['ur', tr('urdu_junagarhi')], ['en', tr('english_rwwad')]]);
  assert.match(await page.locator('.qn-trsrc').innerText(), /Azizul Haq Al-Omari \(1\.1\.5\).*Muhammad Junagarhi \(1\.1\.3\).*Rowwad Translation Center \(1\.0\.22\) · QuranEnc\.com/);
  // the menu of the design leads to real pages
  assert.deepEqual(await page.locator('.in-page > a').evaluateAll(a => a.map(x => x.getAttribute('href'))), ['/', '/quran', '/hadith', '/dua']);
  await page.click('.in-page summary'); assert.equal(await page.locator('.in-page .qn-menu a:visible').count(), 8);
  // above the white book the opened menu is light too, in both modes of the site: its words can be read
  const sum = c => c.match(/[\d.]+/g).slice(0, 3).reduce((a, x) => a + +x, 0); const [ink, ground] = (await page.locator('.in-page .qn-menu a').first().evaluate(e => [getComputedStyle(e).color, getComputedStyle(e.parentElement).backgroundColor])).map(sum); assert.ok(ground - ink > 400, `menu: ${ink} on ${ground}`);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.in-page .qn-menu a:visible').count(), 0);
  assert.equal(await page.locator('.qn-tile').count(), 6);

  // tafsir: starts at the verse of the day, as in the data, with its source; Urdu and Arabic; next verse; open in the surah
  await page.click('[data-f="tafsir"]'); await page.waitForSelector('.qt-text');
  assert.equal(await page.locator('.qt-text').textContent(), data(`tafsir/hindi_mokhtasar/${ds}.json.gz`)[dv - 1]);
  assert.equal(await page.locator('.qt-ar').textContent(), data(`${ds}.json.gz`)[dv - 1]);
  assert.match(await page.locator('.qt-src').innerText(), /Al-Mukhtasar in Interpreting the Noble Quran · Tafsir Center for Quranic Studies · version 1\.0\.0 · QuranEnc\.com · unchanged/);
  assert.ok(!/null|undefined/.test(await page.locator('.qn-sheet').innerText()));
  await page.selectOption('.qt-sheet select >> nth=0', '112'); await page.click('[data-tafsir="urdu_saadi"]');
  await page.waitForFunction(() => document.querySelector('.qt-text')?.lang === 'ur');
  const row = v => data('tafsir/urdu_saadi/112.json.gz').find(r => r[2] === 'a' && r[0] === v)[3];
  assert.equal(await page.locator('.qt-text').first().textContent(), row(1));
  await page.click('.qt-nav button >> nth=2'); await page.waitForFunction(x => document.querySelector('.qt-text')?.textContent === x, row(2));
  await page.click('.qt-nav .gold'); await page.waitForSelector('#v-2.hl'); assert.equal(await page.locator('.qn-sheet').count(), 0);
  await page.click('#v-3 .qr-tafsir'); await page.waitForFunction(x => document.querySelector('.qt-text')?.textContent === x, row(3));   // the choice is kept
  await page.keyboard.press('Escape');

  // recitation: the Bismillah first, then the verses one after the other to the end of the surah, each marked while heard
  // (the players are noted, so that a recitation that stops half way says where and why)
  await page.evaluate(() => {
    const A = window.Audio, log = window.audioLog = [], all = window.audioAll = []; window.Audio = function (...a) { const e = new A(...a), i = all.push(e); for (const n of ['play', 'playing', 'pause', 'ended', 'error', 'stalled', 'waiting']) e.addEventListener(n, () => log.push(`${Math.round(performance.now())} ${i} ${n} ${e.src.split('/').pop()}`)); return e; };
    window.Audio.prototype = A.prototype;
  });
  await page.click('.qn-listen'); await page.waitForSelector('.qa-bar');
  await page.waitForSelector('text=The surah is finished', { timeout: 15000 }).catch(async e => {
    const at = await page.evaluate(() => ({ now: Math.round(performance.now()), bar: document.querySelector('.qa-bar')?.innerText, toasts: document.getElementById('toasts')?.textContent, players: window.audioAll.map(a => ({ src: a.src.split('/').pop(), paused: a.paused, ended: a.ended, at: a.currentTime, of: a.duration, ready: a.readyState, net: a.networkState, error: a.error?.message })), log: window.audioLog.slice(-30) }));
    e.message += `\nasked for: ${heard.map(x => x.split('/').pop())}\n${JSON.stringify(at)}`; throw e;
  });
  assert.deepEqual([...new Set(heard)], [1, 6222, 6223, 6224, 6225].map(n => `/quran/audio/128/ar.alafasy/${n}.mp3`));
  assert.equal(await page.locator('.qa-where').innerText(), 'Al-Ikhlaas 112:4'); assert.equal(await page.locator('#v-4.sung').count(), 1);
  // another reciter, from one verse, is kept; the bar stays on other pages and can be closed
  heard.length = 0; await page.selectOption('.qa-bar .qa-rec', 'ar.husary'); await page.click('#v-2 .qr-play'); await page.waitForFunction(() => document.querySelector('.qa-where').textContent.endsWith('112:3'));
  assert.equal(heard[0], '/quran/audio/128/ar.husary/6223.mp3');
  await page.click('nav.bottomnav a[href="/learn"]'); await page.waitForSelector('.ln-big'); assert.equal(await page.locator('.qa-bar').count(), 1);
  assert.equal(await page.evaluate(() => document.body.classList.contains('qn-night')), true, 'the night look is on every page');
  await page.click('.qa-close'); assert.equal(await page.locator('.qa-bar').count(), 0);
  // a recording that is missing: the other size is tried, then a message
  broken = true; heard.length = 0; await page.goto(stack.url + '/quran'); await page.waitForSelector('.qn-tile');
  await page.click('[data-f="audio"]'); assert.equal(await page.locator('.qn-form .qa-rec').inputValue(), 'ar.husary');
  await page.selectOption('.qn-form select[aria-label="Surah"]', '9'); await page.fill('.qn-form input', '500'); await page.click('.qn-form button[type="submit"]');
  assert.equal(await page.locator('.qa-bar').count(), 0, 'surah 9 has no verse 500: the form is not sent');
  await page.fill('.qn-form input', '129'); await page.click('.qn-form button[type="submit"]');
  await page.waitForSelector('text=The recitation could not be played.');
  assert.deepEqual(heard, ['/quran/audio/128/ar.husary/1364.mp3', '/quran/audio/64/ar.husary/1364.mp3'], '9:129, the last verse of the surah');
  await page.click('.qa-close');
  // from the book: the chosen ayah, marked on the page while it is heard; Arabic first, then the translation if that is wanted
  broken = false; heard.length = 0; await page.evaluate(() => localStorage.setItem('alfrzo.quran.audio', JSON.stringify({ what: 'both', voice: 'ur' })));
  await page.goto(stack.url + '/quran?v=2:255'); await page.waitForSelector('.mq.ready .mq-page'); await page.click('.mq-play'); await page.waitForFunction(() => /2:256$/.test(document.querySelector('.qa-where')?.textContent));
  assert.deepEqual([...new Set(heard)].slice(0, 2), ['/quran/audio/128/ar.husary/262.mp3', '/quran/audio/64/ur.khan/262.mp3']); await page.waitForSelector('.mq-a[data-a="2:256"].sung'); await page.click('.qa-close');
  await page.evaluate(() => localStorage.removeItem('alfrzo.quran.audio')); await page.goto(stack.url + '/quran'); await page.waitForSelector('.qn-tile');

  // night mode: on at first, kept, also on the surah page
  const looks = () => page.evaluate(() => ['qn-night', 'qn-day'].filter(c => document.body.classList.contains(c)).join());
  assert.equal(await looks(), 'qn-night');
  await page.click('[data-f="night"]'); assert.equal(await looks(), 'qn-day'); assert.equal(await page.locator('[data-f="night"]').getAttribute('aria-pressed'), 'false');
  await page.goto(stack.url + '/quran/1'); await page.waitForSelector('.qr-aya'); assert.equal(await looks(), 'qn-day');
  await page.click('.qn-nightbtn'); assert.equal(await looks(), 'qn-night');

  // share: the address of the page; bookmarks: a hint while there are none
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qn-tile');
  await page.evaluate(() => { navigator.share = async x => { window.shared = x; }; });
  await page.click('[data-f="share"]'); assert.equal((await page.evaluate(() => window.shared)).url, stack.url + '/quran');
  await page.click('[data-f="marks"]'); await page.waitForSelector('text=No bookmarks yet.');

  // offline copy: every file of the chosen parts is really in the cache the service worker reads; removable
  await page.click('[data-f="download"]'); await page.waitForSelector('.qo-size'); await page.waitForFunction(() => document.querySelectorAll('[data-pick="tf"] option').length === 4);
  await page.selectOption('[data-pick="tr"]', 'hindi_omari'); await page.selectOption('[data-pick="tf"]', 'hindi_mokhtasar');
  assert.match(await page.locator('.qo-size').innerText(), /^about 2\.9 MB$/);
  await page.click('.qn-form button[type="submit"]'); await page.waitForSelector('[data-saved="hindi_mokhtasar"]', { timeout: 60000 });
  assert.deepEqual(await page.locator('[data-saved]').evaluateAll(a => a.map(x => x.dataset.saved)), ['arabic', 'hindi_omari', 'hindi_mokhtasar']);
  const kept = () => page.evaluate(async () => (await (await caches.open('alfrzo-read-v1')).keys()).map(r => new URL(r.url).pathname));
  const files = await kept(); for (let n = 1; n <= 114; n++) for (const f of [`${n}`, `tr/hindi_omari/${n}`, `tafsir/hindi_mokhtasar/${n}`]) assert.ok(files.includes(`/data/quran/${f}.json.gz`), f);
  for (const f of ['/fonts/UthmanicHafs-v3.ttf', '/data/quran/mushaf/index.json', ...Array.from({ length: 31 }, (_, i) => `/data/quran/mushaf/${i + 1}.json.gz`)]) assert.ok(files.includes(f), f);
  await page.click('.qo-remove'); await page.waitForSelector('text=The saved copy is removed'); assert.equal((await kept()).filter(f => /^\/(data|img)\/quran\//.test(f)).length, 0);
  await shot(page, 'quran-design');
  await ctx.close();
  // Urdu page: Urdu words and right to left; the tafsir opens in Urdu
  const ur = await open('ur', '/quran'); await ur.page.waitForSelector('.qn-tile'); assert.equal(await ur.page.locator('h1').textContent(), 'قرآن مجید');
  await ur.page.click('[data-f="tafsir"]'); await ur.page.waitForSelector('.qt-text[lang="ur"]'); assert.equal(await ur.page.locator('.qt-noen').count(), 0); await ur.ctx.close();
});

test('T11c: the design on every page, the same one in both modes (only the colours change) - night: no light surface left; no page wider than the screen, the switch in the side menu is kept, no open Quran behind the HARAM sign', async () => {
  const { ctx, page } = await open('en', '/'); await page.setViewportSize({ width: 390, height: 844 });
  // the big picture is asked for with the page, only the one this screen shows (phones: the small one), and not the old one
  const heroes = new Set(); page.on('request', r => { const p = new URL(r.url()).pathname; if (/\/hero[^/]*\.webp$/.test(p)) heroes.add(p); });
  // surfaces of the page that are light (the small frames of the Learn drawings are meant to be, and the glass cards of the
  // articles with their headings: the owner's picture, the same in both modes)
  const look = () => page.evaluate(() => {
    const rgb = s => [...s.matchAll(/rgba?\(([^)]+)\)|color\(srgb ([^)]+)\)/g)].map(m => { const v = (m[1] || m[2]).split(/[ ,/]+/).map(Number); return m[2] ? [...v.slice(0, 3).map(x => x * 255), v[3] ?? 1] : [...v.slice(0, 3), v[3] ?? 1]; }).filter(c => c[3] > 0.5);
    const lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const light = new Set();
    for (const e of document.querySelectorAll('body *')) {
      const b = e.getBoundingClientRect(); if (b.width * b.height < 2500 || e.closest('svg,.sr-only,.skip,.ln-pic,.ln-rc,.glass,.lb-hl')) continue;
      const s = getComputedStyle(e); if (s.visibility === 'hidden') continue;
      const c = s.backgroundImage.includes('gradient') ? rgb(s.backgroundImage) : s.backgroundImage === 'none' ? rgb(s.backgroundColor) : [];
      if (c.length && c.reduce((t, x) => t + lum(x), 0) / c.length > 0.62) light.add(e.className || e.tagName);
    }
    return { light: [...light], wider: document.documentElement.scrollWidth > document.documentElement.clientWidth, mode: ['qn-night', 'qn-day'].filter(c => document.body.classList.contains(c)).join() };
  });
  // "Night Mode" off: everything stays where it is and as big as it is, only the colours change
  const twin = () => page.evaluate(() => {
    const still = document.createElement('style'); still.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.append(still);
    const all = [...document.querySelectorAll('.topbar, .topbar *, main, main *, .footwrap, .footwrap *, .bottomnav, .bottomnav *')].filter(e => !e.closest('svg *,option')), body = document.body.classList;
    const boxes = () => all.map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, getComputedStyle(e).display]; });
    const night = boxes(), dark = getComputedStyle(document.body).backgroundColor; body.replace('qn-night', 'qn-day'); const day = boxes(), light = getComputedStyle(document.body).backgroundColor;
    const wider = document.documentElement.scrollWidth > document.documentElement.clientWidth; body.replace('qn-day', 'qn-night'); still.remove();
    const moved = all.filter((e, i) => night[i].some((v, k) => (k < 4 ? Math.abs(v - day[i][k]) > 1 : v !== day[i][k]))).map(e => e.className?.baseVal ?? e.className ?? e.tagName);
    return { moved: moved.slice(0, 5), wider, recoloured: dark !== light };
  });
  const seen = { '/learn': '.ln-row', '/hadith': '.hd-coll', '/dua': '.du-cat', '/asma-ul-husna': '.an-grid .an-card', '/rulings': '.rl-card', '/rulings/haram': '.rl-card', '/daily': '.dy-card', '/tasbeeh': '.tb-btn', '/calendar': '.day.now', '/categories': 'main h1', '/qa': 'main .chip', '/search': '.searchbar', '/login': 'form.card' };
  // Home is the owner's picture (design v6), light in both modes, with one banner picture: the size this screen needs
  await page.goto(stack.url + '/'); await page.waitForSelector('.h8-tool'); assert.equal((await look()).mode, 'qn-day'); assert.equal((await look()).wider, false); assert.deepEqual([...heroes], ['/img/home9/hero.webp']);
  for (const [path, sel] of Object.entries(seen)) {
    await page.goto(stack.url + path); await page.waitForSelector(sel);
    assert.deepEqual(await look(), { light: [], wider: false, mode: 'qn-night' }, path);
    assert.deepEqual(await twin(), { moved: [], wider: false, recoloured: true }, path + ': the same design in both modes');
    if (path === '/learn') assert.deepEqual(await page.evaluate(() => { const c = document.querySelector('.lb-card.glass'), body = document.body.classList, look = () => ['background-image', 'color'].map(k => getComputedStyle(c).getPropertyValue(k)).join(); const night = look(); body.replace('qn-night', 'qn-day'); const day = look(); body.replace('qn-day', 'qn-night'); return night === day; }), true, 'the glass is the same in both modes');
    if (path === '/rulings/haram') assert.doesNotMatch(await page.evaluate(() => getComputedStyle(document.querySelector('.rl-hero'), '::after').backgroundImage), /quran\/hero/, 'an open Quran is not shown behind the sign');
  }
  // the zakat page is the owner's picture, light in both modes; the page around it changes
  await page.goto(stack.url + '/zakat'); await page.waitForSelector('main input'); const zk = await look(); assert.deepEqual([zk.wider, zk.mode], [false, 'qn-night']); assert.ok(zk.light.every(c => /^zk/.test(c)), 'light outside the picture: ' + zk.light); assert.deepEqual(await twin(), { moved: [], wider: false, recoloured: true });
  // phones: a long page title is shown whole, and a switch that is off is still seen
  for (const w of [320, 360, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    for (const path of ['/refund', '/call-test']) {
      await page.goto(stack.url + path); await page.waitForSelector('.page-title h1');
      assert.deepEqual(await page.locator('.page-title h1').evaluate(h => [h.scrollHeight - h.clientHeight > 2, h.scrollWidth - h.clientWidth > 2]), [false, false], `${path} title at ${w}`);
    }
  }
  await page.goto(stack.url + '/signup'); const sw = page.locator('.switch input').first(); await sw.waitFor();
  const ground = () => sw.evaluate(e => getComputedStyle(e).backgroundColor); assert.equal(await sw.isChecked(), false);
  const off = await ground(); assert.match(off, /^rgb\(/, 'the track of a switch that is off is drawn'); await sw.check(); await page.waitForFunction(o => getComputedStyle(document.querySelector('.switch input')).backgroundColor !== o, off);
  await page.setViewportSize({ width: 390, height: 844 });
  // the band at the end is not shown before the page is there (it would stand high up and then jump down)
  await page.goto(stack.url + '/zakat'); await page.waitForSelector('main input'); await page.waitForFunction(() => !document.querySelector('main .skeleton'));
  assert.deepEqual(await page.evaluate(() => {
    const main = document.querySelector('main'), seen = () => getComputedStyle(document.querySelector('.footwrap > .qn-foot')).visibility;
    const there = seen(), ph = document.createElement('div'); ph.className = 'skeleton'; main.append(ph); const waiting = seen(); ph.remove();
    const kept = [...main.childNodes]; main.replaceChildren(); const empty = seen(); main.append(...kept); return [there, waiting, empty, seen()];
  }), ['visible', 'hidden', 'hidden', 'visible']);
  // the list of all questions: its picture is there and leads to asking; a list of one topic goes without it
  await page.goto(stack.url + '/qa'); await page.waitForFunction(() => document.querySelector('.qa-hero img')?.naturalWidth > 0);
  assert.deepEqual(await page.locator('.qa-hero').evaluate(e => [e.querySelector('h2').textContent, e.querySelector('a.btn').getAttribute('href')]), ['Questions & answers', '/ask']);
  await page.goto(stack.url + '/qa?cat=quran'); await page.waitForSelector('main .chip[aria-pressed="true"]'); assert.equal(await page.locator('main h1').innerText(), 'Quran'); assert.equal(await page.locator('.qa-hero').count(), 0);
  // the switch of the side menu: the light look, kept on the next page and after loading again; and back
  await page.goto(stack.url + '/'); await page.waitForSelector('.h8-tool');
  await page.click('.topbar .iconbtn.menu'); await page.click('.drawer .dl.night'); assert.equal(await page.locator('.drawer .dl.night').getAttribute('aria-pressed'), 'false');
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.ln-row'); assert.equal((await look()).mode, 'qn-day');
  await page.goto(stack.url + '/'); await page.waitForSelector('.h8-tool'); assert.equal((await look()).mode, 'qn-day');
  assert.deepEqual(await page.evaluate(() => ['.h9-hero', '.h8-tools', '.h8-verse', '.footwrap > .qn-foot'].map(s => document.querySelector(s).getBoundingClientRect().height > 20)), [true, true, true, true], 'light: the banner, the tools, the verse and the band at the end');
  // the picture at the end of the pages is the owner's, whole: in English with its own words, in the other languages the line stands inside its frame
  const foot = async pg => { await pg.locator('.footwrap > .qn-foot').scrollIntoViewIfNeeded(); await pg.waitForFunction(() => document.querySelector('.qn-foot img').naturalWidth > 0); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(300);
    return pg.evaluate(() => { const f = document.querySelector('.qn-foot'), b = f.getBoundingClientRect(), i = f.querySelector('img'), w = f.querySelector('p span'), r = document.createRange(); if (w) r.selectNodeContents(w); const q = w && r.getBoundingClientRect(), at = (v, a, z) => v >= a - 1 && v <= z + 1;
      return [i.currentSrc.split('/').pop(), i.alt, w ? w.textContent : '', w ? at(q.left, b.left + b.width * 0.3, b.right) && at(q.right, b.left, b.left + b.width * 0.745) && at(q.top, b.top + b.height * (document.documentElement.lang === 'ur' ? 0.18 : 0.24), b.bottom) && at(q.bottom, b.top, b.top + b.height * 0.72) : true, Math.abs(b.width / b.height - 2004 / 785) < 0.03]; }); };
  assert.deepEqual(await foot(page), ['light-en-s.webp', 'Let the Quran be the light of your life', '', true, true]);
  await page.setViewportSize({ width: 1280, height: 900 }); await page.reload(); await page.waitForSelector('.h8-tool'); assert.equal((await foot(page))[0], 'light-en.webp'); await page.setViewportSize({ width: 390, height: 844 }); await page.reload(); await page.waitForSelector('.h8-tool');
  await Promise.all([['hi', 'क़ुरआन'], ['ur', 'قرآن'], ['ar', 'القرآن'], ['ml', 'ഖുർആൻ'], ['ta', 'குர்ஆன்'], ['or', 'କୁରଆନ']].map(async ([l, word], i) => {
    const o = await open(l, '/learn'); await o.page.setViewportSize({ width: i % 2 ? 320 : 390, height: 844 }); await o.page.waitForSelector('.qn-foot p'); const f = await foot(o.page);
    assert.deepEqual([f[0], f[1], f[3], f[4], await o.page.locator('.qn-foot b').textContent()], ['light-s.webp', '', true, true, word], `${l}: ${f}`); await o.ctx.close();
  }));
  await page.click('.topbar .iconbtn.menu'); await page.click('.drawer .dl.night'); assert.equal((await look()).mode, 'qn-day', 'Home keeps the colours of the picture');
  await page.click('.drawer a[href="/rulings"]'); await page.waitForSelector('.rl-card'); assert.equal((await look()).mode, 'qn-night');
  // wide screens: the menu of the design stands in the header, with the entry of the page marked
  await page.setViewportSize({ width: 1366, height: 860 }); await page.goto(stack.url + '/hadith'); await page.waitForSelector('.hd-coll');
  assert.equal(await page.locator('.qn-nav.in-top a[aria-current="page"]:visible').innerText(), 'Hadith');
  await ctx.close();
});

test('T12: Quran translations (QuranEnc.com) - by default in the app\'s language, exactly as in the data, footnotes, verse of the day, Urdu right to left, Arabic only, credit and version', async () => {
  const { readFileSync } = await import('node:fs'); const { gunzipSync } = await import('node:zlib');
  const dir = new URL('../../public/data/quran/tr/', import.meta.url);
  const list = JSON.parse(readFileSync(new URL('index.json', dir))), tr = (id, n) => JSON.parse(gunzipSync(readFileSync(new URL(`${id}/${n}.json.gz`, dir))));
  const shown = page => page.$$eval('.qr-aya', els => els.map(e => [e.querySelector('.qr-tr')?.textContent ?? null, e.querySelector('.qr-fn')?.textContent ?? null]));
  const want = (id, n) => tr(id, n).map(x => Array.isArray(x) ? x : [x, null]);
  const { ctx, page } = await open('en', '/quran/1');
  await page.waitForSelector('.qr-tr');
  assert.equal(await page.locator('.qr-trsel').inputValue(), 'english_rwwad', 'English app: the English translation');
  assert.deepEqual(await shown(page), want('english_rwwad', 1), 'text and footnotes as in the data');
  const en = list.find(x => x.id === 'english_rwwad');
  const credit = await page.locator('.qr-trsrc').innerText();
  assert.ok(credit.includes(en.title) && credit.includes(`version ${en.version}`) && credit.includes('QuranEnc.com'), credit);
  assert.equal(await page.locator('.qr-trsrc a').first().getAttribute('href'), en.url);
  assert.equal(await page.locator('.qr-trsrc a').nth(1).getAttribute('href'), '/data/quran/tr/english_rwwad/INFO.txt');
  await shot(page, 'quran-tr-en');
  // the verse of the day, with the same translation, on /quran and on Learn
  const quranIx = JSON.parse(readFileSync(new URL('../index.json', dir)));
  let k = Math.floor(Date.UTC(2026, 11, 9) / 864e5) % 6236, ds = 1; while (k >= quranIx.surahs[ds - 1].ayas) { k -= quranIx.surahs[ds - 1].ayas; ds++; }
  const dayTr = id => { const x = tr(id, ds)[k]; return Array.isArray(x) ? x[0] : x; };
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-day .qr-tr');
  assert.equal(await page.locator('.qr-day .qr-tr').textContent(), dayTr('english_rwwad'));
  assert.match(await page.locator('.qr-day .qr-daysrc').innerText(), /English Translation - Rowwad Translation Center · QuranEnc\.com/);
  await page.goto(stack.url + '/learn'); await page.waitForSelector('.ln-aya .qr-tr');
  assert.equal(await page.locator('.ln-aya .qr-tr').textContent(), dayTr('english_rwwad'));
  await page.goto(stack.url + '/quran/1'); await page.waitForSelector('.qr-tr');
  await page.selectOption('.qr-trsel', 'urdu_junagarhi');
  await page.waitForFunction(() => document.querySelector('.qr-tr')?.dir === 'rtl');
  assert.deepEqual(await shown(page), want('urdu_junagarhi', 1));
  assert.equal(await page.locator('.qr-tr').first().getAttribute('lang'), 'ur');
  await shot(page, 'quran-tr-ur');
  // the choice is kept, also for other surahs
  await page.goto(stack.url + '/quran/112'); await page.waitForSelector('.qr-tr');
  assert.equal(await page.locator('.qr-trsel').inputValue(), 'urdu_junagarhi'); assert.deepEqual(await shown(page), want('urdu_junagarhi', 112));
  await page.selectOption('.qr-trsel', 'none');
  await page.waitForFunction(() => !document.querySelector('.qr-tr'));
  assert.ok(await page.locator('.qr-trsrc').isHidden());
  await page.reload(); await page.waitForSelector('.qr-aya'); assert.equal(await page.locator('.qr-tr').count(), 0, 'Arabic only is kept');
  await page.goto(stack.url + '/quran'); await page.waitForSelector('.qr-day .qr-ar'); assert.equal(await page.locator('.qr-day .qr-tr').count(), 0, 'Arabic only on the card too');
  await ctx.close();
  // a verse link does not wait for the translation: the verse first, the translation when it comes, still at the verse
  const slow = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await slow.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'hi'); } catch {} });
  const sp = await slow.newPage(); sp.on('pageerror', e => errors.push(`T12 slow: ${e.message}`));
  await sp.route('**/data/quran/tr/hindi_omari/2.json.gz', async r => { await new Promise(x => setTimeout(x, 2500)); await r.continue(); });
  await sp.goto(stack.url + '/quran/2#v-255'); await sp.waitForSelector('#v-255.hl');
  assert.equal(await sp.locator('.qr-tr').count(), 0, 'jumped before the translation arrived');
  assert.match(await sp.evaluate(() => localStorage.getItem('alfrzo.quran.last') || ''), /"v":255\}/, 'reading position saved at once');
  await sp.waitForSelector('#v-255 .qr-tr');
  // (smooth scrolling takes a moment)
  const back = await sp.waitForFunction(() => { const t = document.getElementById('v-255').getBoundingClientRect().top; return t >= -5 && t < 200; }, null, { timeout: 6000 }).then(() => true, () => false);
  assert.ok(back, `still at 2:255 after the translation came (top ${await sp.locator('#v-255').evaluate(el => Math.round(el.getBoundingClientRect().top))})`);
  await slow.close();
  const hi = await open('hi', '/quran/2#v-255'); await hi.page.waitForSelector('#v-255 .qr-tr');
  assert.equal(await hi.page.locator('.qr-trsel').inputValue(), 'hindi_omari', 'Hindi app: the Hindi translation');
  const v = tr('hindi_omari', 2)[254];
  assert.equal(await hi.page.locator('#v-255 .qr-tr').innerText(), Array.isArray(v) ? v[0] : v);
  assert.equal(await hi.page.locator('.qr-aya .qr-tr').count(), 286);
  await shot(hi.page, 'quran-tr-hi', false);
  await hi.ctx.close();
  assert.deepEqual(errors, []);
});

test('T13: search in the Quran - Arabic and the chosen translation, results link to the verse, kept in the address', async () => {
  const { ctx, page } = await open('en', '/quran');
  await page.waitForSelector('.qr-list .qr-row');
  await page.click('button[data-tab="search"]'); assert.ok(await page.locator('.qr-list').isHidden());
  await page.fill('.qr-vsearch input', 'a'); await page.click('.qr-vsearch button[type="submit"]');
  await page.waitForSelector('text=Type at least 2 letters.');
  await page.fill('.qr-vsearch input', 'patience'); await page.click('.qr-vsearch button[type="submit"]');
  await page.waitForSelector('.qr-hit');
  assert.match(await page.locator('.qr-hitcount').innerText(), /^\d+ verses found$/);
  assert.equal(new URL(page.url()).search, '?q=patience');
  await page.fill('.qr-vsearch input', 'الله الصمد'); await page.click('.qr-vsearch button[type="submit"]');
  await page.waitForSelector('text=1 verse found'); assert.equal(await page.locator('.qr-hit').count(), 1);
  await page.fill('.qr-vsearch input', 'patience'); await page.click('.qr-vsearch button[type="submit"]');
  await page.waitForSelector('text=/^\\d+ verses found$/');
  const first = page.locator('.qr-hit').first();
  assert.match((await first.locator('.qr-hittr').innerText()).toLowerCase(), /patien/);
  assert.equal(await page.locator('.qr-hit[href="/quran/2#v-153"]').count(), 1);
  await shot(page, 'quran-search');
  await page.click('.qr-hit[href="/quran/2#v-153"]'); await page.waitForSelector('#v-153.hl');
  // Arabic without marks finds the verse with marks; the address opens the search directly
  await page.goto(stack.url + '/quran?q=' + encodeURIComponent('الرحمن الرحيم')); await page.waitForSelector('.qr-hit');
  assert.equal(await page.locator('.qr-vsearch input').inputValue(), 'الرحمن الرحيم');
  assert.equal(await page.locator('button[data-tab="search"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.qr-hit[href="/quran/1#v-1"]').count(), 1);
  await page.fill('.qr-vsearch input', 'zzqqxx'); await page.click('.qr-vsearch button[type="submit"]'); await page.waitForSelector('text=No verse found.');
  await ctx.close();
  const hi = await open('hi', '/quran?q=' + encodeURIComponent('सब्र')); await hi.page.waitForSelector('.qr-hit');
  assert.equal(await hi.page.locator('.qr-hit .qr-hittr').first().getAttribute('lang'), 'hi');
  assert.ok((await hi.page.locator('.qr-hit .qr-hittr').first().innerText()).includes('सब्र'));
  await hi.ctx.close();
  assert.deepEqual(errors, []);
});

test('T14: khatam tracker - tick juz as read, progress kept on the device, untick, start again, a full khatam is counted', async () => {
  const { ctx, page } = await open('en', '/quran');
  await page.waitForSelector('.qr-list .qr-row');
  await page.click('button[data-tab="juzs"]');
  const progress = () => page.locator('.qr-ktext').innerText();
  assert.equal(await progress(), '0/30 juz read'); assert.ok(await page.locator('.qr-krestart').isHidden());
  await page.click('.qr-jread[data-j="1"]'); await page.waitForSelector('text=Juz 1 marked as read');
  await page.click('.qr-jread[data-j="2"]');
  assert.equal(await progress(), '2/30 juz read');
  assert.equal(await page.locator('.qr-jread[data-j="1"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.qr-jread[data-j="3"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('.qr-kbar').getAttribute('aria-valuenow'), '2');
  await page.reload(); await page.waitForSelector('.qr-list .qr-row'); await page.click('button[data-tab="juzs"]');
  assert.equal(await progress(), '2/30 juz read', 'kept after a reload');
  await page.click('.qr-jread[data-j="2"]'); assert.equal(await progress(), '1/30 juz read');
  await shot(page, 'quran-khatam');
  page.once('dialog', d => d.dismiss()); await page.click('.qr-krestart'); assert.equal(await progress(), '1/30 juz read', 'cancel keeps the marks');
  page.once('dialog', d => d.accept()); await page.click('.qr-krestart'); assert.equal(await progress(), '0/30 juz read');
  // all 30 = one khatam: the marks start again and the count goes up
  for (let j = 1; j <= 30; j++) await page.click(`.qr-jread[data-j="${j}"]`);
  await page.waitForSelector('text=MashaAllah! The whole Quran is read (1)');
  assert.equal(await progress(), '0/30 juz read'); assert.match(await page.locator('.qr-kdone').innerText(), /finished 1 times/);
  assert.equal(await page.locator('.qr-juz .card').count(), 30);
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('T15: search in a hadith collection - Arabic without vowel marks, found words marked, result opens the hadith, kept in the address', async () => {
  const { ctx, page } = await open('en', '/hadith/bukhari');
  await page.waitForSelector('.hd-search input');
  await page.fill('.hd-search input', 'ا'); await page.click('.hd-search button'); await page.waitForSelector('text=Type at least 2 letters.');
  // the first search loads the whole collection: a slow download shows what is happening
  await page.route('**/data/hadith/bukhari/all.json.gz', async r => { await new Promise(x => setTimeout(x, 800)); await r.continue(); });
  await page.fill('.hd-search input', 'إنما الأعمال بالنيات'); await page.click('.hd-search button');
  await page.waitForSelector('.hd-sload:has-text("Loading the whole collection")');
  await page.waitForSelector('.hd-hit'); assert.equal(await page.locator('.hd-sload').count(), 0);
  assert.match(await page.locator('.hd-hitcount').innerText(), /^\d+ hadith found$/);
  const first = page.locator('.hd-hit').first();
  assert.equal(await first.getAttribute('href'), '/hadith/bukhari/1#h-1');
  assert.equal(await first.locator('.hd-hitar').getAttribute('lang'), 'ar');
  const marks = await first.locator('mark').allInnerTexts();
  assert.ok(marks.length >= 3 && marks.some(m => /الْأَعْمَالُ/.test(m)), marks.join(' | '));
  assert.equal(new URL(page.url()).searchParams.get('q'), 'إنما الأعمال بالنيات');
  await shot(page, 'hadith-search');
  // many results: 40 at a time
  await page.fill('.hd-search input', 'قال'); await page.click('.hd-search button');
  await page.waitForSelector('text=The first 200 hadith; try more exact words');
  assert.equal(await page.locator('.hd-hit').count(), 40);
  await page.click('.hd-hits button:has-text("Show more hadith")'); assert.equal(await page.locator('.hd-hit').count(), 80);
  await page.fill('.hd-search input', 'zzqq'); await page.click('.hd-search button'); await page.waitForSelector('text=No hadith found.');
  // the same words in another collection
  assert.equal(await page.locator('.hd-also a').count(), 8);
  assert.equal(await page.locator('.hd-also a[data-c="muslim"]').getAttribute('href'), '/hadith/muslim?q=zzqq');
  // from /hadith (and the site search): choose a collection
  await page.goto(stack.url + '/hadith?q=' + encodeURIComponent('الدين النصيحة')); await page.waitForSelector('.hd-hsearch');
  assert.equal(await page.locator('.hd-hsearch input').inputValue(), 'الدين النصيحة');
  await page.selectOption('.hd-hsel', 'nawawi'); await page.click('.hd-hsearch button');
  await page.waitForSelector('.hd-hit'); assert.equal(new URL(page.url()).pathname, '/hadith/nawawi');
  // ?q= searches at once; a result opens the hadith in its book
  assert.equal(new URL(page.url()).searchParams.get('q'), 'الدين النصيحة'); assert.equal(await page.locator('.hd-hit').count(), 1); assert.equal(await page.locator('.hd-hitcount').innerText(), '1 hadith found');
  await page.click('.hd-hit'); await page.waitForSelector('.mq.ready .mq-page [data-h$=":7"].on');
  assert.equal(new URL(page.url()).pathname, '/hadith/nawawi/1');
  // all nine collections at once, only when chosen (a bigger download): grouped, a few each, a link to all
  await page.goto(stack.url + '/hadith'); await page.waitForSelector('.hd-hsearch');
  assert.match(await page.locator('.hd-hsel option[value="all"]').innerText(), /^All 9 \(6\.1 MB\)$/);
  await page.fill('.hd-hsearch input', 'الدين النصيحة'); await page.selectOption('.hd-hsel', 'all'); await page.click('.hd-hsearch button');
  await page.waitForSelector('text=Searched all 9 collections.');
  const u = new URL(page.url()); assert.equal(u.pathname, '/hadith'); assert.equal(u.searchParams.get('in'), 'all');
  assert.equal(await page.locator('.hd-hsel').inputValue(), 'all'); assert.ok(await page.locator('.hd-day').isHidden());
  const groups = await page.locator('.hd-group').evaluateAll(els => els.map(e => e.dataset.c));
  assert.ok(groups.includes('nawawi') && groups.length >= 2, groups.join(' '));
  assert.deepEqual(groups, ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'nawawi', 'qudsi', 'hadeethenc'].filter(c => groups.includes(c)), 'in the usual order');
  for (const c of groups) assert.ok(await page.locator(`.hd-group[data-c="${c}"] .hd-hit`).count() <= 5);
  assert.equal(await page.locator('.hd-group[data-c="nawawi"] .hd-hit').getAttribute('href'), '/hadith/nawawi/1#h-7');
  await page.goto(stack.url + '/hadith?in=all&q=' + encodeURIComponent('قال')); await page.waitForSelector('text=Searched all 9 collections.');
  const seeAll = page.locator('.hd-group[data-c="bukhari"] .hd-gall');
  assert.equal(await seeAll.getAttribute('href'), '/hadith/bukhari?q=' + encodeURIComponent('قال')); assert.match(await seeAll.innerText(), /See all 200\+/);
  assert.match(await page.locator('.hd-group[data-c="bukhari"] .hd-gh').innerText(), /200\+ hadith/);
  await shot(page, 'hadith-search-all');
  // without the service worker (it would answer from its cache, past the routes below):
  // one collection that cannot be loaded does not stop the others; it is named, with a retry
  const nc = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await nc.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  const np = await nc.newPage(); np.on('pageerror', e => errors.push(`T15 no-sw: ${e.message}`));
  await np.route('**/data/hadith/muslim/all.json.gz', r => r.abort());
  await np.goto(stack.url + '/hadith?in=all&q=' + encodeURIComponent('الدين النصيحة'));
  await np.waitForSelector('text=Could not load: Sahih Muslim.');
  assert.equal(await np.locator('.hd-group[data-c="nawawi"]').count(), 1, 'the collections after it were searched');
  await np.unroute('**/data/hadith/muslim/all.json.gz');
  await np.click('.hd-sload button'); await np.waitForSelector('text=Searched all 9 collections.');
  // on a collection page, a newer search wins over an older one still downloading
  await np.route('**/data/hadith/bukhari/all.json.gz', async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); });
  await np.goto(stack.url + '/hadith/bukhari'); await np.waitForSelector('.hd-search input');
  await np.fill('.hd-search input', 'إنما الأعمال'); await np.click('.hd-search button');
  await np.fill('.hd-search input', 'ا'); await np.click('.hd-search button'); await np.waitForSelector('text=Type at least 2 letters.');
  await np.waitForTimeout(2500);
  assert.equal(await np.locator('.hd-hit').count(), 0, 'the older search did not come back'); assert.ok(await np.locator('text=Type at least 2 letters.').isVisible());
  await nc.close();
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('T17: farz, wajib, sunnat in pictures: each ruling in its colours, named in Hindi, Urdu and English, search, tabs, every picture loads, the page of one act shows its source', async () => {
  const { readFileSync } = await import('node:fs'), { KINDS } = await import('../../public/js/rulingsdata.js');
  const byKind = Object.fromEntries(KINDS.map(({ k }) => [k, JSON.parse(readFileSync(new URL(`../../data/rulings/${k}.json`, import.meta.url), 'utf8'))])), actsOf = k => byKind[k], ACTS = Object.values(byKind).flat();
  const { ctx, page } = await open('hi', '/learn');
  await page.waitForSelector('.ln-big[data-k=rulings]'); await shot(page, 't17-learn', false);
  await page.click('.ln-big[data-k=rulings]'); await page.waitForSelector('.rl-card');
  assert.equal(await page.locator('.rl-sec').count(), 7);
  for (const { k } of KINDS) {      // each ruling with its first cards and a way to all of them
    const n = actsOf(k).length, sec = page.locator(`.rl-sec[data-k=${k}]`);
    assert.equal(await sec.locator('.rl-card').count(), n > 8 ? 8 : Math.min(n, 5), k);
    if (n > 8) assert.match(await sec.locator('a.rl-grow').innerText(), new RegExp(`\\(${n}\\)`), k);
  }
  const theme = () => page.evaluate(() => document.body.className.match(/rl-on-\w+/)?.[0] || '');
  assert.equal(await theme(), 'rl-on-all');
  for (const k of KINDS) {
    await page.click(`.rl-tab[href="/rulings/${k.k}"]`); await page.waitForSelector(`.rl-tab[href="/rulings/${k.k}"][aria-current=page]`);
    const acts = actsOf(k.k); await page.waitForSelector('.rl-list .rl-card');
    if (acts.length > 24) {      // a long list: 24 cards, then more with each tap
      assert.equal(await page.locator('.rl-card').count(), 24); assert.equal(await page.locator('.rl-chips .rl-chip').first().locator('i').innerText(), String(acts.length));
      while (await page.locator('.rl-list .rl-grow').isVisible()) await page.click('.rl-list .rl-grow');
    } else assert.equal(await page.locator('.rl-chips').count(), 0);
    assert.equal(await theme(), 'rl-on-' + k.k);
    assert.deepEqual(await page.locator('.rl-card').evaluateAll(l => l.map(e => e.id)), acts.map(a => 'r-' + a.id));
    assert.deepEqual(await page.locator('.rl-num').allInnerTexts(), acts.map((_, i) => String(i + 1)));
    const h1 = await page.locator('h1').innerText(); assert.ok(h1.includes(k.name[2]) && h1.includes(k.name[1]), h1);
    assert.deepEqual(await page.locator('.rl-mean p').allInnerTexts(), k.mean.slice(0, 3));
    const first = page.locator('.rl-card').first(); assert.equal(await first.locator('.rl-names b').innerText(), acts[0].ro); assert.deepEqual(await first.locator('.rl-names span').allInnerTexts(), acts[0].name);
    assert.equal(await page.locator('.rl-sign').count(), k.do && k.k !== 'halal' ? 0 : 1);
    await page.waitForSelector('.rl-verse .rl-ar');
    const broken = await page.evaluate(async () => {
      const l = [...document.querySelectorAll('.rl-pic img')]; l.forEach(i => { i.loading = 'eager'; }); await Promise.all(l.map(i => i.decode().catch(() => {})));
      const hero = getComputedStyle(document.querySelector('.rl-hero')).getPropertyValue('--hero').match(/url\(["']?([^"')]+)/)[1], b = new Image(); b.src = hero; await b.decode().catch(() => {});
      return [...l, b].filter(i => !i.naturalWidth).map(i => i.src);
    });
    assert.deepEqual(broken, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), k.k + ': nothing sticks out at the side');
    if (k.k === 'haram' || k.k === 'sunnat') await shot(page, 't17-' + k.k, false);
  }
  assert.match(await text(page), /आलिम से जाँच अभी बाक़ी/, 'says that a scholar has not checked it yet');
  // the search looks through all rulings, in any of the four spellings
  for (const [q, id] of [['witr', 'witr'], ['शराब', 'sharab'], ['مسواک', 'miswak'], ['right shoe', 'dahina-joota'], ['shahad', 'shahad'], ['हज', 'hajj']]) {
    await page.fill('.rl-search input', q); await page.waitForSelector(`.rl-results #r-${id}`);
    assert.ok(await page.locator('.rl-main').isHidden(), q);
  }
  await page.fill('.rl-search input', 'zzzz'); await page.waitForSelector('.rl-results .empty');
  await page.fill('.rl-search input', ''); await page.waitForSelector('.rl-main .rl-card'); assert.ok(await page.locator('.rl-results').isHidden());
  // the parts of a ruling, and "back" from an act returns to the same part, the same number of cards and the same card
  await page.click('.rl-tab[href="/rulings/halal"]'); await page.waitForSelector('.rl-tab[href="/rulings/halal"][aria-current=page]'); await page.waitForSelector('.rl-list .rl-card');
  const food = actsOf('halal').filter(a => a.g === 'khana'); assert.ok(food.length > 24);
  await page.click('.rl-chip[data-g=khana]'); assert.deepEqual(await page.locator('.rl-card').evaluateAll(l => l.map(e => e.dataset.id)), food.slice(0, 24).map(a => a.id));
  await page.click('.rl-list .rl-grow'); assert.equal(await page.locator('.rl-card').count(), food.length);
  const late = food[food.length - 2]; await page.click(`#r-${late.id} .rl-more`); await page.waitForURL(`${stack.url}/rulings/halal/${late.id}`); await page.waitForSelector('.rl-source .rl-ar');
  assert.equal(await page.locator('.rl-credit a').first().getAttribute('href'), late.ph[1]); assert.match(await page.locator('.rl-credit').innerText(), /CC BY 2\.0/);
  await page.goBack(); await page.waitForSelector(`#r-${late.id}`); assert.equal(await page.locator('.rl-card').count(), food.length);
  assert.equal(await page.locator('.rl-chip[data-g=khana]').getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(id => { const b = document.getElementById('r-' + id).getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight; }, late.id);
  // one act: "Read more" opens its page with the picture, the explanation and the Arabic text it is based on
  await page.click('.rl-tab[href="/rulings/sunnat"]'); await page.click('#r-dahini-karwat .rl-more'); await page.waitForURL(stack.url + '/rulings/sunnat/dahini-karwat');
  const act = ACTS.find(a => a.id === 'dahini-karwat'), bare = s => s.normalize('NFC').replace(/[\u064b-\u0652]/g, '');
  await page.waitForSelector('.rl-source .rl-ar');
  assert.deepEqual(await page.locator('.rl-act-names h2').allInnerTexts(), act.name); assert.deepEqual(await page.locator('.rl-act-text p').allInnerTexts(), act.text);
  assert.deepEqual(await page.locator('.rl-badge b').allInnerTexts(), KINDS.find(k => k.k === 'sunnat').name.slice(0, 3));
  assert.match(bare(await page.locator('.rl-source .rl-ar').first().innerText()), /شقه الأيمن/);
  await shot(page, 't17-act');
  await page.click('.rl-step'); await page.waitForURL(stack.url + '/rulings/sunnat/' + actsOf('sunnat')[1].id); await page.goBack(); await page.waitForURL(stack.url + '/rulings/sunnat/dahini-karwat');
  await page.click('.rl-source .rl-pill'); await page.waitForSelector('#h-6315'); assert.match(bare(await page.locator('#h-6315').innerText()), /شقه الأيمن/);
  assert.equal(await theme(), '', 'the colours of the ruling are gone on other pages');
  // language buttons on the page itself
  await page.goto(stack.url + '/rulings/farz'); await page.click('.rl-lang button[lang=ur]'); await page.waitForSelector('.rl-lang button[lang=ur][aria-pressed=true]');
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(page, 't17-ur');
  await page.click('.rl-lang button[lang=hi]'); await page.waitForSelector('.rl-lang button[lang=hi][aria-pressed=true]');
  await page.goto(stack.url + '/rulings/nope'); await page.waitForURL(stack.url + '/rulings'); await page.waitForSelector('.rl-card');
  await page.goto(stack.url + '/rulings/haram/miswak'); await page.waitForURL(stack.url + '/rulings/haram'); await page.waitForSelector('.rl-card');
  await page.goto(stack.url + '/'); await page.waitForSelector('h1, .h7-daily'); await page.click('header.topbar button.menu'); await page.click('.drawer a[href="/rulings"]'); await page.waitForSelector('.rl-card');
  await ctx.close();
  assert.deepEqual(errors, []);
});

test('T16: no stray "null" and no page wider than the screen on any public page, in all four languages, at midday and at night (nothing empty is written as text)', async () => {
  const PAGES = ['/', '/explore', '/qa', '/scholars', '/ulama', '/categories', '/reels', '/premium', '/privacy', '/terms', '/refund', '/contact',
    '/daily', '/prayer', '/calendar', '/tasbeeh', '/qibla', '/zakat', '/wallpapers', '/learn', '/hadith', '/hadith/bukhari', '/hadith/nawawi/1',
    '/dua', '/dua/evening-dhikr', '/quran', '/quran/1', '/asma-ul-husna', '/rulings', '/rulings/sunnat', '/rulings/halal', '/rulings/haram/jua', '/search', '/search?q=zakat', '/login', '/signup', '/nope'];
  const found = [];
  const DAY = '2026-12-09T08:00:00Z', NIGHT = '2026-12-09T17:30:00Z', RUNS = [['hi', DAY], ['hi', NIGHT], ['en', DAY], ['en', NIGHT], ['ur', DAY], ['ar', NIGHT]];   // 13:30 and 23:00 in India
  const run = async (lang, when) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
    await ctx.addInitScript(l => { try { localStorage.setItem('askdeen.lang', l); } catch {} }, lang);
    await ctx.addInitScript(NULL_PARTS);
    const page = await ctx.newPage(); await page.clock.setFixedTime(new Date(when)); page.on('pageerror', e => errors.push(`${lang} T16: ${e.message}`));
    for (const p of PAGES) {
      await page.goto(stack.url + p); await page.waitForSelector('h1, .empty'); await page.waitForTimeout(600);
      for (const x of await nullProblems(page)) found.push(`${lang} ${when} ${p}: ${x}`);
      const [l, wide] = await page.evaluate(() => [document.documentElement.lang, document.documentElement.scrollWidth - innerWidth]);
      if (l !== lang || wide > 1) found.push(`${lang} ${p}: language ${l}, ${wide} px too wide`);
    }
    await ctx.close();
  };
  for (let i = 0; i < RUNS.length; i += 2) await Promise.all(RUNS.slice(i, i + 2).map(r => run(...r)));      // two at a time
  assert.deepEqual(found, []);
});

test('T18: the sound of a turning page can be made louder and quieter, in the Quran and in the hadith books; it is kept, and 0 is off', async () => {
  const heard = p => p.addInitScript(() => { window.gains = []; const g = AudioContext.prototype.createGain; AudioContext.prototype.createGain = function () { const n = g.call(this); queueMicrotask(() => window.gains.push(n.gain.value)); return n; }; });
  const { ctx, page } = await open('hi', '/quran', {}, heard); await page.waitForSelector('.mq.ready');
  const last = () => page.evaluate(() => window.gains.at(-1)), count = () => page.evaluate(() => window.gains.length), near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.002, `${what}: ${a} instead of ${b}`);
  const turn = async () => { const n = await count(); await page.click('.mq-turn.next'); await page.waitForTimeout(1100); return await count() - n; };
  assert.equal(await turn(), 1); near(await last(), 0.34, 'as loud as before when nothing was chosen');
  await page.click('.mq-sound'); await page.waitForSelector('[data-sheet="sound"]'); assert.equal(await page.inputValue('[data-vol="bar"]'), '50'); assert.equal(await page.locator('.mq-vn').innerText(), '50%');
  for (let i = 0; i < 5; i++) await page.click('[data-vol="+"]'); assert.equal(await page.inputValue('[data-vol="bar"]'), '100'); assert.equal(await page.locator('[data-vol="+"]').isDisabled(), true); near(await last(), 0.34 * 2 ** 1.6, 'heard at once, three times as strong');
  await page.locator('[data-vol="bar"]').fill('20'); near(await last(), 0.34 * 0.4 ** 1.6, 'the bar'); assert.equal(await page.locator('.mq-vn').innerText(), '20%');
  await page.keyboard.press('Escape'); assert.equal(await turn(), 1); near(await last(), 0.34 * 0.4 ** 1.6, 'the next page');
  // the same choice in a hadith book, after a new page load; 0 is off, and "on" brings the last volume back
  await page.goto(stack.url + '/hadith/nawawi/1'); await page.waitForSelector('.mq.ready'); assert.equal(await turn(), 1); near(await last(), 0.34 * 0.4 ** 1.6, 'hadith');
  await page.click('.mq-sound'); await page.click('[data-vol="−"]'); await page.click('[data-vol="−"]'); assert.equal(await page.locator('.mq-vn').innerText(), '0%'); assert.equal(await page.getAttribute('.mq-sound', 'data-on'), 'false'); assert.equal(await page.getAttribute('[data-sheet="sound"] [data-v="off"]', 'aria-pressed'), 'true');
  await page.keyboard.press('Escape'); assert.equal(await turn(), 0, 'silent');
  await page.click('.mq-sound'); await page.click('[data-sheet="sound"] [data-v="on"]'); assert.equal(await page.inputValue('[data-vol="bar"]'), '10'); await page.keyboard.press('Escape'); assert.equal(await turn(), 1);
  await ctx.close();
});

test('T19: the Quran download: few requests, the bar never goes back, a lost connection is tried again, it goes on with the popup closed, everything opens offline', async () => {
  const { gunzipSync } = await import('node:zlib'), disk = f => gunzipSync(fs.readFileSync(new URL('../../public' + f, import.meta.url))).toString('utf8');
  const { ctx, page } = await open('en', '/quran'); await page.waitForSelector('.mq.ready'); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  let asked = []; ctx.on('request', r => { const p = new URL(r.url()).pathname; if (r.serviceWorker() == null && /^\/(data|img)\/quran\/|^\/fonts\/Uthmanic/.test(p)) asked.push(p); });
  const sheet = async () => { await page.click('[data-f="download"]'); await page.waitForFunction(() => document.querySelectorAll('[data-pick="tf"] option').length === 4); };
  const pct = () => page.evaluate(() => { const b = document.querySelector('.qo-bar'); window.seen ||= []; new MutationObserver(() => window.seen.push(+b.getAttribute('aria-valuenow'))).observe(b, { attributes: true, attributeFilter: ['aria-valuenow'] }); });
  // one pack cannot be had: said so after three tries, everything else is kept
  let refuse = 99; await page.route('**/pack/tafsir-hindi_mokhtasar-2.json.gz', async r => { if (refuse-- > 0) await r.abort(); else { await new Promise(x => setTimeout(x, 1500)); await r.continue(); } });
  await sheet(); await page.selectOption('[data-pick="tr"]', 'hindi_omari'); await page.selectOption('[data-pick="tf"]', 'hindi_mokhtasar'); await pct(); await page.waitForTimeout(300); asked = [];
  await page.click('.qn-form button[type="submit"]'); assert.equal(await page.locator('.qn-form button[type="submit"]').isDisabled(), true);
  await page.waitForSelector('.qn-form >> text=Not everything could be saved', { timeout: 20000 }); assert.ok(asked.length <= 32, `${asked.length} requests`); assert.equal(asked.filter(f => /mokhtasar-2/.test(f)).length, 3);
  const seen = await page.evaluate(() => window.seen); assert.ok(seen.length > 5 && seen.every((v, i) => !i || v >= seen[i - 1]) && seen.at(-1) < 100, seen.join());
  // again: only what is missing; one more lost connection does not matter; the popup is closed meanwhile and opened again
  asked = []; refuse = 1; await page.click('.qn-form button[type="submit"]'); await page.waitForFunction(() => +document.querySelector('.qo-bar').getAttribute('aria-valuenow') > 60); await page.keyboard.press('Escape'); await page.waitForSelector('.qo-bar', { state: 'detached' });
  await sheet(); await page.waitForSelector('.qo-bar:visible'); assert.equal(await page.locator('.qn-form button[type="submit"]').isDisabled(), true); assert.equal(await page.inputValue('[data-pick="tf"]'), 'hindi_mokhtasar'); assert.ok(await page.locator('text=The download is running').isVisible());
  await page.keyboard.press('Escape'); await page.waitForSelector('.toast >> text=Saved. It now opens without internet too.', { timeout: 15000 });
  assert.deepEqual([...new Set(asked.filter(f => f.startsWith('/data/quran/pack/')))].sort(), ['/data/quran/pack/index.json', '/data/quran/pack/tafsir-hindi_mokhtasar-2.json.gz']);
  // word for word what is on the server
  const files = ['/data/quran/2.json.gz', '/data/quran/114.json.gz', '/data/quran/all.json.gz', '/data/quran/mushaf/17.json.gz', '/data/quran/tr/hindi_omari/50.json.gz', '/data/quran/tr/hindi_omari/text.json.gz', '/data/quran/tafsir/hindi_mokhtasar/1.json.gz', '/data/quran/tafsir/hindi_mokhtasar/114.json.gz'];
  const kept = await page.evaluate(async l => { const c = await caches.open('alfrzo-read-v1'); return [await Promise.all(l.map(async f => (await c.match(f))?.text())), (await c.keys()).filter(r => r.url.includes('/pack/')).length]; }, files);
  files.forEach((f, i) => assert.equal(kept[0][i], disk(f), f)); assert.equal(kept[1], 0, 'no pack is kept');
  await ctx.setOffline(true); await page.goto(stack.url + '/quran?p=300'); await page.waitForSelector('.mq.ready .mq-page[data-p="300"]'); await page.goto(stack.url + '/quran/50'); await page.waitForSelector('.qr-aya'); assert.equal(await page.locator('.qr-aya').count(), 45);
  await ctx.close();
});

test('T20: tasbeeh of beads - garden and mosque beside the digital one: the same counts, six beads, sound on / off and volume, style, stats, dua, history, target, kept after a reload', async () => {
  const heard = p => p.addInitScript(() => { window.knocks = 0; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.knocks++; return s.apply(this, a); }; });
  const { ctx, page } = await open('en', '/tasbeeh', {}, heard); const num = () => page.locator('.tb-num').innerText(), knocks = () => page.evaluate(() => { const n = window.knocks; window.knocks = 0; return n; });
  await page.click('.tb-btn'); assert.equal(await num(), '1'); assert.deepEqual(await page.locator('.tb-look').evaluateAll(l => l.map(b => b.dataset.look)), ['digital', 'garden', 'masjid', 'string']);
  // the garden: the count goes on, tapping the beads counts and is heard
  await page.click('[data-look="garden"]'); await page.waitForSelector('.tbb[data-scene="garden"] canvas[data-beads="marble"]'); assert.equal(await num(), '1'); assert.equal(await page.locator('h1').innerText(), 'Tasbeeh'); assert.equal(await page.locator('h1').count(), 1);
  for (let i = 0; i < 31; i++) await page.click('.tb-btn', { position: { x: 30, y: 118 } }); assert.equal(await num(), '32'); assert.equal(await knocks(), 62, 'two knocks for every bead');
  await page.click('.tb-btn'); await page.waitForSelector('text=MashaAllah! 33 completed'); assert.equal(await page.locator('.tb-of').innerText(), '/ 33'); assert.equal(await page.locator('.tbb-total').innerText(), 'Total: 33');
  // the beads are painted, and move on by one with a count
  const spot = () => page.evaluate(() => { const c = document.querySelector('.tbb-string'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) n += d[i] > 200; return n / (d.length / 40); }); assert.ok(await spot() > 0.15, 'sixteen beads on the canvas');
  // sound off and on; the picture says which
  await page.click('[data-tb="sound"]'); await knocks(); assert.equal(await page.getAttribute('[data-tb="sound"]', 'aria-pressed'), 'false'); await page.click('.tb-btn'); assert.equal(await knocks(), 0); await page.click('[data-tb="sound"]'); assert.equal(await knocks(), 2, 'heard as soon as it is on');
  // another bead, by the panel and by "Style"
  await page.click('.tbb-bead[data-bead="onyx"]'); await page.waitForSelector('canvas[data-beads="onyx"]'); await page.click('[data-tb="style"]'); await page.click('.tb-sheet .tb-beads [data-bead="golden"]'); await page.waitForSelector('canvas[data-beads="golden"]'); assert.equal(await page.getAttribute('.tbb-bead[data-bead="golden"]', 'aria-pressed'), 'true');
  await page.click('.tb-sheet [data-look="masjid"]'); await page.waitForSelector('.tbb[data-scene="masjid"] canvas[data-beads="golden"]'); assert.equal(await page.locator('.tb-sheet').count(), 0); assert.equal(await num(), '34');
  // dua: another dhikr begins at 0; stats and history know both
  await page.click('[data-tb="dua"]'); assert.equal(await page.locator('.tb-duas button').count(), 6); await page.click('.tb-duas [data-k="hamd"]'); assert.equal(await num(), '0'); assert.equal(await page.locator('.tb-now .tb-ar').innerText(), 'ٱلْحَمْدُ لِلَّٰهِ');
  for (let i = 0; i < 6; i++) await page.click('.tb-btn');
  await page.click('[data-tb="stats"]'); assert.match(await page.locator('.tb-sheet').innerText(), /Today in total: 40 \/ 100/); assert.deepEqual(await page.locator('.tb-per b').allInnerTexts(), ['34', '6']); assert.equal(await page.locator('.tb-week span').count(), 7); await page.keyboard.press('Escape');
  await page.click('[data-tb="history"]'); assert.match((await page.locator('.tb-hist li').innerText()).replace(/\s+/g, ' '), /^Today 40 SubhanAllah 34 Alhamdulillah 6$/); await page.keyboard.press('Escape');
  // settings: target, volume; the language can be changed inside the window and it opens again
  await page.click('.tbb-gear'); await page.click('.tb-sheet .chip[data-n="99"]'); await page.locator('.tb-vol input').fill('30'); assert.equal(await page.locator('.tb-vol b').innerText(), '30%'); await page.click('.tb-sheet .lang-chip'); await page.click('.tb-sheet [data-lang="hi"]'); await page.waitForSelector('.tb-sheet h2:has-text("सेटिंग्स")'); await page.selectOption('.tb-goalrow select', '300'); await page.keyboard.press('Escape'); await page.click('[data-tb="stats"]'); assert.match(await page.locator('.tb-sheet .tb-stats').innerText(), /40 \/ 300/); await page.keyboard.press('Escape');
  assert.equal(await page.locator('.tb-of').innerText(), '/ 99');
  await page.reload(); await page.waitForSelector('.tbb[data-scene="masjid"] canvas[data-beads="golden"]'); assert.equal(await num(), '6'); await page.click('.tbb-gear'); assert.equal(await page.inputValue('.tb-vol input'), '30'); await page.keyboard.press('Escape');
  page.once('dialog', d => d.accept()); await page.click('.tb-reset'); assert.equal(await num(), '0'); assert.equal(await page.locator('.tbb-total').innerText(), 'Total: 40', 'reset clears the counter, not the day');
  // four languages, narrow and wide: nothing wider than the screen, no label cut off, the picture has loaded
  await Promise.all([['ur', 360], ['ar', 412], ['en', 360], ['hi', 1366]].map(async ([l, w]) => {
    const o = await open(l, '/tasbeeh', { viewport: { width: w, height: 800 } }, p => p.addInitScript(k => localStorage.setItem('az.tb.look', k), w === 360 ? 'garden' : 'masjid')), p = o.page; await p.waitForSelector('canvas[data-beads]'); await p.waitForFunction(() => document.querySelector('.tbb-bg').complete && document.querySelector('.tbb-bg').naturalWidth > 0);
    assert.deepEqual(await p.evaluate(() => [document.documentElement.lang, document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('.tbb-in button > span, .tbb-title > *, .tbb-total')].filter(e => { const a = e.getBoundingClientRect(), b = e.parentElement.getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1 || a.bottom > b.bottom + 1; }).map(e => e.textContent)]), [l, true, []], `${l} ${w}`); await o.ctx.close();
  }));
  await page.click('[data-look="digital"]'); await page.waitForSelector('.tbd-body'); assert.equal(await num(), '0'); await ctx.close();
});

test('T21: tasbeeh of beads on a string - a tap or a swipe to the right counts, a swipe to the left takes one back, loops, own target, 13 beads, dhikr, sound, stats and history, kept after a reload', async () => {
  const heard = p => p.addInitScript(() => { window.knocks = 0; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.knocks++; return s.apply(this, a); }; });
  const { ctx, page } = await open('en', '/tasbeeh', { viewport: { width: 412, height: 892 } }, heard), T = '.tbs .tb-btn', num = () => page.locator('.tb-num').innerText(), knocks = () => page.evaluate(() => { const n = window.knocks; window.knocks = 0; return n; });
  const at = () => page.locator('.tbs-cord').getAttribute('data-at'), days = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('az.tasbeeh.v1')).days)[0]);
  await page.click('[data-look="string"]'); await page.waitForSelector('.tbs-cord[data-beads="onyx"]'); assert.equal(await page.locator('h1').innerText(), 'Tasbeeh'); assert.equal(await page.locator('.tbs-loop').innerText(), 'Loop 1'); assert.equal(await num(), '0');
  // the whole hall is on the screen of a phone at once, its picture is there, and nothing lies over anything else
  await page.waitForFunction(() => document.querySelector('.tbs-bg').naturalWidth > 0);
  assert.deepEqual(await page.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(), nav = b('.bottomnav').top, hit = (a, c) => a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom; return [b('.tbs-scene').bottom < nav, hit(b('.tb-num'), b('.tbs-ic[data-tb=sound]')), hit(b('.tbs-of'), b('.tbs-ic[data-tb=history]')), document.documentElement.scrollWidth <= innerWidth]; }), [true, false, false, true]);
  // taps, on any free place; the beads have moved over as many as were counted
  await knocks(); for (const [x, y] of [[200, 60], [30, 330], [380, 420], [206, 260]]) await page.click(T, { position: { x, y } }); assert.equal(await num(), '4'); assert.equal(await knocks(), 8, 'two knocks for every bead'); await page.waitForFunction(() => document.querySelector('.tbs-cord').dataset.at === '4.00');
  // swipes with the finger down: the bead goes with it; right = one more, left = one back; a short pull changes nothing
  const swipe = async (from, to) => { const b = await page.locator(T).boundingBox(), y = b.y + 250; await page.mouse.move(b.x + from, y); await page.mouse.down(); await page.mouse.move(b.x + (from + to) / 2, y, { steps: 4 }); const mid = +(await at()); await page.mouse.move(b.x + to, y, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(80); return mid; };
  const mid = await swipe(120, 260); assert.ok(mid > 4.2 && mid < 4.8, 'the bead is on its way: ' + mid); assert.equal(await num(), '5'); assert.deepEqual(await days(), { subhan: 5 });
  const back = await swipe(300, 140); assert.ok(back < 4.8 && back > 4.2, 'and back: ' + back); assert.equal(await num(), '4'); assert.deepEqual(await days(), { subhan: 4 }); await swipe(200, 222); assert.equal(await num(), '4'); await page.waitForFunction(() => document.querySelector('.tbs-cord').dataset.at === '4.00');
  // the arrow keys do the same; below nothing there is nothing
  await page.focus(T); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft'); assert.equal(await num(), '0'); assert.deepEqual(await days(), {}); await swipe(300, 140); assert.equal(await num(), '0'); await page.keyboard.press('ArrowRight'); assert.equal(await num(), '1');
  // a loop: 33 of 33, then 1 of 33 in the second
  for (let i = 0; i < 32; i++) await page.click(T, { position: { x: 200, y: 330 } }); assert.deepEqual([await num(), await page.locator('.tbs-of span').innerText(), await page.locator('.tbs-loop').innerText()], ['33', '/ 33', 'Loop 1']); await page.waitForSelector('text=MashaAllah! 33 completed'); await page.click(T, { position: { x: 200, y: 330 } });
  assert.deepEqual([await num(), await page.locator('.tbs-loop').innerText(), await page.locator('.tbs-day').innerText()], ['1', 'Loop 2', 'Today in total: 34']); await page.waitForFunction(() => document.querySelector('.tbs-cord').dataset.at === '34.00', null, { timeout: 4000 }).catch(async () => assert.fail('the beads stand at ' + await at()));
  // the pencil: an own number, and "no limit"
  await page.click('.tbs-of'); await page.fill('.tb-own input', '40'); await page.click('.tb-own .btn'); assert.deepEqual([await num(), await page.locator('.tbs-of span').innerText()], ['34', '/ 40']); await page.click('.tbs-of'); await page.click('.tb-targets [data-n="0"]'); assert.deepEqual([await page.locator('.tbs-loop').innerText(), await page.locator('.tbs-of span').innerText()], ['No limit', '/ ∞']);
  // beads and words of the lower part; sound off is silent
  assert.equal(await page.locator('.tbs-bead').count(), 13); await page.click('.tbs-bead[data-bead="lapis"]'); await page.waitForSelector('.tbs-cord[data-beads="lapis"]'); await page.click('.tbs-dhikr[data-k="hamd"]'); assert.equal(await num(), '0'); assert.equal(await page.locator('.tbs-now .tb-ar').innerText(), 'ٱلْحَمْدُ لِلَّٰهِ');
  await page.click('[data-tb="sound"]'); await knocks(); await page.click(T, { position: { x: 200, y: 330 } }); assert.equal(await knocks(), 0); await page.click('[data-tb="sound"]'); await page.click('[data-tb="dua"]'); assert.equal(await page.locator('.tb-duas button').count(), 6); await page.keyboard.press('Escape');
  await page.click('[data-tb="stats"]'); assert.match(await page.locator('.tb-sheet').innerText(), /Today in total: 35 \/ 100/); await page.keyboard.press('Escape'); await page.click('[data-tb="history"]'); assert.match((await page.locator('.tb-hist li').innerText()).replace(/\s+/g, ' '), /^Today 35 SubhanAllah 34 Alhamdulillah 1$/); await page.keyboard.press('Escape');
  await page.click('.tbs-gear'); await page.click('.tb-sheet .chip[data-n="99"]'); await page.keyboard.press('Escape'); await page.reload(); await page.waitForSelector('.tbs-cord[data-beads="lapis"]'); assert.deepEqual([await num(), await page.locator('.tbs-of span').innerText()], ['1', '/ 99']);
  page.once('dialog', d => d.accept()); await page.click('.tbs [data-tb="reset"]'); assert.equal(await num(), '0'); assert.equal(await page.locator('.tbs-day').innerText(), 'Today in total: 35', 'reset clears the counter, not the day');
  // four languages, narrow and wide: nothing wider than the screen, no label cut off
  await Promise.all([['ur', 360], ['ar', 412], ['en', 360], ['hi', 1366]].map(async ([l, w]) => {
    const o = await open(l, '/tasbeeh', { viewport: { width: w, height: 800 } }, p => p.addInitScript(() => localStorage.setItem('az.tb.look', 'string'))), p = o.page; await p.waitForSelector('.tbs-cord[data-beads]'); await p.evaluate(() => document.fonts.ready);
    assert.deepEqual(await p.evaluate(() => [document.documentElement.lang, document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('.tbs-side button > span, .tbs-scene :is(p, b, small), .tb-look span, .tbs-ph > *')].filter(e => { const a = e.getBoundingClientRect(), b = (e.closest('.tb-look') || e.closest('.tbs')).getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'; }).map(e => e.textContent)]), [l, true, []], `${l} ${w}`); await o.ctx.close();
  }));
  await ctx.close(); assert.deepEqual(errors, []);
});

test("T22: the zakat page after the owner's picture - value or weight of gold and silver, the price for the nisab, large amounts, reset, the same numbers in another language, four languages", async () => {
  const { ctx, page } = await open('en', '/zakat', { viewport: { width: 412, height: 892 } }), sum = () => page.locator('.zk-sum').innerText(), fill = (k, x) => page.fill(`input[name="${k}"]`, String(x));
  await page.waitForFunction(() => [...document.querySelectorAll('.zk-hero img, .zk-asset img, .zk-duebar img')].every(i => i.complete && i.naturalWidth > 0)); assert.equal(await page.locator('.zk-asset > img').count(), 4); assert.equal(await sum(), '₹ 0');
  // a value without the price of silver: no answer yet; "Calculate" goes to the price
  await fill('cash', 50000); await fill('metal', 60000); assert.equal(await sum(), '₹ ?'); await page.click('.zk-go'); assert.equal(await page.evaluate(() => document.activeElement.name), 'silverPrice'); await fill('silverPrice', 100); assert.equal(await sum(), '₹ 2,750');
  // by weight instead: the value is worked out and takes the place of the typed one; typing a value again clears the weight
  await page.click('.zk-more'); await fill('goldG', 10); assert.equal(await sum(), '₹ ?'); assert.match(await page.locator('.zk-res').innerText(), /Enter the gold price/); await fill('goldPrice', 7000); assert.equal(await page.inputValue('input[name=metal]'), '70000'); assert.equal(await sum(), '₹ 3,000');
  await fill('silverG', 50); assert.equal(await page.inputValue('input[name=metal]'), '75000'); await fill('metal', 40000); assert.deepEqual([await page.inputValue('input[name=goldG]'), await page.inputValue('input[name=silverG]'), await sum()], ['', '', '₹ 2,250']);
  // the nisab of gold: its price comes into the open row
  await page.selectOption('select[name="basis"]', 'gold'); assert.equal(await page.locator('.zk-nisab > .zk-asset input').getAttribute('name'), 'goldPrice'); assert.equal(await sum(), '₹ 0'); await page.selectOption('select[name="basis"]', 'silver');
  // the information, and another language chosen there: the numbers stay
  await page.click('.zk-inf'); await page.waitForSelector('[data-sheet="zkinfo"]:has-text("one Islamic year")'); await page.click('[data-sheet="zkinfo"] .lang-chip'); await page.click('[data-lang="hi"]'); await page.waitForSelector('[data-sheet="zkinfo"] h2:has-text("ज़कात के बारे में")'); await page.keyboard.press('Escape'); assert.equal(await page.inputValue('input[name=cash]'), '50000'); assert.equal(await sum(), '₹ 2,250');
  // a very large amount stays inside its frame; reset empties everything
  await fill('other', 98765432109); assert.equal(await sum(), '₹ 2,46,91,38,052.73'); assert.ok(await page.evaluate(() => { const a = document.querySelector('.zk-sum').getBoundingClientRect(), b = document.querySelector('.zk-pill').getBoundingClientRect(); return a.left >= b.left && a.right <= b.right; }));
  await page.click('.zk-clear'); assert.equal(await sum(), '₹ 0'); assert.deepEqual(await page.locator('.zk input').evaluateAll(l => l.map(i => i.value).filter(Boolean)), []); assert.equal(await page.locator('.zk-res').isVisible(), false); assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('98765432109')), false, 'nothing is kept on the device');
  await Promise.all([['ur', 360], ['ar', 412], ['en', 320], ['hi', 1366]].map(async ([l, w]) => {
    const o = await open(l, '/zakat', { viewport: { width: w, height: 800 } }), p = o.page; await p.waitForSelector('.zk-go'); await p.click('.zk-more'); await p.evaluate(() => document.fonts.ready);   // measured in the page's own letters
    assert.deepEqual(await p.evaluate(() => { const out = (e, b) => { const a = e.getBoundingClientRect(); return a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1; };
      return [document.documentElement.lang, document.documentElement.scrollWidth <= innerWidth, [...document.querySelectorAll('.zk-arch > *, .zk-tab > *:not(svg), .zk-tx > *, .zk-in > *, .zk-duet > *, .zk-btns button')].filter(e => out(e, e.parentElement.getBoundingClientRect())).map(e => e.className + ' ' + e.textContent)]; }), [l, true, []], `${l} ${w}`); await o.ctx.close();
  }));
  await ctx.close(); assert.deepEqual(errors, []);
});
