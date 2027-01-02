// The article library (data/articles, public/data/articles, public/js/library.js): every topic of every category has its own
// article in Hindi, English and Roman Hindi; verses and hadith are the site's own data; every photo is real, used once and
// credited; health, money and Islamic articles carry their note.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import crypto from 'node:crypto';
import { parse, build, looks } from '../data/articles/pack.mjs';
import { GLASS, HUES, lookOf, wordAt, keyWords } from '../public/js/artlook.js';
import { seo, LIBRARY } from '../server/seo.js';

const ROOT = new URL('../', import.meta.url).pathname, PUB = ROOT + 'public/', IMG = PUB + 'img/articles/';
const gz = p => JSON.parse(gunzipSync(readFileSync(PUB + 'data/articles/' + p + '.json.gz')));
const LIST = gz('index'), PAGES = LIST.map(a => gz(a.s)), PHOTOS = JSON.parse(readFileSync(ROOT + 'data/articles/photos.json', 'utf8'));
const LOOKS = looks(readFileSync(ROOT + 'data/articles/looks.txt', 'utf8'), LIST);   // fails when a word does not stand in its text or two articles look the same
const LANGS = ['en', 'hi', 'ro'], DEV = /[\u0900-\u0963\u0966-\u097f]/;
// the topics of the categories table: [group number, sort, slug] rows of migration 016
const SQL = readFileSync(ROOT + 'supabase/migrations/016_category_groups.sql', 'utf8');
const TOPICS = new Map([...SQL.matchAll(/\((\d), ?(\d+), ?'([a-z-]+)',/g)].map(m => [m[3], +m[1]]));

test('LI1: every topic has an article of its own; the packed files are what the texts say', () => {
  assert.equal(TOPICS.size, 85, 'the topics of migration 016');
  const have = new Set(LIST.map(a => a.c));
  assert.deepEqual([...TOPICS.keys()].filter(c => !have.has(c)), [], 'topics without an article');
  assert.equal(new Set(LIST.map(a => a.s)).size, LIST.length);
  assert.deepEqual(readdirSync(PUB + 'data/articles').sort(), [...LIST.map(a => a.s), 'index', 'credits'].map(s => s + '.json.gz').sort());
  for (const [i, a] of LIST.entries()) {
    const { item, page } = build(parse(readFileSync(`${ROOT}data/articles/${a.s}.txt`, 'utf8'), a.s), PHOTOS);
    assert.deepEqual([a, PAGES[i]], JSON.parse(JSON.stringify([{ ...item, ...LOOKS[a.s] }, page])), `${a.s} is out of date, run "node data/articles/pack.mjs"`);
  }
});

test('LI2: complete in Hindi, English and Roman Hindi, each in its own script; no two articles say the same', () => {
  const seen = new Map();
  for (const p of PAGES) {
    for (const l of LANGS) {
      const texts = [p.t[l], p.x[l], ...p.b.filter(b => !['img', 'q', 'he', 'hb'].includes(b.k)).map(b => b[l])];
      for (const s of texts) {
        assert.ok(typeof s === 'string' && s.trim().length > 1, `${p.s} ${l}`);
        if (l === 'hi') continue;
        assert.ok(!DEV.test(s), `${p.s} ${l}: ${s.slice(0, 80)}`);
      }
      assert.ok(l !== 'hi' || texts.every(s => DEV.test(s) || !/[a-z]{12}/.test(s)), p.s + ' hi');
      assert.ok(texts.join(' ').split(/\s+/).length > 330, `${p.s} ${l} is too short`);
      for (const s of texts) if (s.length > 70) { assert.ok(!seen.has(s), `${p.s}: the same sentence as in ${seen.get(s)}: ${s.slice(0, 90)}`); seen.set(s, p.s); }
    }
    const kinds = p.b.map(b => b.k), n = k => kinds.filter(x => x === k).length;
    assert.ok(n('h') >= 3 && n('ex') >= 1 && n('im') >= 1 && n('key') >= 4 && n('img') === 2, `${p.s}: headings, example, important, key points, photos ${JSON.stringify([n('h'), n('ex'), n('im'), n('key'), n('img')])}`);
    assert.ok([1, 2, 3].includes(p.l) && p.g.length >= 4, p.s);
  }
});

test('LI3: Islamic, health and money articles carry their note; Islamic articles stand on verses and hadith', () => {
  const need = { 1: 'islam', 2: 'health', 3: 'money' };
  for (const p of PAGES) { const want = need[TOPICS.get(p.c)]; if (want) assert.equal(p.note, want, p.s); assert.ok(['none', 'islam', 'health', 'money', 'law'].includes(p.note), p.s); }
  for (const p of PAGES.filter(p => TOPICS.get(p.c) === 1)) assert.ok(p.b.some(b => ['q', 'he', 'hb'].includes(b.k)), p.s + ' has no source');
  // "Bukhari 757" in a text opens that hadith on the site: every such number was found in the data
  const cited = /(Bukhari|Muslim|Abu Dawud|Tirmidhi|Nasai|Ibn Majah) \(?(\d+)\)?/g, book = { Bukhari: 'bukhari', Muslim: 'muslim', 'Abu Dawud': 'abudawud', Tirmidhi: 'tirmidhi', Nasai: 'nasai', 'Ibn Majah': 'ibnmajah' };
  let n = 0;
  for (const p of PAGES) for (const b of p.b) for (const m of String(b.en || '').matchAll(cited)) { if (Array.isArray(b.en) || b.k === 'he') continue; n++; assert.match(p.refs[`${book[m[1]]}:${m[2]}`] || '', /^\/hadith\/[a-z]+\/\d+#h-\d+$/, `${p.s}: ${m[0]}`); }
  assert.ok(n >= 30, String(n));
});

test('LI4: every photo is there, sharp enough, used once and credited (page, docs); nothing is left over', () => {
  const files = [], all = Object.entries(PHOTOS), urls = all.flatMap(([, a]) => a.map(p => p.url)), docs = readFileSync(ROOT + 'docs/ARTICLE_IMAGES.md', 'utf8');
  assert.equal(new Set(urls).size, urls.length, 'a photo is used twice');
  for (const [k, a] of all) {
    const head = /^(group|cat)-/.test(k); if (!head) files.push(k + '-s.webp');
    for (const [i, p] of a.entries()) {
      const f = k + (i ? '-' + i : '') + '.webp', b = readFileSync(IMG + f), at = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a])); files.push(f);
      assert.deepEqual([b.readUInt16LE(at + 3) & 0x3fff, b.readUInt16LE(at + 5) & 0x3fff], [p.w, p.h], f); assert.ok(p.w >= 840 && b.length < 260e3, `${f} ${b.length}`);
      assert.match(p.url, /^https:\/\/www\.flickr\.com\/photos\//, f); assert.ok(p.by, f); assert.ok(docs.includes(`| ${k + (i ? '-' + i : '')} | ${p.by.replaceAll('|', '/')} | ${p.url} |`), f + ' is not in docs/ARTICLE_IMAGES.md');
    }
  }
  assert.deepEqual(readdirSync(IMG).sort(), files.sort());
  const prints = files.map(f => crypto.createHash('sha1').update(readFileSync(IMG + f)).digest('hex')); assert.equal(new Set(prints).size, prints.length);
  for (const a of LIST) assert.equal(PHOTOS[a.s]?.length, 3, a.s); for (const c of TOPICS.keys()) assert.ok(PHOTOS['cat-' + c], c);
  assert.deepEqual(gz('credits'), Object.fromEntries(all.filter(([k]) => /^(group|cat)-/.test(k)).map(([k, [p]]) => [k, [p.by, p.url]])));
});

test('LI5: search engines get the title, description, photo and data of each article; all are in the sitemap', async () => {
  const api = seo({ supabaseReady: false }, null), index = readFileSync(PUB + 'index.html', 'utf8'), o = 'https://ilm.example';
  assert.equal(LIBRARY.size, LIST.length);
  const xml = await api.sitemap(o);
  for (const a of LIST) {
    const h = await api.head(index, '/articles/' + a.s, o); assert.ok(!/noindex/.test(h), a.s); assert.ok(h.includes(`<link rel="canonical" href="${o}/articles/${a.s}">`)); assert.ok(h.includes(`${o}/img/articles/${a.s}.webp`));
    const d = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(h)[1]); assert.equal(d['@type'], 'Article'); assert.ok(d.headline.length > 5 && d.datePublished === a.d);
    assert.ok(xml.includes(`<loc>${o}/articles/${a.s}</loc><lastmod>${a.d}</lastmod>`), a.s);
  }
  assert.match(await api.head(index, '/articles/no-such-article', o), /noindex/);
});

test('LI6: articles that were opened can be read again without internet', () => {
  const sw = readFileSync(PUB + 'sw.js', 'utf8'), re = n => new RegExp(new RegExp(`const ${n} = /(.+)/;`).exec(sw)[1]);
  for (const a of LIST) assert.match('/articles/' + a.s, re('READ_PAGES'));
  assert.doesNotMatch('/articles/3f2b8c1e-0000-4000-8000-00000000000a', re('READ_PAGES'), 'articles of the database need the internet');
  for (const f of ['/data/articles/index.json.gz', '/data/articles/namaz.json.gz', '/img/articles/namaz.webp']) assert.match(f, re('READ_FILES'));
});

test('LI7: every article has colours of its own and words that stand out, in all three languages; the colours exist and can be read', () => {
  const css = readFileSync(PUB + 'css/app.css', 'utf8');
  assert.equal(new Set(LIST.map(a => a.o)).size, LIST.length, 'no two articles look the same');
  for (const a of LIST) for (const l of LANGS) {
    const [t, x] = a.k[l]; assert.ok(t.length >= 1 && t.length <= 3 && x.length >= 3 && x.length <= 5, `${a.s} ${l}`);
    for (const [words, text] of [[t, a.t[l]], [x, a.x[l]]]) { let at = 0; for (const w of words) { const i = wordAt(text, w, at); assert.ok(i >= 0, `${a.s} ${l}: ${w}`); at = i + w.length; } assert.ok(words.join('').length < text.length * 0.75, `${a.s} ${l}: not everything stands out`); }
  }
  // tokens: each colour and tint is defined; the words on a pill have a contrast of 4.5 on its light and on its dark end, the text on each glass 7
  const lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); }, six = c => (c.length === 4 ? '#' + [...c.slice(1)].map(x => x + x).join('') : c);
  for (const k of HUES) { const m = new RegExp(`\\.c-${k}\\{--g1:(#\\w+);--g2:(#\\w+);--gt:(#\\w+)\\}`).exec(css), b = new RegExp(`\\.a-${k}\\{--a1:#\\w+;--a2:#\\w+;--b1:(#\\w+);--b2:(#\\w+)\\}`).exec(css); assert.ok(m && b, k); for (const c of [m[1], m[2]]) assert.ok(ratio(six(c), six(m[3])) >= 4.5, `${k} ${c}`); for (const c of [b[1], b[2]]) assert.ok(ratio(c, '#ffffff') >= 4.5, `button ${k} ${c}`); }
  const [, ti, tx] = /\.glass\{--ti:(#\w+);--tx:(#\w+)/.exec(css);
  for (const k of GLASS) { const m = new RegExp(`\\.gl-${k}\\{--s1:(#\\w+);--s2:(#\\w+)`).exec(css); assert.ok(m, k); for (const c of [m[1], m[2]]) for (const ink of [ti, tx]) assert.ok(ratio(c, ink) >= 7, `${k} ${c} ${ink}`); }
  // articles written in the app: always the same look for the same id, in the colours of their section
  const id = '0b7e2c8a-1111-4222-8333-444455556666'; assert.deepEqual(lookOf(null, id, 'family-life'), lookOf(undefined, id, 'family-life')); assert.ok(new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(lookOf(null, 'a' + i, 'health-wellness')))).size > 12);
  for (let i = 0; i < 60; i++) { const k = lookOf(null, 'x' + i, ''); assert.ok(GLASS.includes(k.glass) && HUES.includes(k.one) && HUES.includes(k.two) && k.one !== k.two); }
  assert.deepEqual(keyWords('नमाज़ की अहमियत और फ़ायदे', 2), ['अहमियत', 'फ़ायदे']); assert.deepEqual(keyWords('How should we have what they would', 3), []);
});
