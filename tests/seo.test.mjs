// Phase 11: speed + SEO. server/seo.js (per-page head, structured data, sitemap), server/preload.js (modulepreload
// list per page) and the server's ETag / 304 handling. No network and no database: a fake public read stands in
// for Supabase.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { seo, PRIVATE_RE } from '../server/seo.js';
import { modulePreloader } from '../server/preload.js';
import { createServer, APP_ROUTES } from '../server/server.js';
import { loadConfig } from '../server/config.js';

const PUB = new URL('../public/', import.meta.url).pathname;
const ORIGIN = 'https://ilm.example';
const QID = '11111111-1111-4111-8111-111111111111', AID = '22222222-2222-4222-8222-222222222222', SID = '33333333-3333-4333-8333-333333333333';
const ANS = '44444444-4444-4444-8444-444444444444', NOPE = '55555555-5555-4555-8555-555555555555';
const INDEX = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');

const reads = [];
const fakeSb = { async selectPublic(q) {
  reads.push(q);
  const [view, qs] = q.split('?'); const p = new URLSearchParams(qs);
  const ok = data => ({ ok: true, data });
  if (view === 'question_feed') {
    if (p.get('id') === `eq.${QID}`) return ok([{ title: 'Is zakat due on </script><b>gold</b>?', body: 'I have gold jewellery.\nIs zakat due?', created_at: '2026-11-01T10:00:00Z', answers_count: 1, asker_name: null }]);
    if (p.get('id')) return ok([]);
    return ok([{ id: QID, created_at: '2026-11-01T10:00:00Z' }, { id: 'not-a-uuid', created_at: 'x' }]);
  }
  if (view === 'answers') return ok(p.get('question_id') === `eq.${QID}` ? [{ id: ANS, body: 'Yes, once it reaches the nisab and a lunar year passes.', scholar_id: SID, helpful_count: 3, created_at: '2026-11-02T10:00:00Z' }] : []);
  if (view === 'scholar_directory') {
    if (p.get('id') === `in.(${SID})`) return ok([{ id: SID, display_name: 'Mufti Ahmad' }]);
    if (p.get('id') === `eq.${SID}`) return ok([{ display_name: 'Mufti Ahmad', qualifications: 'Darul Uloom, Ifta 2010', bio: 'Answers questions on zakat and family.', specialties: ['Zakat'], answers_count: 12 }]);
    if (p.get('id')) return ok([]);
    return ok([{ id: SID }]);
  }
  if (view === 'article_feed') {
    if (p.get('id') === `eq.${AID}`) return ok([{ title: 'Zakat on gold', summary: 'A short guide.', body: 'Long text', author_name: 'Mufti Ahmad', lang: 'en', published_at: '2026-11-03T00:00:00Z', updated_at: '2026-11-04T00:00:00Z' }]);
    if (p.get('id')) return ok([]);
    return ok([{ id: AID, published_at: '2026-11-03T00:00:00Z', updated_at: '2026-11-04T00:00:00Z' }]);
  }
  if (view === 'categories') {
    if (p.get('slug') === 'eq.ibadat') return ok([{ id: 1, slug: 'ibadat', name_hi: 'इबादत', name_en: 'Worship', description_hi: 'नमाज़ और रोज़ा', description_en: 'Prayer and fasting', parent_id: null, is_group: true }]);
    if (p.get('slug') === 'eq.salah') return ok([{ id: 2, slug: 'salah', name_hi: 'नमाज़', name_en: 'Prayer', description_hi: '', description_en: '', parent_id: 1, is_group: false }]);
    if (p.get('slug')) return ok([]);
    return ok([{ id: 1, slug: 'ibadat', parent_id: null, is_group: true }, { id: 2, slug: 'salah', parent_id: 1, is_group: false }, { id: 3, slug: 'old-flat', parent_id: null, is_group: false }]);
  }
  return { ok: false, status: 404 };
} };
const api = seo({ supabaseReady: true }, fakeSb);
const headOf = async (p, known = true) => (await api.head(INDEX, p, ORIGIN, known)).match(/<!--seo:start-->[\s\S]*?<!--seo:end-->/)[0];
const ldOf = h => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('S1: every public page gets its own canonical address, title and share picture', async () => {
  for (const p of ['/', '/qa', '/scholars', '/categories', '/ulama', '/explore', '/reels', '/premium', '/privacy']) {
    const h = await headOf(p);
    assert.match(h, new RegExp(`<link rel="canonical" href="${ORIGIN}${p === '/' ? '/' : p}">`), p);
    assert.match(h, new RegExp(`<meta property="og:url" content="${ORIGIN}${p === '/' ? '/' : p}">`), p);
    assert.match(h, /<meta property="og:image" content="https:\/\/ilm\.example\/img\/og\.jpg">/);
    assert.match(h, /<meta name="twitter:card" content="summary_large_image">/);
    assert.ok(!h.includes('noindex'), p);
  }
  assert.match(await headOf('/scholars'), /<title>सत्यापित आलिम · Verified scholars · Alfrzo Ilm<\/title>/);
  assert.match(await headOf('/qa/'), /<link rel="canonical" href="https:\/\/ilm\.example\/qa">/, 'a trailing slash is the same page');
  assert.ok(fs.existsSync(path.join(PUB, 'img/og.jpg')), 'the share picture exists');
});

test('S2: private pages and unknown addresses are never indexed (and have no canonical)', async () => {
  for (const p of ['/login', '/signup', '/ask', '/search', '/settings', '/dashboard', '/admin', '/messages/abc', '/consult/abc', '/write/abc', '/hub', '/my-articles', '/become-scholar', '/notifications', '/inheritance']) {
    const h = await headOf(p);
    assert.match(h, /<meta name="robots" content="noindex">/, p);
    assert.ok(!h.includes('rel="canonical"'), p);
  }
  assert.match(await headOf('/no-such-page', false), /noindex/);
  // every app route is either public or private on purpose
  const pub = APP_ROUTES.filter(r => !PRIVATE_RE.test(r.replace(/:\w+/g, 'x')));
  assert.deepEqual(pub.sort(), ['/', '/articles/:id', '/c/:group', '/c/:group/:sub', '/categories', '/explore', '/premium', '/privacy', '/terms', '/refund', '/contact', '/delete-account', '/q/:id', '/qa', '/reels', '/scholar/:id', '/scholars', '/ulama', '/namaz', '/ramadan', '/quiz', '/hifz', '/mosques', '/daily', '/prayer', '/calendar', '/tasbeeh', '/qibla', '/zakat', '/wallpapers', '/wallpapers/make', '/wallpapers/c/:cat', '/wallpapers/w/:id', '/hadith', '/hadith/:c', '/hadith/:c/:b', '/dua', '/dua/:cat', '/learn', '/rulings', '/rulings/:kind', '/rulings/:kind/:id', '/asma-ul-husna', '/quran', '/quran/:s'].sort());
});

test('S3: a published question: its own title, escaped; QAPage data with the scholar answer; never who asked', async () => {
  const h = await headOf('/q/' + QID);
  assert.match(h, /<title>Is zakat due on &lt;\/script&gt;&lt;b&gt;gold&lt;\/b&gt;\? · Alfrzo Ilm<\/title>/);
  assert.ok(!/<\/script><b>/.test(h), 'question text cannot close the script tag or add markup');
  const [qa] = ldOf(h);
  assert.equal(qa['@type'], 'QAPage');
  assert.equal(qa.mainEntity['@type'], 'Question');
  assert.equal(qa.mainEntity.text, 'I have gold jewellery. Is zakat due?');
  assert.equal(qa.mainEntity.answerCount, 1);
  assert.equal(qa.mainEntity.author, undefined, 'an anonymous asker is not named');
  const a = qa.mainEntity.suggestedAnswer[0];
  assert.deepEqual([a['@type'], a.upvoteCount, a.url, a.author.name, a.author.url], ['Answer', 3, `${ORIGIN}/q/${QID}#a-${ANS}`, 'Mufti Ahmad', `${ORIGIN}/scholar/${SID}`]);
  // not published (unknown, private, under review): opened by the app, but not indexed
  const n = await headOf('/q/' + NOPE);
  assert.match(n, /noindex/); assert.match(n, /<title>Alfrzo Ilm – /); assert.equal(ldOf(n).length, 0);
  // an address that can never be a real question, article, scholar or topic: not indexed (no canonical)
  for (const p of ['/q/not-a-uuid', '/articles/x', '/scholar/123', '/c/Bad_Slug', '/c/namaz/Bad!']) {
    const x = await headOf(p); assert.match(x, /<title>Alfrzo Ilm – /, p); assert.match(x, /noindex/, p); assert.doesNotMatch(x, /rel="canonical"/, p);
  }
});

test('S4: articles, scholar profiles and category pages get their content and structured data', async () => {
  const a = await headOf('/articles/' + AID);
  assert.match(a, /<title>Zakat on gold · Alfrzo Ilm<\/title>/); assert.match(a, /<meta property="og:type" content="article">/);
  const [art] = ldOf(a);
  assert.deepEqual([art['@type'], art.headline, art.author.name, art.datePublished, art.dateModified, art.inLanguage], ['Article', 'Zakat on gold', 'Mufti Ahmad', '2026-11-03T00:00:00Z', '2026-11-04T00:00:00Z', 'en']);
  const s = await headOf('/scholar/' + SID);
  assert.match(s, /<title>Mufti Ahmad · Alfrzo Ilm<\/title>/);
  const [pp] = ldOf(s);
  assert.deepEqual([pp['@type'], pp.mainEntity['@type'], pp.mainEntity.name, pp.mainEntity.knowsAbout[0]], ['ProfilePage', 'Person', 'Mufti Ahmad', 'Zakat']);
  assert.match(await headOf('/c/ibadat'), /<title>इबादत · Worship · Alfrzo Ilm<\/title>/);
  assert.match(await headOf('/c/ibadat/salah'), /<title>नमाज़ · Prayer · Alfrzo Ilm<\/title>/);
  for (const p of ['/articles/' + NOPE, '/scholar/' + NOPE, '/c/no-such-topic']) assert.match(await headOf(p), /noindex/, p);
  const home = ldOf(await headOf('/'));
  assert.deepEqual(home.map(x => x['@type']), ['WebSite', 'Organization']);
  assert.equal(home[0].potentialAction.target.urlTemplate, `${ORIGIN}/search?q={search_term_string}`);
});

test('S5: the database is asked once per page for five minutes; a failed read is not remembered', async () => {
  reads.length = 0; await headOf('/q/' + QID); assert.equal(reads.length, 0, 'cached from S3');
  let fail = true; const flaky = seo({ supabaseReady: true }, { selectPublic: async q => fail ? { ok: false, status: 503 } : fakeSb.selectPublic(q) });
  assert.match(await flaky.head(INDEX, '/scholar/' + SID, ORIGIN), /<title>Alfrzo Ilm – /);
  fail = false;
  assert.match(await flaky.head(INDEX, '/scholar/' + SID, ORIGIN), /<title>Mufti Ahmad · Alfrzo Ilm/);
  // without Supabase settings: no reads at all, defaults only
  const off = seo({ supabaseReady: false }, null);
  assert.match(await off.head(INDEX, '/q/' + QID, ORIGIN), /<link rel="canonical" href="https:\/\/ilm\.example\/q\//);
});

test('S6: the sitemap lists public pages, questions, articles, scholars and topic pages', async () => {
  const xml = await api.sitemap(ORIGIN);
  for (const p of ['/', '/qa', '/scholars', '/ulama', '/categories', `/q/${QID}`, `/articles/${AID}`, `/scholar/${SID}`, '/c/ibadat', '/c/ibadat/salah'])
    assert.ok(xml.includes(`<loc>${ORIGIN}${p}</loc>`), p);
  assert.ok(xml.includes(`<loc>${ORIGIN}/articles/${AID}</loc><lastmod>2026-11-04</lastmod>`));
  assert.ok(!xml.includes('not-a-uuid') && !xml.includes('old-flat'), 'bad ids and topics outside a group are left out');
  assert.ok(!/\/(login|admin|dashboard)/.test(xml));
});

test('S7: the sitemap lists every hadith book page (each with its own title), not the one-book collections twice', async () => {
  const xml = await api.sitemap(ORIGIN);
  const books = [...xml.matchAll(/<loc>[^<]*\/hadith\/([a-z]+)\/(\d+)<\/loc>/g)].map(m => [m[1], +m[2]]);
  const want = {};
  for (const c of ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'nawawi', 'qudsi', 'hadeethenc'])
    want[c] = JSON.parse(fs.readFileSync(path.join(PUB, 'data/hadith', c, 'index.json'), 'utf8')).books.map(b => b.n);
  for (const c of ['nawawi', 'qudsi']) assert.equal(want[c].length, 1, c + ' has one book');
  assert.equal(books.length, Object.values(want).filter(ns => ns.length > 1).reduce((a, ns) => a + ns.length, 0), 'all books of the seven collections with more than one book');
  assert.ok(!books.some(([c]) => c === 'nawawi' || c === 'qudsi'), 'a one-book collection only as its collection page');
  assert.equal(new Set(books.map(b => b.join('/'))).size, books.length, 'no duplicates');
  assert.ok(xml.includes(`<loc>${ORIGIN}/hadith/muslim/0</loc>`) && xml.includes(`<loc>${ORIGIN}/hadith/bukhari/97</loc>`));
  for (const [c, n] of [['muslim', 0], ['bukhari', 97], ['tirmidhi', 33]]) {
    const head = await api.head(INDEX, `/hadith/${c}/${n}`, ORIGIN);
    assert.doesNotMatch(head, /noindex/, `${c}/${n} is indexed`);
    assert.match(head, new RegExp(`<link rel="canonical" href="${ORIGIN.replace(/\./g, '\\.')}/hadith/${c}/${n}"`));
  }
});

test('P1: each page lists every JavaScript file it needs, once, dependencies first', () => {
  const links = modulePreloader(PUB);
  const list = p => [...links(p).matchAll(/href="\/js\/([^"]+)"/g)].map(m => m[1]);
  const home = list('/');
  for (const f of ['app.js', 'store.js', 'sb.js', 'i18n.js', 'ui.js', 'call.js', 'push.js', 'pages/home.js', 'pages/quran.js', 'articles.js', 'langsheet.js'])
    assert.ok(home.includes(f), f);
  assert.equal(new Set(home).size, home.length, 'no duplicates');
  assert.ok(home.indexOf('store.js') < home.indexOf('app.js') && home.indexOf('articles.js') < home.indexOf('pages/home.js'));
  for (const f of home) assert.ok(fs.existsSync(path.join(PUB, 'js', f)), f);
  assert.ok(list('/q/' + QID).includes('pages/detail.js') && !list('/q/' + QID).includes('pages/home.js'));
  assert.ok(list('/admin').includes('pages/admin.js'));
  assert.ok(list('/does-not-exist').includes('pages/notfound.js'));
  // every route module of the app resolves to a real page file
  const src = fs.readFileSync(path.join(PUB, 'js/app.js'), 'utf8');
  for (const [, , mod] of src.matchAll(/\['(\/[^']*)',\s*'(\w+)'\]/g)) assert.ok(fs.existsSync(path.join(PUB, 'js/pages', mod + '.js')), mod);
});

test('I1: the pictures the app shows exist as WebP and are smaller than the originals', () => {
  const homeJs = fs.readFileSync(path.join(PUB, 'js/pages/home.js'), 'utf8'), app = fs.readFileSync(path.join(PUB, 'js/app.js'), 'utf8') + homeJs;
  const tiles = [...homeJs.match(/HOME_TILES = \[([\s\S]*?)\n\];/)[1].matchAll(/\['(\w+)'/g)].map(m => `/img/look/cat-${m[1]}.webp`);   // js/look.js builds the name from the key
  assert.equal(new Set(tiles).size, 10, 'the ten home tiles');
  const refs = [...[...app.matchAll(/\/img\/[a-z0-9/-]+\.webp/g)].map(m => m[0]), ...tiles];
  assert.ok(refs.length >= 12, 'logo, premium and the home tiles');
  for (const r of tiles) assert.ok(fs.statSync(path.join(PUB, r)).size < 30_000, r);
  // the pictures of the design (banner, page headings) are named in the stylesheet
  const css = [...fs.readFileSync(path.join(PUB, 'css/app.css'), 'utf8').matchAll(/url\(["']?(\/img\/[^"')]+)/g)].map(m => m[1]);
  for (const r of ['/img/quran/hero-s.webp', '/img/quran/hero.webp', '/img/look/dusk.webp', '/img/look/dusk-s.webp', '/img/look/waves.webp']) assert.ok(css.includes(r), r);
  // the owner wants every picture clear: no blur, fade or dark glow over the page heads, the category photos and the wallpapers
  const shades = sheet => [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]])
    .filter(([sel]) => /\.wpg-(cat|hero|cap|card|full)|\.page-title|\.cat-ph|\.lb-photo|\.lb-sect/.test(sel) && !/\.wpg-full\.sharp/.test(sel))
    .filter(([, body]) => /filter:\s*blur|mask:|gradient\((\d+deg,)?\s*(transparent|rgba\((0,0,0|4,10,28),0?\.?0\d?\))|text-shadow:[^;]*(#050b1c|rgba\(0,0,0)/.test(body)).map(([sel]) => sel);
  assert.deepEqual(shades(fs.readFileSync(path.join(PUB, 'css/app.css'), 'utf8')), [], 'no shade over a photo');
  const drawn = [...new Set(css.filter(r => !r.endsWith('.webp')))].sort(); assert.deepEqual(drawn, ['/img/home9/corner-top.svg', '/img/home9/corners.svg'], 'only WebP in the stylesheet, and the coloured corners of Home');
  for (const r of drawn) { const s = fs.readFileSync(path.join(PUB, r), 'utf8'); assert.ok(s.length < 3000 && !/<image|data:|<script/.test(s), r + ': a small drawing'); }
  for (const r of [...refs, ...css]) assert.ok(fs.existsSync(path.join(PUB, r)), r);
  // the banner of Learn: two sizes of one photo
  for (const [f, max] of [['seek', 110_000], ['seek-l', 230_000]]) assert.ok(fs.statSync(path.join(PUB, `img/look/${f}.webp`)).size < max && fs.readFileSync(path.join(PUB, 'js/look.js'), 'utf8').includes(`/img/look/${f}.webp`), f);
  // the strip at the top of Reels, also in two sizes
  for (const [f, max] of [['strip', 55_000], ['strip-l', 85_000]]) assert.ok(fs.statSync(path.join(PUB, `img/reels/${f}.webp`)).size < max && fs.readFileSync(path.join(PUB, 'js/pages/reels.js'), 'utf8').includes(`/img/reels/${f}.webp`), f);
  // the hall of the string tasbeeh
  for (const [f, max] of [['hall.webp', 215_000], ['hall-s.webp', 110_000]]) assert.ok(fs.statSync(path.join(PUB, 'img/tasbeeh', f)).size < max, f);
  // the eight sections of Learn (js/catlibrary.js builds the name from the slug)
  const strips = [...fs.readFileSync(path.join(PUB, 'js/catlibrary.js'), 'utf8').match(/const STRIPS = \{([^}]*)\}/)[1].matchAll(/'([a-z-]+)':/g)].map(m => m[1]); assert.equal(strips.length, 8);
  for (const s of strips) assert.ok(fs.statSync(path.join(PUB, `img/sections/${s}.webp`)).size < 60_000, s);
  // the picture cards (js/look.js builds the name from the key) and nothing heavy among them
  for (const k of ['card-dua', 'card-qa', 'card-rulings', 'card-names', 'card-cats', 'card-ask', 'card-quran', 'card-hadith']) assert.ok(fs.statSync(path.join(PUB, `img/look/${k}.webp`)).size < 60_000, k);
  for (const k of ['dua', 'qa', 'rulings', 'names', 'cats', 'ask', 'quran', 'hadith']) { // sharp and large screens: at least 1200 px wide; both sizes have the height js/look.js reserves for them
    const size = f => { const b = fs.readFileSync(path.join(PUB, 'img/look', f)); assert.ok(b.length < 100_000, f); assert.equal(b.toString('latin1', 12, 16), 'VP8X', f); return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; };
    const [w, ht] = size(`card-${k}.webp`), [W, H] = size(`card-${k}-l.webp`), kept = Number(fs.readFileSync(path.join(PUB, 'js/look.js'), 'utf8').match(new RegExp(`HEIGHT = \\{[^}]*\\b${k}: (\\d+)`))[1]);
    assert.deepEqual([w, W, ht], [640, 1200, kept], k); assert.ok(Math.abs(H / W - ht / w) < 0.002, k);
  }
  for (const f of fs.readdirSync(path.join(PUB, 'img/cats')).filter(f => f.endsWith('.png'))) {
    const w = path.join(PUB, 'img/cats', f.replace(/\.png$/, '.webp'));
    assert.ok(fs.existsSync(w), w);   // store.js catImg asks for the .webp of every category picture
    assert.ok(fs.statSync(w).size < fs.statSync(path.join(PUB, 'img/cats', f)).size, f);
  }
});

// ---------------------------------------------------------------- through the real server
let app, base;
before(async () => {
  // JS_BUNDLE=0: these tests cover the per-page module list (the single-bundle mode is tests/bundle.test.mjs)
  app = createServer(loadConfig({ SITE_URL: ORIGIN, JS_BUNDLE: '0' }), { log() {}, warn() {}, error() {} });
  await new Promise(r => app.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${app.address().port}`;
});
after(() => app?.close());

test('E1: an unchanged file is answered with 304 and no body; a changed one is sent again', async () => {
  const r1 = await fetch(base + '/js/app.js'); const etag = r1.headers.get('etag'); await r1.text();
  assert.match(etag, /^W\/"[0-9a-z]+-[0-9a-z]+"$/);
  const r2 = await fetch(base + '/js/app.js', { headers: { 'If-None-Match': etag } });
  assert.equal(r2.status, 304); assert.equal(await r2.text(), ''); assert.equal(r2.headers.get('cache-control'), 'public, max-age=300');
  assert.equal((await fetch(base + '/js/app.js', { headers: { 'If-None-Match': 'W/"old-1"' } })).status, 200);
  const img = await fetch(base + '/img/home3/logo.webp'); assert.equal(img.headers.get('content-type'), 'image/webp'); await img.arrayBuffer();
  assert.equal((await fetch(base + '/img/home3/logo.webp', { headers: { 'If-None-Match': img.headers.get('etag') } })).status, 304);
});

test('E2: pages carry their head, preload list and an ETag; unknown pages are 404 without one', async () => {
  const r = await fetch(base + '/scholars'); const html = await r.text();
  assert.equal(r.status, 200);
  assert.match(html, /<link rel="canonical" href="https:\/\/ilm\.example\/scholars">/);
  assert.match(html, /<link rel="modulepreload" href="\/js\/pages\/scholars\.js">/);
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  const again = await fetch(base + '/scholars', { headers: { 'If-None-Match': r.headers.get('etag') } });
  assert.equal(again.status, 304);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /pages\/home\.js/); assert.ok(!/pages\/scholars\.js/.test(home));
  // the banner of the home page (design v6), in the sizes js/pages/home.js offers; and its light colours from the start
  const banner = home.match(/<link rel="preload" as="image" imagesrcset="([^"]+)" imagesizes="([^"]+)" type="image\/webp" fetchpriority="high">/);
  assert.equal(banner[1], '/img/home9/hero.webp 1200w, /img/home9/hero-l.webp 2000w');
  const homeJs = fs.readFileSync(path.join(PUB, 'js/pages/home.js'), 'utf8'); assert.ok(homeJs.includes(`srcset: '${banner[1]}'`) && homeJs.includes(`sizes: '${banner[2]}'`), 'the same picture as on the page, not a second one');
  const letters = x => [...x.matchAll(/<link rel="preload" as="font" type="font\/woff2" href="([^"]+)" crossorigin>/g)].map(m => m[1]);
  assert.deepEqual(letters(home), ['/fonts/Carlito-700.woff2', '/fonts/Caladea-700.woff2'], 'the letters of the picture'); for (const f of letters(home)) assert.ok(fs.existsSync(path.join(PUB, f)), f);
  assert.deepEqual(letters(html), [], 'on Home only');
  const signs = [...home.matchAll(/<link rel="preload" as="image" type="image\/webp" href="([^"]+)">/g)].map(m => m[1]);
  assert.deepEqual(signs, ['logo', 'premium', 'nav-home', 'nav-quran', 'nav-reels', 'nav-learn', 'nav-profile'].map(f => `/img/home9/${f}.webp`), 'the pictures of the header and the bottom bar'); for (const f of signs) assert.ok(fs.existsSync(path.join(PUB, f)), f);
  for (const w of banner[1].split(', ')) assert.ok(fs.existsSync(path.join(PUB, w.split(' ')[0])), w);
  assert.match(home, /<body class="qn-on qn-day is-home">/); assert.match(home, /name="theme-color" content="#dbe7fd"/);
  assert.match(html, /<body class="qn-on qn-night">/); assert.match(html, /name="theme-color" content="#0a1836"/);
  assert.doesNotMatch(home, /home3\/hero/, 'home: the old banner is not loaded first');
  assert.ok(!/rel="preload" as="image"/.test(html), 'other pages do not load the home picture');
  const amiri = /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?family=Amiri&display=swap">/;
  for (const p of ['/quran', '/quran/2', '/hadith/bukhari/1', '/dua', '/asma-ul-husna']) assert.match(await (await fetch(base + p)).text(), amiri, `${p}: the Arabic font starts with the page`);
  assert.ok(!amiri.test(home) && !amiri.test(html), 'other pages do not load the Arabic font');
  const q2 = await (await fetch(base + '/quran/2')).text();
  assert.match(q2, /<link rel="preload" as="fetch" href="\/data\/quran\/index\.json" crossorigin>/, 'surah page: the surah list starts at once');
  assert.match(q2, /<link rel="preload" as="fetch" href="\/data\/quran\/2\.json\.gz" crossorigin>/, 'surah page: the surah text starts at once');
  assert.ok(!/data\/quran\/\d+\.json\.gz" crossorigin>/.test(await (await fetch(base + '/quran/999')).text()), 'no preload for a bad surah number');
  const art = await fetch(base + '/articles/namaz'), ah = await art.text(); assert.equal(art.status, 200);
  assert.match(ah, /imagesrcset="\/img\/articles\/namaz-s\.webp 640w, \/img\/articles\/namaz\.webp 1024w"/); assert.match(ah, /<link rel="preload" as="fetch" href="\/data\/articles\/namaz\.json\.gz" crossorigin>/); assert.match(ah, /<meta property="og:type" content="article">/);
  assert.ok(!/img\/articles/.test(await (await fetch(base + '/articles/no-such-article')).text()), 'nothing is loaded early for an unknown article');
  const book = await (await fetch(base + '/quran')).text();
  assert.match(book, /<link rel="preload" as="font" type="font\/ttf" href="\/fonts\/UthmanicHafs-v3\.ttf" crossorigin>/, 'the Mushaf: its font starts at once');
  assert.match(book, /<link rel="preload" as="fetch" href="\/data\/quran\/mushaf\/index\.json" crossorigin>/); assert.ok(!/rel="preload" as="image"/.test(book), 'and no picture before it');
  const font = await fetch(base + '/fonts/UthmanicHafs-v3.ttf', { headers: { 'Accept-Encoding': 'br' } }); assert.equal(font.headers.get('content-type'), 'font/ttf'); assert.equal(font.headers.get('content-encoding'), 'br');
  assert.match(font.headers.get('cache-control'), /immutable/); assert.equal((await font.arrayBuffer()).byteLength, fs.statSync(new URL('../public/fonts/UthmanicHafs-v3.ttf', import.meta.url)).size);
  assert.ok(!/rel="preconnect" href="https:\/\/[^"]*supabase/.test(home), 'no Supabase configured: no connection hint');
  const sbApp = createServer(loadConfig({ SITE_URL: ORIGIN, JS_BUNDLE: '0', SUPABASE_URL: 'https://demo-ref.supabase.co/', SUPABASE_ANON_KEY: 'sb_publishable_test' }), { log() {}, warn() {}, error() {} });
  await new Promise(r => sbApp.listen(0, '127.0.0.1', r));
  try {
    const sbHtml = await (await fetch(`http://127.0.0.1:${sbApp.address().port}/quran`)).text();
    assert.match(sbHtml, /<link rel="preconnect" href="https:\/\/demo-ref\.supabase\.co" crossorigin>/, 'the Supabase connection opens early');
  } finally { await new Promise(r => sbApp.close(r)); }
  const nf = await fetch(base + '/no-such-page', { headers: { 'If-None-Match': r.headers.get('etag') } });
  assert.equal(nf.status, 404); assert.equal(nf.headers.get('etag'), null); assert.match(await nf.text(), /noindex/);
  const robots = await (await fetch(base + '/robots.txt')).text();
  for (const d of ['/admin', '/messages', '/login', '/api/']) assert.ok(robots.includes('Disallow: ' + d), d);
});
