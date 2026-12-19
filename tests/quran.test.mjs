// The Quran data (public/data/quran, built and cross-checked by tools/quran-import.mjs from the Tanzil "Simple" text
// downloaded from tanzil.net), the import's checks, and the search-engine tags of the Quran pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { build, crossCheck, skeleton, parseTanzil, sameLicence, FILES, SOURCE, TANZIL, CROSS, KNOWN } from '../tools/quran-import.mjs';
import { seo } from '../server/seo.js';

const DIR = new URL('../public/data/quran/', import.meta.url).pathname;
const index = JSON.parse(fs.readFileSync(DIR + 'index.json'));
const surah = n => JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + `${n}.json.gz`)));

// a made-up source shaped like the real one (the same surah lengths), so the import's checks can be tried
function fake() {
  const B = 'بِسْمِ اللَّهِ';
  const chapters = index.surahs.map(x => ({ chapter: x.n, name: x.name, englishname: x.en, arabicname: x.ar, revelation: x.rev === 'makki' ? 'Mecca' : 'Medina', verses: Array.from({ length: x.ayas }, () => ({})) }));
  const quran = [];
  for (const ch of chapters) for (let v = 1; v <= ch.verses.length; v++) quran.push({ chapter: ch.chapter, verse: v, text: ch.chapter === 1 && v === 1 ? B : (v === 1 && ch.chapter !== 9 ? B + ' ' : '') + 'نَصٌّ' });
  const info = { chapters, juzs: { references: index.juz.map(([c, v]) => ({ start: { chapter: c, verse: v } })) }, sajdas: { references: index.sajda.map(([c, v, o]) => ({ chapter: c, verse: v, obligatory: !!o })) } };
  return { edition: { quran }, info };
}

test('QR1: the import keeps the text as it is, moves the Bismillah out of verse 1 and refuses anything unexpected', () => {
  const { edition, info } = fake();
  const { index: ix, surahs } = build(edition, info);
  assert.equal(ix.bismillah, 'بِسْمِ اللَّهِ');
  assert.equal(surahs[1][0], 'بِسْمِ اللَّهِ', 'in al-Fatiha the Bismillah is verse 1');
  assert.equal(surahs[2][0], 'نَصٌّ'); assert.equal(surahs[9][0], 'نَصٌّ');
  assert.equal(Object.values(surahs).flat().length, 6236);
  const bad = f => { const x = structuredClone(fake()); f(x); return () => build(x.edition, x.info); };
  assert.throws(bad(x => { x.edition.quran.pop(); }), /6236 verses/);
  assert.throws(bad(x => { [x.edition.quran[8], x.edition.quran[9]] = [x.edition.quran[9], x.edition.quran[8]]; }), /out of order/);
  assert.throws(bad(x => { x.edition.quran.find(q => q.chapter === 2 && q.verse === 1).text = 'نَصٌّ'; }), /2:1 has no Bismillah/);
  assert.throws(bad(x => { x.edition.quran.find(q => q.chapter === 9 && q.verse === 1).text = 'بِسْمِ اللَّهِ نَصٌّ'; }), /9:1 must not/);
  assert.throws(bad(x => { x.edition.quran[20].text = 'نَصٌّ <b>'; }), /unexpected characters/);
  // Tanzil's spelling with a shadda on the first letter (95, 97) is kept as that surah's own Bismillah
  const v = fake(); v.edition.quran.find(q => q.chapter === 95 && q.verse === 1).text = 'بِّسْمِ اللَّهِ نَصٌّ';
  const b = build(v.edition, v.info);
  assert.equal(b.index.surahs[94].bism, 'بِّسْمِ اللَّهِ'); assert.equal(b.surahs[95][0], 'نَصٌّ'); assert.equal(b.index.surahs[1].bism, undefined);
  assert.throws(bad(x => { x.edition.quran.find(q => q.chapter === 95 && q.verse === 1).text = 'بِّسْمِ اللَّهِّ نَصٌّ'; }), /95:1 has no Bismillah/, 'one shadda only');
});

test('QR1b: the Tanzil download is read line by line and needs its copyright block', () => {
  const head = '#  Tanzil Quran Text (Simple, Version 1.1)\n#  Permission is granted to copy and distribute verbatim copies of this text, but CHANGING IT IS NOT ALLOWED.';
  const r = parseTanzil('1|1|بِسْمِ اللَّهِ\n1|2|نَصٌّ\n\n' + head + '\n');
  assert.deepEqual(r.quran, [{ chapter: 1, verse: 1, text: 'بِسْمِ اللَّهِ' }, { chapter: 1, verse: 2, text: 'نَصٌّ' }]);
  assert.match(r.notice, /CHANGING IT IS NOT ALLOWED/); assert.match(r.versesSha256, /^[0-9a-f]{64}$/);
  assert.throws(() => parseTanzil('1|1|نَصٌّ\n'), /copyright block/);
  assert.throws(() => parseTanzil('1|1|نَصٌّ\n<html>\n' + head), /unexpected line/);
});

test('QR2: the cross-check with the Uthmani copy passes only when the letters agree (apart from the known spelling)', () => {
  const surahs = {}; for (let n = 1; n <= 114; n++) surahs[n] = surah(n);
  const rows = []; for (let n = 1; n <= 114; n++) surahs[n].forEach((t, i) => rows.push([n, i + 1, (i === 0 && n !== 1 && n !== 9 ? index.bismillah + ' ' : '') + t]));
  const known = rows.map(r => KNOWN.includes(`${r[0]}:${r[1]}`) ? [r[0], r[1], r[2] + ' ك'] : r);
  assert.deepEqual(crossCheck(surahs, known), KNOWN);
  assert.throws(() => crossCheck(surahs, rows), /differ/, 'the known differences must really be there');
  const changed = known.map(r => r[0] === 2 && r[1] === 255 ? [2, 255, r[2].replace('ل', 'ر')] : r);
  assert.throws(() => crossCheck(surahs, changed), /2:255/, 'one changed letter is found');
  // the simple and Uthmani spelling of the same words fold to the same letters
  assert.equal(skeleton('ٱلْعَٰلَمِينَ'), skeleton('الْعَالَمِينَ'));
  assert.equal(skeleton('ٱلصِّرَٰطَ'), skeleton('الصِّرَاطَ'));
});

test('QR3: the committed data: pinned, licensed, 114 surahs, 6236 verses, 30 juz, 15 sajdas', () => {
  assert.match(SOURCE.commit, /^[0-9a-f]{40}$/); for (const s of [...Object.values(FILES), TANZIL.versesSha256, CROSS.sha256, CROSS.memberSha256]) assert.match(s, /^[0-9a-f]{64}$/);
  const lic = fs.readFileSync(DIR + 'LICENSE.txt', 'utf8');
  assert.match(lic, /Tanzil Quran Text \(Simple, Version 1\.1\)[\s\S]*tanzil\.net[\s\S]*PLEASE DO NOT REMOVE OR CHANGE THIS COPYRIGHT BLOCK[\s\S]*Creative Commons Attribution 3\.0[\s\S]*CHANGING IT IS NOT ALLOWED/);
  assert.match(lic, /free and unencumbered software released into the public domain/);
  assert.equal(index.surahs.length, 114); assert.equal(index.total, 6236);
  let total = 0;
  for (const x of index.surahs) {
    const a = surah(x.n); total += a.length;
    assert.equal(a.length, x.ayas, `surah ${x.n}`);
    assert.ok(a.every(t => /^[؀-ۿ ]+$/.test(t)), `surah ${x.n}: Arabic only`);
    if (x.n !== 1) assert.ok(!a[0].startsWith(index.bismillah), `surah ${x.n}: the Bismillah is not inside verse 1`);
    if (x.bism) assert.equal(x.bism.replace(/\u0651/g, ''), index.bismillah.replace(/\u0651/g, ''), `surah ${x.n}: its own Bismillah`);
  }
  assert.equal(total, 6236);
  assert.deepEqual(index.surahs.filter(x => x.bism).map(x => x.n), [95, 97]);
  // the one-file copy for the verse search is exactly the surah files
  assert.deepEqual(JSON.parse(zlib.gunzipSync(fs.readFileSync(DIR + 'all.json.gz'))), index.surahs.map(x => surah(x.n)));
  assert.equal(surah(1)[0], index.bismillah);
  assert.deepEqual([index.surahs[0].ayas, index.surahs[1].ayas, index.surahs[113].ayas], [7, 286, 6]);
  assert.deepEqual(index.surahs.map(x => x.n), Array.from({ length: 114 }, (_, i) => i + 1));
  assert.equal(index.juz.length, 30); assert.deepEqual(index.juz[0], [1, 1]); assert.deepEqual(index.juz[29], [78, 1]);
  assert.equal(index.sajda.length, 15);
  assert.equal(index.surahs.filter(x => x.rev === 'makki').length + index.surahs.filter(x => x.rev === 'madani').length, 114);
  // 27:30 has the Bismillah inside the surah; it stays there
  assert.ok(surah(27)[29].includes(index.bismillah));
});

test('QR4: search engines: the Quran page and one page per surah; anything else is not indexed', async () => {
  const api = seo({}, null), head = p => api.head('<head><!--seo:start--><!--seo:end--></head>', p, 'https://ilm.example', true);
  assert.match(await head('/quran'), /<title>क़ुरआन मजीद · The Holy Quran/);
  assert.match(await head('/quran/36'), new RegExp(`<title>सूरह ${index.surahs[35].name} \\(36\\)`));
  for (const p of ['/quran/0', '/quran/115', '/quran/abc', '/quran/036']) assert.match(await head(p), /noindex/, p);
  const map = await api.sitemap('https://ilm.example');
  assert.ok(map.includes('/quran</loc>') && map.includes('/quran/1</loc>') && map.includes('/quran/114</loc>'));
});

test('QR4: --check: a new year in the Tanzil copyright line is not a change; anything else is', () => {
  const have = fs.readFileSync(new URL('../public/data/quran/LICENSE.txt', import.meta.url), 'utf8');
  assert.match(have, /Copyright \(C\) 2007-\d{4} Tanzil Project/);
  assert.ok(sameLicence(have, have.replace(/(Copyright \(C\) 2007)-\d{4}/, '$1-2031')), 'only the year changed');
  assert.ok(!sameLicence(have, have.replace('CHANGING IT IS NOT ALLOWED', 'CHANGING IT IS ALLOWED')), 'the terms changed');
  assert.ok(!sameLicence(have, have + 'x'));
});
