// The prayer record, Ramadan, the quiz and the hidden words of /hifz: the parts that need no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';

const box = new Map();
globalThis.localStorage = { getItem: k => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: k => box.delete(k) };
globalThis.window = { APP_CONFIG: {}, addEventListener() {} };   // (the store asks for the settings of the page)
const w = await import('../public/js/worshipdata.js');
const { ramadanOf, fastTimes, nextFast } = await import('../public/js/ramadan.js');
const { TOPICS, ROUND, makeRound, saveScore, scores } = await import('../public/js/quiz.js');
const file = p => JSON.parse(gunzipSync(fs.readFileSync(new URL('../public/data/' + p, import.meta.url)))), plain = p => JSON.parse(fs.readFileSync(new URL('../public/data/' + p, import.meta.url)));
const owed = () => w.record().owed.c.join(' ');

test('W1: marking a prayer missed adds one to make up; changing it or marking it again takes that back', () => {
  w.setMark('2026-12-29', 0, 'p'); w.setMark('2026-12-29', 2, 'm'); assert.equal(w.marksOf('2026-12-29'), 'p-m---'); assert.equal(owed(), '0 0 1 0 0 0 0');
  w.setMark('2026-12-29', 2, 'p'); assert.equal(owed(), '0 0 0 0 0 0 0'); assert.equal(w.prayedOn('2026-12-29'), 2);
  w.setMark('2026-12-29', 3, 'x'); assert.equal(owed(), '0 0 0 0 0 0 0', 'an excused prayer is not made up');
  assert.equal(w.setMark('2026-12-29', 3, 'x'), '-'); assert.equal(w.marksOf('2026-12-29'), 'p-p---');
});
test('W2: a fast missed for an excuse is made up later; numbers never go below nothing; whole days are added to six prayers', () => {
  w.setMark('2027-02-10', 5, 'x'); assert.equal(owed(), '0 0 0 0 0 0 1'); w.setMark('2027-02-10', 5, 'f'); assert.equal(owed(), '0 0 0 0 0 0 0');
  w.setOwed(0, -3); assert.equal(owed(), '0 0 0 0 0 0 0'); w.addOwedDays(30); assert.equal(owed(), '30 30 30 30 30 30 0');
});
test('W3: days in a row, over the end of a month; the record outlives the page; broken storage does no harm', () => {
  for (const k of ['2026-02-27', '2026-02-28', '2026-03-01']) for (let i = 0; i < 5; i++) w.setMark(k, i, i === 4 ? 'x' : 'p');
  assert.equal(w.prayerStreak('2026-03-01'), 3); assert.equal(w.prayerStreak('2026-03-02'), 3, 'today is not over yet'); assert.equal(w.prayerStreak('2026-03-03'), 0);
  w.forgetMem(); assert.equal(w.marksOf('2026-02-28'), 'ppppx-'); assert.equal(owed(), '30 30 30 30 30 30 0');
  box.set('alfrzo.worship', '{"days":{"2026-01-01":["<b>",1],"x":["ppppp-",1]},"owed":{"c":[1,2]}}'); w.forgetMem(); assert.deepEqual(w.record().days, {}); assert.equal(owed(), '0 0 0 0 0 0 0');
});
test('W4: which Ramadan comes next, the number of the fast, and the shift for the moon', () => {
  const a = ramadanOf({ y: 2026, m: 12, d: 29 }); assert.deepEqual([a.year, a.in, a.days.length, a.days[0].day], [1448, 41, 29, { y: 2027, m: 2, d: 8 }]);
  const b = ramadanOf({ y: 2027, m: 2, d: 20 }); assert.deepEqual([b.in, b.today, b.days[12].day], [0, 13, { y: 2027, m: 2, d: 20 }]);
  assert.equal(ramadanOf({ y: 2027, m: 2, d: 20 }, -1).today, 12); assert.equal(ramadanOf({ y: 2027, m: 3, d: 9 }).year, 1449, 'on the day of Eid the next one is meant');
});
test('W5: sehri, iftar and what is counted down to', () => {
  const place = { lat: 23.7957, lng: 86.4304, tz: 'Asia/Kolkata' }, o = { method: 'karachi', asr: 'hanafi' }, d = { y: 2027, m: 2, d: 20 }, n = { y: 2027, m: 2, d: 21 }, f = fastTimes(d, place, o);
  assert.ok(f.sehri < f.iftar && f.iftar - f.sehri > 12 * 36e5 && f.iftar - f.sehri < 13.5 * 36e5);
  assert.equal(nextFast(new Date(+f.sehri - 6e4), d, n, place, o).what, 'sehri'); assert.equal(+nextFast(new Date(+f.sehri + 6e4), d, n, place, o).at, +f.iftar);
  const x = nextFast(new Date(+f.iftar + 6e4), d, n, place, o); assert.equal(x.what, 'sehri'); assert.equal(+x.at, +fastTimes(n, place, o).sehri); assert.equal(nextFast(new Date(+f.iftar + 6e4), d, undefined, place, o), null, 'after the last fast there is nothing to count');
});

test('W6: 400 quiz rounds: ten questions, four different answers, and the marked one is right by the data', () => {
  const index = plain('quran/index.json'), names = plain('names/names.json'), verses = file('quran/all.json.gz'), data = { index, names, verses };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  assert.equal(verses.length, 114);
  for (const topic of TOPICS) for (let i = 0; i < 100; i++) {
    const r = makeRound(topic, data, rnd); assert.equal(r.length, ROUND, topic);
    for (const q of r) {
      assert.equal(new Set(q.options).size, q.ask === 'where' ? 2 : 4); assert.ok(q.right >= 0); const v = q.options[q.right], s = index.surahs[(q.p.s || 1) - 1];
      if (q.ask === 'number') assert.equal(v, q.p.s); if (q.ask === 'verses') assert.equal(v, s.ayas); if (q.ask === 'which') assert.equal(v, q.p.n); if (q.ask === 'where') assert.equal(v, s.rev);
      if (q.ask === 'whichSurah') { assert.ok(verses[v - 1].includes(q.ar)); assert.ok(q.options.every(x => x === v || !verses[x - 1].includes(q.ar)), 'only one of the answers can be right'); }
      if (q.ask === 'whatNext') { assert.equal(verses[q.p.s - 1][q.p.v], v); assert.equal(verses[q.p.s - 1][q.p.v - 1], q.ar); }
      if (q.ask === 'meaning') { assert.equal(names[v - 1].arabic, q.ar); assert.equal(new Set(q.options.map(x => names[x - 1].meaning)).size, 4); } if (q.ask === 'nameOf') assert.equal(names[v - 1].meaning, q.p.m);
    }
  }
});
test('W7: the best result is kept', () => {
  assert.equal(saveScore('surah', 6, 10), true); assert.equal(saveScore('surah', 4, 10), false); assert.deepEqual(scores().surah, { best: 6, played: 2, right: 10, of: 20 });
});
