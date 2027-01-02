// The app's 12 languages: every text is there in each of them, in its own script and with the same
// places for names and numbers; the packed copies are up to date; chapter, surah and category names are complete.
// The texts are read from the source files themselves (the tables of i18n.js and every addStrings call).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PACKED, words, pack, versionLine } from '../tools/lang-build.mjs';
import { TITLED, readTitles } from '../tools/hadith-titles.mjs';

const at = p => new URL('../' + p, import.meta.url).pathname, read = p => fs.readFileSync(at(p), 'utf8');
const LANGS = ['hi', 'en', 'ur', 'ar', 'bn', 'gu', 'mr', 'ta', 'te', 'ml', 'kn', 'or'];
// the eight whose texts are all in data/lang, and their letters
const OWN = { bn: /[\u0980-\u09ff]/, gu: /[\u0a80-\u0aff]/, mr: /[\u0900-\u097f]/, ta: /[\u0b80-\u0bff]/, te: /[\u0c00-\u0c7f]/, ml: /[\u0d00-\u0d7f]/, kn: /[\u0c80-\u0cff]/, or: /[\u0b00-\u0b7f]/ };
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));

// where the call that starts at "(" ends, past strings and comments
function endOf(s, i) {
  let depth = 0, quote = '';
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (quote) { if (c === '\\') j++; else if (c === quote) quote = ''; } else if (`'"\``.includes(c)) quote = c;
    else if (c === '/' && s[j + 1] === '/') j = s.indexOf('\n', j);
    else if ('({['.includes(c)) depth++; else if (')}]'.includes(c) && --depth === 0) return j;
  }
  throw new Error('no end');
}
async function allTexts() {
  const { DICT } = await import('data:text/javascript,' + encodeURIComponent(read('public/js/i18n.js').replace('const DICT', 'export const DICT')));
  const T = Object.fromEntries(LANGS.map(l => [l, { ...DICT[l] }])); let calls = 0;
  for (const f of walk(at('public/js'))) {
    if (f.endsWith('/i18n.js')) continue;
    const s = fs.readFileSync(f, 'utf8');
    for (let i = s.indexOf('addStrings('); i >= 0; i = s.indexOf('addStrings(', i + 5)) {
      const before = path.basename(f).startsWith('i18n.') ? s.slice(0, i).replace(/^import.*$/mg, '').replace(/^export /mg, '') : '';
      const got = new Function('addStrings', `${before};return [${s.slice(i + 11, endOf(s, i + 10))}]`)(() => {}); calls++;
      LANGS.forEach((l, n) => Object.assign(T[l], got[n] || {}));
    }
  }
  assert.ok(calls > 20, `${calls} addStrings calls read`);
  for (const l of PACKED) for (const [k, v] of Object.entries(words(l))) { assert.ok(!(k in T[l]), `${l} ${k} is written twice`); T[l][k] = v; }
  return T;
}
const T = await allTexts(), places = s => (s.match(/\{\w+\}/g) || []).sort().join();

test('L1: every text of the app exists in all 12 languages, with the same places for names and numbers', () => {
  const keys = Object.keys(T.en); assert.ok(keys.length > 1800, String(keys.length));
  for (const l of LANGS) {
    assert.deepEqual(keys.filter(k => !T[l][k]?.trim()), [], `texts missing in ${l}`);
    assert.deepEqual(keys.filter(k => places(T[l][k]) !== places(T.en[k])).map(k => `${k}: ${T[l][k]}`), [], `other {places} in ${l}`);
    assert.deepEqual(Object.keys(T[l]).filter(k => !(k in T.en) && !/^(c[td]\.|sn$)/.test(k)), [], `texts only in ${l}`);
  }
});

test('L2: Urdu and Arabic are written in their own letters', () => {
  const own = new Set(['art.lang.hi', 'art.lang.en', 'lang.cur', 'lang.title', 'lang.note', 'ask.ph', 'ask.lang.hi']);
  for (const l of ['ur', 'ar']) for (const [k, v] of Object.entries(T[l])) {
    if (own.has(k)) continue;
    if (/[a-z]{3}/i.test(T.en[k] || 'abc')) assert.match(v, /[\u0600-\u06ff]/, `${l} ${k}: ${v}`);
    assert.ok(!/[\u0900-\u097f]/.test(v), `Hindi letters in ${l} ${k}`);
    if (l === 'ar') assert.ok(!/[ٹڈڑںےہھگپچژ]/.test(v), `Urdu letters in ar ${k}: ${v}`);
  }
});

test('L2b: the other languages are written in their own letters, with no letters of a neighbour', () => {
  const own = new Set(['art.lang.hi', 'art.lang.en', 'lang.title', 'ask.ph', 'ask.lang.hi']), all = Object.entries(OWN);
  for (const [l, re] of all) for (const [k, v] of Object.entries(T[l])) {
    if (own.has(k)) continue;
    // (names of brands, units and short codes stay in Latin letters, as in English)
    if (/[a-z]{3}/i.test(T.en[k] || 'abc') && v !== T.en[k]) assert.match(v, re, `${l} ${k}: ${v}`);
const plain = v.replace(/[\u0964\u0965]/g, '');      // the full stop of Bengali and Hindi is the same sign
    assert.deepEqual(all.filter(([x, r]) => x !== l && r.test(plain)).map(([x]) => x), [], `${l} ${k}: ${v}`);
    assert.ok(!/[\u0600-\u06ff]/.test(v.replace(/[\u060c\u061b\u061f]/g, '')) || /[\u0600-\u06ff]/.test(T.en[k] || ''), `Arabic letters in ${l} ${k}: ${v}`);
  }
  // the same text as English: only what is the same everywhere
  for (const [l] of all) { const same = Object.keys(T.en).filter(k => /[a-z]{3}/i.test(T.en[k]) && T[l][k] === T.en[k]); assert.ok(same.length <= 45, `${l}: ${same.length} texts as in English: ${same.join(' ')}`); }
});

test('L3: the packed copies the site loads are up to date (else: node tools/lang-build.mjs)', () => {
  assert.ok(read('public/js/i18n.js').includes(versionLine()));
  for (const l of PACKED) {
    const f = fs.readFileSync(at(`public/data/lang/${l}.json.gz`)); assert.ok(f.length < 60e3, `${l}: ${f.length} bytes`);
    assert.deepEqual(JSON.parse(zlib.gunzipSync(f)), words(l)); assert.match(pack(l).version, /^[0-9a-f]{8,}$/);
  }
});

test('L4: every category of the database has its name in each language of the files, and each group its description', () => {
  const sql = read('supabase/migrations/001_base_schema.sql') + read('supabase/migrations/016_category_groups.sql');
  const groups = [...sql.matchAll(/^ \(\d, '([a-z-]+)', /mg)].map(m => m[1]), topics = [...sql.matchAll(/\(\d, ?\d+,'([a-z-]+)'/g)].map(m => m[1]);
  assert.equal(groups.length, 8); assert.equal(topics.length, 85);
  for (const l of PACKED) {
    assert.deepEqual([...groups, ...topics].filter(k => !T[l]['ct.' + k]), [], `names missing in ${l}`);
    assert.deepEqual(groups.filter(k => !T[l]['cd.' + k]), [], `descriptions missing in ${l}`);
  }
});

test('L5: the chapters of the hadith books have their names in all four languages', () => {
  let n = 0;
  for (const c of [...TITLED, 'hadeethenc']) {
    const { books } = JSON.parse(read(`public/data/hadith/${c}/index.json`)), names = TITLED.includes(c) ? readTitles(c) : null;
    for (const b of books) {
      if (!b.title) continue;      // (a part without a heading in the source)
      n++; assert.match(b.title_hi, /[\u0900-\u097f]/, `${c} ${b.n}`); assert.match(b.title_ur, /[\u0600-\u06ff]/, `${c} ${b.n}`); assert.match(b.title_ar, /[\u0600-\u06ff]/, `${c} ${b.n}`);
      if (names) assert.deepEqual({ hi: b.title_hi, ur: b.title_ur, ar: b.title_ar }, { ...names.get(b.n) }, `${c} ${b.n}: run "node tools/hadith-titles.mjs"`);
    }
  }
  assert.ok(n >= 342, String(n));
});

test('L6: surah names, languages of scholars, and mixed lines in each language', async () => {
  const { setLang, langName, t, comma } = await import('../public/js/i18n.js'), { surahName, surahMatches } = await import('../public/js/surahnames.js');
  const { surahs } = JSON.parse(read('public/data/quran/index.json')), baqarah = surahs[1];
  for (const l of LANGS) { setLang(l); const all = surahs.map(surahName); assert.equal(new Set(all).size, 114, l); assert.ok(all.every(Boolean), l); }
  // the eight languages have the names in their own file, each in its own letters (here the file is not loaded: the names of the index)
  for (const [l, re] of Object.entries(OWN)) { const names = T[l].sn.split('|'); assert.equal(names.length, 114, l); assert.equal(new Set(names).size, 114, l); assert.ok(names.every(n => re.test(n) && !/[a-z]/i.test(n)), l); setLang(l); assert.equal(surahName(baqarah), 'Al-Baqara'); }
  setLang('hi'); assert.match(surahName(baqarah), /बक़रह/); assert.equal(langName('Urdu'), 'उर्दू');
  setLang('ur'); assert.equal(surahName(baqarah), 'البقرة'); assert.equal(langName('Hindi'), 'ہندی'); assert.equal(comma(), '، ');
  assert.equal(langName('Sindhi'), 'Sindhi', 'a language without a name of its own stays as it was typed');
  for (const q of ['baqara', 'Al-Baqarah', 'बक़रा', 'بقرہ', 'البقرة', '2']) assert.ok(surahMatches(baqarah, q), q);
  assert.equal(t('n.answer', { scholar: 'Sheikh Ali' }).includes('\u2068Sheikh Ali\u2069'), true, 'an English name does not pull the text beside it to its side');
  setLang('en'); assert.equal(langName('Bengali'), 'Bengali'); assert.equal(t('n.answer', { scholar: 'Sheikh Ali' }), 'Sheikh Ali answered your question.');
});

test('L7: dates, times and "days ago" in Odia come from the app itself (Chrome has no Odia names); the other languages use the browser\'s', async () => {
  const { setLang, dateIn, agoIn, langName, locale } = await import('../public/js/i18n.js'), d = '2027-01-02T09:05:00Z', full = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
  setLang('or');
  assert.equal(dateIn(d, full).replace(/,/g, ''), 'ଶନିବାର 2 ଜାନୁଆରୀ 2027');
  const months = Array.from({ length: 12 }, (_, i) => dateIn(new Date(Date.UTC(2027, i, 5)), { day: 'numeric', month: 'short', timeZone: 'UTC' })), days = ['long', 'short', 'narrow'].map(weekday => Array.from({ length: 7 }, (_, i) => dateIn(new Date(Date.UTC(2027, 0, 3 + i)), { weekday, timeZone: 'UTC' })));
  assert.equal(new Set(months).size, 12); assert.ok(days.every(x => new Set(x).size === 7)); assert.equal(days[0][0], 'ରବିବାର'); assert.equal(days[1][5], 'ଶୁକ୍ର');
  for (const x of [...months, ...days.flat(), dateIn(d, { dateStyle: 'medium', timeZone: 'UTC' })]) { assert.match(x, /[\u0b00-\u0b7f]/); assert.ok(!/undefined|[a-z]/i.test(x), x); }
  assert.match(dateIn(d, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }), /^9:05\sam$/i); assert.equal(dateIn(undefined, full), '');
  assert.deepEqual([[0, 'second'], [-5, 'minute'], [-3, 'hour'], [-1, 'day'], [-4, 'day']].map(x => agoIn(...x)), ['ଏବେ', '5 ମିନିଟ୍ ପୂର୍ବେ', '3 ଘଣ୍ଟା ପୂର୍ବେ', 'ଗତକାଲି', '4 ଦିନ ପୂର୍ବେ']);
  for (const n of ['Urdu', 'Hindi', 'English', 'Arabic', 'Bengali', 'Gujarati', 'Marathi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Odia', 'Persian']) assert.match(langName(n), /^[\u0b00-\u0b7f]+$/, n);
  for (const l of LANGS) if (l !== 'or') { setLang(l); assert.equal(dateIn(d, full), new Date(d).toLocaleDateString(locale(), full), l); assert.equal(agoIn(-3, 'day'), new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-3, 'day'), l); }
  setLang('en');
});

test('L8: the line in the picture at the end of the pages: the word in gold is "Quran" in every language', () => {
  const words8 = { hi: 'क़ुरआन', ur: 'قرآن', ar: 'القرآن', bn: 'কুরআন', gu: 'કુરઆન', mr: 'कुरआन', ta: 'குர்ஆன்', te: 'ఖురాన్', ml: 'ഖുർആൻ', kn: 'ಕುರ್\u200cಆನ್', or: 'କୁରଆନ' };
  for (const l of LANGS) if (l !== 'en') assert.equal(T[l]['qn.foot'].split(' ')[l === 'ar' ? 1 : 0], words8[l], l);
});
