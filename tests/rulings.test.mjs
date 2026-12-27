// /rulings (data/rulings, public/js/rulingsdata.js): every act has its picture, its name in three languages and a source that really
// is in the site's own Quran / hadith data and speaks about that act.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { KINDS, GROUPS, SOURCES, REVIEWED, isKind, refHref } from '../public/js/rulingsdata.js';
import { APP_ROUTES } from '../server/server.js';
import { seo } from '../server/seo.js';

const PUB = new URL('../public/', import.meta.url).pathname;
const gzs = new Map(), gz = p => { if (!gzs.has(p)) gzs.set(p, JSON.parse(gunzipSync(readFileSync(PUB + p)))); return gzs.get(p); };
const src = k => JSON.parse(readFileSync(new URL(`../data/rulings/${k}.json`, import.meta.url), 'utf8'));
const ACTS = KINDS.flatMap(({ k }) => src(k).map(a => ({ ...a, k })));
const bare = s => s.normalize('NFC').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');

test('RL1: seven rulings, each with acts; every text is there in Hindi, Urdu and English, in its own script', () => {
  assert.deepEqual(KINDS.map(k => k.k), ['farz', 'wajib', 'sunnat', 'mustahab', 'halal', 'makruh', 'haram']);
  assert.equal(new Set(ACTS.map(a => a.id)).size, ACTS.length, 'ids are unique');
  for (const { k } of KINDS) {
    assert.ok(src(k).length >= 3, k);
    assert.deepEqual(gz(`data/rulings/${k}.json.gz`), src(k), `${k}: the packed copy is out of date, run "node data/rulings/pack.mjs"`);
  }
  const words = (id, w) => { assert.ok(w.length === 3 || (w.length === 4 && /^[\u0600-\u06ff ﷺ.،:()\/]+$/.test(w[3])), id); assert.match(w[0], /[\u0900-\u097f]/, id); assert.match(w[1], /[\u0600-\u06ff]/, id); assert.match(w[2], /^[\x20-\x7e’ﷺ]+$/, id); assert.ok(!/[\u0600-\u06ff]/.test(w[0]), id); assert.ok(!/[\u0900-\u097f]/.test(w[1]), id); };
  for (const k of KINDS) { words(k.k, k.name); words(k.k, k.mean); words(k.k, k.tag); }
  for (const a of ACTS) { assert.ok(isKind(a.k), a.id); words(a.id, a.name); words(a.id, a.text); assert.match(a.ro, /^[A-Za-z0-9 ()',:ﷺ-]+$/, a.id); if (a.g || src(a.k).length > 24) words(a.id, GROUPS[a.g] || []); if (a.sub) words(a.id, a.sub); }
  for (const [g, w] of Object.entries(GROUPS)) { words(g, w); assert.ok(ACTS.some(a => a.g === g), g + ' is used'); }
  assert.equal(REVIEWED, false, 'not yet checked by a scholar: the page must keep saying so');
});

test('RL2: one picture per act and one banner per ruling, no extra ones; WebP, sharp enough and not too heavy', () => {
  const heroes = ['hero-all', ...KINDS.map(k => 'hero-' + k.k)];
  assert.deepEqual(readdirSync(PUB + 'img/rulings').sort(), [...ACTS.map(a => a.id), ...heroes].map(x => x + '.webp').sort());
  for (const x of [...ACTS.map(a => a.id), ...heroes]) {
    const b = readFileSync(`${PUB}img/rulings/${x}.webp`);
    assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 15), 'RIFFWEBPVP8', x);
    assert.ok(b.length < (x.startsWith('hero-') ? 260e3 : 130e3), `${x}: ${b.length} bytes`);
    // lossy WebP: width and height stand after the start code 9d 01 2a
    const at = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a])), w = b.readUInt16LE(at + 3) & 0x3fff, h = b.readUInt16LE(at + 5) & 0x3fff;
    if (x.startsWith('hero-')) assert.ok(w >= 1600, x); else assert.deepEqual([w, h], [960, 480], x);
  }
});

test('RL5: a photo from a photographer names them, links to its page and is listed in docs/RULING_IMAGES.md with its licence', () => {
  const doc = readFileSync(new URL('../docs/RULING_IMAGES.md', import.meta.url), 'utf8');
  for (const a of ACTS) if (a.ph) {
    assert.equal(a.ph.length, 2, a.id); assert.ok(a.ph[0].trim(), a.id); assert.match(a.ph[1], /^https:\/\/www\.flickr\.com\/photos\/[^/]+\/\d+\/?$/, a.id);
    assert.ok(doc.includes(`| ${a.id} |`) && doc.includes(a.ph[1]), a.id + ' is in the list');
  }
  const links = ACTS.filter(a => a.ph).map(a => a.ph[1]); assert.equal(new Set(links).size, links.length, 'no photo is used twice');
});

// a word of the act that must stand in the verse / hadith named as its source (letters only, without vowel signs)
const WORD = {
  namaz: /الصلو?اة|الصلوة/, wuzu: /فاغسلوا/, ruku: /اركعوا/, sajdah: /واسجدوا/, roza: /الصيام/, zakat: /الصدقات|الصدقت/, hajj: /حج/, witr: /الوتر/, 'eid-fitr': /العيدين/, 'eid-adha': /فصل/, qibla: /شطر المسجد الحرام/, 'masjid-dua': /افتح لي ابواب رحمتك/, shawwal: /شوال/, zina: /الزني/, suar: /لحم الخنزير/, khoon: /والدم/, jadoo: /السحر/, qurbani: /يضح/, fitra: /زكاة الفطر/, 'salam-jawab': /ردوها/,
  'sajda-tilawat': /السجدة/, attahiyyat: /التحيات/, 'dahini-karwat': /شقه الايمن/, miswak: /السواك/, 'dahine-haath-khana': /بيمينك/, 'baith-kar-peena': /ثلاثا/, 'salam-pehle': /السلام/, azan: /فليؤذن/, 'dahina-joota': /باليمين/,
  'takbeer-haath': /رفع يديه/, itikaf: /يعتكف/, tahajjud: /فتهجد/, chasht: /الضحي/, 'peer-jumerat': /الاثنين والخميس/, 'pani-zaya': /السرف|اسراف/, 'baayen-haath-khana': /بشماله/, 'khade-peena': /قائما/, 'lehsun-masjid': /الثوم/, 'idhar-udhar': /الالتفات/,
  sharab: /الخمر/, jua: /والميسر/, sood: /الربا/, gheebat: /يغتب/,
};
const WORDS = JSON.parse(readFileSync(new URL('./rulings-words.json', import.meta.url), 'utf8'));      // the same for the other acts: all of these
test('RL3: every source exists in the site data, is about the act, and its link opens an app page', () => {
  for (const a of ACTS) {
    assert.ok(WORD[a.id] || WORDS[a.id]?.length, a.id + ' has a word to look for');
    const word = { [a.ref.join()]: WORD[a.id] ? [WORD[a.id]] : WORDS[a.id].map(x => new RegExp(x)), 'tirmidhi,26,1879': [/قائما/], ...(WORDS[a.id + '+also'] && { [a.also.join()]: WORDS[a.id + '+also'].map(x => new RegExp(x)) }) };
    for (const ref of [a.ref, a.also].filter(Boolean)) {
      const [c, b, n] = ref;
      const text = c === 'q' ? gz(`data/quran/${b}.json.gz`)[n - 1] : gz(`data/hadith/${c}/${b}.json.gz`).find(r => r[0] === n)?.[1];
      assert.ok(text, `${a.id}: ${ref} is in the data`);
      for (const w of word[ref.join()]) assert.match(bare(text).replace(/[\u200e\u200f]/g, '').replace(/\s+/g, ' '), w, `${a.id}: ${ref}`);
      assert.ok(SOURCES[c]?.length === 4, c); assert.notEqual(c, 'muslim', 'Sahih Muslim is numbered differently in the dataset');
      assert.match(refHref(ref), c === 'q' ? /^\/quran\/\d+#v-\d+$/ : /^\/hadith\/[a-z]+\/\d+#h-\d+$/);
    }
  }
});

test('RL4: routes, search titles and sitemap; an unknown ruling is not indexed', async () => {
  for (const r of ['/rulings', '/rulings/:kind', '/rulings/:kind/:id']) assert.ok(APP_ROUTES.includes(r), r);
  const api = seo({}, null), head = p => api.head('<head><!--seo:start--><!--seo:end--></head>', p, 'https://ilm.example', true);
  assert.match(await head('/rulings'), /<title>[^<]*Farz, Wajib, Sunnat/);
  for (const k of KINDS) { const m = await head('/rulings/' + k.k); assert.match(m, /<title>[^<]*acts in pictures/, k.k); assert.ok(!m.includes('noindex'), k.k); }
  for (const a of ACTS) { const m = await head(`/rulings/${a.k}/${a.id}`); assert.ok(m.includes(`<title>${a.name[0]} - `), a.id); assert.ok(!m.includes('noindex'), a.id); }
  for (const p of ['/rulings/nope', '/rulings/sunnat/nope', '/rulings/haram/miswak']) assert.match(await head(p), /noindex/, p);
  const sm = await api.sitemap('https://ilm.example');
  for (const p of ['/rulings', '/rulings/sunnat', '/rulings/haram', '/rulings/sunnat/miswak', '/rulings/halal', '/rulings/halal/' + src('halal')[0].id]) assert.ok(sm.includes(`${p}</loc>`), p);
});
