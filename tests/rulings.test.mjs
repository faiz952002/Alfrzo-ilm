// /rulings (public/js/rulingsdata.js): every act has its picture, its name in three languages and a source that really
// is in the site's own Quran / hadith data and speaks about that act.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { KINDS, ACTS, SOURCES, REVIEWED, isKind, refHref } from '../public/js/rulingsdata.js';
import { APP_ROUTES } from '../server/server.js';
import { seo } from '../server/seo.js';

const PUB = new URL('../public/', import.meta.url).pathname;
const gz = p => JSON.parse(gunzipSync(readFileSync(PUB + p)));
const bare = s => s.normalize('NFC').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');

test('RL1: six rulings, each with acts; every text is there in Hindi, Urdu and English, in its own script', () => {
  assert.deepEqual(KINDS.map(k => k.k), ['farz', 'wajib', 'sunnat', 'mustahab', 'makruh', 'haram']);
  assert.equal(new Set(ACTS.map(a => a.id)).size, ACTS.length, 'ids are unique');
  for (const k of KINDS) assert.ok(ACTS.filter(a => a.k === k.k).length >= 3, k.k);
  const words = (id, w) => { assert.equal(w.length, 3, id); assert.match(w[0], /[\u0900-\u097f]/, id); assert.match(w[1], /[\u0600-\u06ff]/, id); assert.match(w[2], /^[\x20-\x7e’ﷺ]+$/, id); assert.ok(!/[\u0600-\u06ff]/.test(w[0]), id); assert.ok(!/[\u0900-\u097f]/.test(w[1]), id); };
  for (const k of KINDS) { words(k.k, k.name); words(k.k, k.mean); words(k.k, k.tag); }
  for (const a of ACTS) { assert.ok(isKind(a.k), a.id); words(a.id, a.name); words(a.id, a.text); assert.match(a.ro, /^[A-Za-z0-9 ()'-]+$/, a.id); if (a.sub) words(a.id, a.sub); }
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

// a word of the act that must stand in the verse / hadith named as its source (letters only, without vowel signs)
const WORD = {
  namaz: /الصلو?اة|الصلوة/, wuzu: /فاغسلوا/, ruku: /اركعوا/, sajdah: /واسجدوا/, roza: /الصيام/, zakat: /الصدقات|الصدقت/, hajj: /حج/, witr: /الوتر/, 'eid-fitr': /العيدين/, 'eid-adha': /فصل/, qibla: /شطر المسجد الحرام/, 'masjid-dua': /افتح لي ابواب رحمتك/, shawwal: /شوال/, zina: /الزني/, suar: /لحم الخنزير/, khoon: /والدم/, jadoo: /السحر/, qurbani: /يضح/, fitra: /زكاة الفطر/, 'salam-jawab': /ردوها/,
  'sajda-tilawat': /السجدة/, attahiyyat: /التحيات/, 'dahini-karwat': /شقه الايمن/, miswak: /السواك/, 'dahine-haath-khana': /بيمينك/, 'baith-kar-peena': /ثلاثا/, 'salam-pehle': /السلام/, azan: /فليؤذن/, 'dahina-joota': /باليمين/,
  'takbeer-haath': /رفع يديه/, itikaf: /يعتكف/, tahajjud: /فتهجد/, chasht: /الضحي/, 'peer-jumerat': /الاثنين والخميس/, 'pani-zaya': /السرف|اسراف/, 'baayen-haath-khana': /بشماله/, 'khade-peena': /قائما/, 'lehsun-masjid': /الثوم/, 'idhar-udhar': /الالتفات/,
  sharab: /الخمر/, jua: /والميسر/, sood: /الربا/, gheebat: /يغتب/,
};
test('RL3: every source exists in the site data, is about the act, and its link opens an app page', () => {
  for (const a of ACTS) {
    const word = { [a.ref.join()]: WORD[a.id], 'tirmidhi,26,1879': /قائما/ };
    assert.ok(WORD[a.id], a.id + ' has a word to look for');
    for (const ref of [a.ref, a.also].filter(Boolean)) {
      const [c, b, n] = ref;
      const text = c === 'q' ? gz(`data/quran/${b}.json.gz`)[n - 1] : gz(`data/hadith/${c}/${b}.json.gz`).find(r => r[0] === n)?.[1];
      assert.ok(text, `${a.id}: ${ref} is in the data`);
      assert.match(bare(text), word[ref.join()], `${a.id}: ${ref}`);
      assert.ok(SOURCES[c]?.length === 3, c); assert.notEqual(c, 'muslim', 'Sahih Muslim is numbered differently in the dataset');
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
  for (const p of ['/rulings', '/rulings/sunnat', '/rulings/haram', '/rulings/sunnat/miswak']) assert.ok(sm.includes(`${p}</loc>`), p);
});
