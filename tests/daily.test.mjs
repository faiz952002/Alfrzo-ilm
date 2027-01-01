// Prayer times (public/js/prayer.js) and Hijri dates (public/js/hijri.js): pure functions, checked without a browser.
// Reference times: the `adhan` library 4.4.3 (batoulapps, MIT), same method and Asr setting, times in UTC.
// During development the two were compared for 21 cities x 5 methods x 2 Asr rules x 365 days: below 40° latitude
// they never differed by more than 1 minute (rounding), so 1 minute is the allowed difference here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prayerTimes, nextPrayer, dayAt, METHODS, CITIES, qibla, kaabaKm } from '../public/js/prayer.js';
import { layout } from '../public/js/qiblamap.js';
import { zakat } from '../public/js/zakat.js';
import { toHijri, upcoming, hijriMonth, hijriSupported } from '../public/js/hijri.js';

const REF = [
  ['Dhanbad', 23.7957, 86.4304, 'karachi', 'hanafi', '2026-12-09', '23:25 00:45 06:07 09:52 11:28 12:48'],
  ['Dhanbad', 23.7957, 86.4304, 'karachi', 'shafi', '2026-06-21', '22:00 23:28 06:17 09:34 13:04 14:32'],
  ['Delhi', 28.6139, 77.209, 'mwl', 'hanafi', '2027-03-01', '23:58 01:17 07:05 11:12 12:51 14:05'],
  ['Srinagar', 34.0837, 74.7973, 'isna', 'shafi', '2026-12-21', '00:48 02:02 07:00 09:37 11:55 13:10'],
  ['Chennai', 13.0827, 80.2707, 'egypt', 'hanafi', '2026-09-15', '23:11 00:28 06:35 10:55 12:40 13:49'],
  ['Makkah', 21.4225, 39.8262, 'makkah', 'shafi', '2027-02-10', '02:37 03:54 09:35 12:51 15:16 16:46'],
  ['Dubai', 25.2048, 55.2708, 'mwl', 'shafi', '2026-07-04', '00:04 01:33 08:24 11:46 15:13 16:37'],
];
const KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const mins = hhmm => { const [a, b] = hhmm.split(':').map(Number); return a * 60 + b; };
const diff = (a, b) => { const d = Math.abs(a - b) % 1440; return Math.min(d, 1440 - d); };

test('D1: prayer times match the adhan library within 1 minute (5 methods, Hanafi and standard Asr)', () => {
  for (const [name, lat, lng, method, asr, day, ref] of REF) {
    const [y, m, d] = day.split('-').map(Number);
    const got = prayerTimes(y, m, d, lat, lng, { method, asr });
    ref.split(' ').forEach((r, i) => {
      const g = got[KEYS[i]].toISOString().slice(11, 16);
      assert.ok(diff(mins(g), mins(r)) <= 1, `${name} ${day} ${method}/${asr} ${KEYS[i]}: ${g} vs ${r}`);
    });
  }
});

test('D2: sane order, whole minutes, Hanafi Asr later, Umm al-Qura Isha = Maghrib + 90 min', () => {
  const dh = CITIES[0];
  for (const method of Object.keys(METHODS)) {
    const x = prayerTimes(2026, 12, 9, dh.lat, dh.lng, { method });
    for (let i = 1; i < KEYS.length; i++) assert.ok(x[KEYS[i]] > x[KEYS[i - 1]], `${method}: ${KEYS[i]} after ${KEYS[i - 1]}`);
    for (const k of KEYS) assert.equal(+x[k] % 60e3, 0);
  }
  const shafi = prayerTimes(2026, 12, 9, dh.lat, dh.lng, { asr: 'shafi' }), hanafi = prayerTimes(2026, 12, 9, dh.lat, dh.lng, { asr: 'hanafi' });
  assert.ok(hanafi.asr - shafi.asr > 30 * 60e3);
  const mk = prayerTimes(2027, 2, 10, 21.4225, 39.8262, { method: 'makkah' });
  assert.equal((mk.isha - mk.maghrib) / 60e3, 90);
});

test('D3: next prayer and the day at a time zone', () => {
  const dh = CITIES.find(c => c.name === 'Dhanbad');
  assert.deepEqual(dayAt(new Date('2026-12-09T20:00:00Z'), 'Asia/Kolkata'), { y: 2026, m: 12, d: 10 });
  // 10:00 IST: next is Dhuhr the same day
  let n = nextPrayer(new Date('2026-12-09T04:30:00Z'), dh, { method: 'karachi', asr: 'hanafi' });
  assert.equal(n.name, 'dhuhr'); assert.equal(n.at.toISOString().slice(11, 16), '06:07');
  // 23:00 IST, after Isha: next is Fajr of the next day (sunrise is never "next prayer")
  n = nextPrayer(new Date('2026-12-09T17:30:00Z'), dh, { method: 'karachi', asr: 'hanafi' });
  assert.equal(n.name, 'fajr'); assert.ok(n.at > new Date('2026-12-09T17:30:00Z'));
});

test('D4: Hijri date, shift for moon sighting, month and coming special days', () => {
  assert.ok(hijriSupported());
  assert.deepEqual(toHijri(2026, 12, 9), { y: 1448, m: 6, d: 29 });
  assert.deepEqual(toHijri(2026, 12, 9, -1), { y: 1448, m: 6, d: 28 });
  assert.deepEqual(toHijri(2027, 3, 9), { y: 1448, m: 10, d: 1 }); // Eid al-Fitr 1448 (Umm al-Qura)
  const month = hijriMonth(2026, 12, 9);
  assert.ok(month.length === 29 || month.length === 30);
  assert.ok(month.every(x => x.hijri.m === 6)); assert.equal(month[0].hijri.d, 1);
  const ev = upcoming(2026, 12, 9, 0, 9);
  assert.deepEqual(ev.map(e => e.key), ['israa', 'shaban', 'ramadan', 'qadr', 'fitr', 'arafah', 'adha', 'newyear', 'ashura']);
  assert.equal(ev.find(e => e.key === 'fitr').date.toISOString().slice(0, 10), '2027-03-09');
  assert.ok(ev.every((e, i) => i === 0 || e.days >= ev[i - 1].days));
});

test('D5: Qibla direction matches the adhan library (to 0.01°) and the distance to Makkah is right', () => {
  // adhan 4.4.3 Qibla(): Dhanbad 276.42, Dubai 258.23, Karachi 267.74, London 118.99, Madinah 176.24
  for (const [name, ref] of [['Dhanbad', 276.42], ['Dubai', 258.23], ['Karachi', 267.74], ['London', 118.99], ['Madinah', 176.24]]) {
    const c = CITIES.find(x => x.name === name);
    assert.ok(Math.abs(qibla(c.lat, c.lng) - ref) < 0.01, name);
  }
  const dh = CITIES.find(x => x.name === 'Dhanbad');
  assert.equal(Math.round(kaabaKm(dh.lat, dh.lng)), 4770);
  assert.ok(kaabaKm(21.4225, 39.8262) < 1);
  // the round map: from the reader's sign to Makkah's is the angle of the Qibla, and both signs stay well inside the ring
  for (const c of [...CITIES.filter(x => x.name !== 'Makkah'), { name: 'New York', lat: 40.71, lng: -74.01 }, { name: 'Jeddah', lat: 21.54, lng: 39.17 }, { name: 'Honolulu', lat: 21.31, lng: -157.86 }]) {
    const b = qibla(c.lat, c.lng), { me, makkah, zoom } = layout(kaabaKm(c.lat, c.lng), b), a = (Math.atan2(makkah[0] - me[0], me[1] - makkah[1]) * 180 / Math.PI + 360) % 360;
    assert.ok(Math.abs(a - b) < 1e-6, c.name); assert.ok(Math.hypot(...me) <= .56 && Math.hypot(...me) >= .24 && zoom > 0, c.name + ' ' + Math.hypot(...me));
  }
});

test('D6: zakat: 2.5% of net wealth at or above the nisab; nothing below it; no answer without a price', () => {
  // a gold weight without its price: no "not due" answer, the price is asked for
  let m = zakat({ goldG: 100, silverPrice: 90, cash: 20000 });
  assert.deepEqual(m.missing, ['gold']); assert.equal(m.due, false);
  m = zakat({ goldG: 100, goldPrice: 7000, silverPrice: 90, cash: 20000 }); assert.deepEqual(m.missing, []); assert.equal(m.due, true);
  assert.equal(zakat({ cash: 100000 }).nisab, null);
  assert.equal(zakat({ cash: 100000 }).due, false);
  let r = zakat({ cash: 50000, silverPrice: 100 });              // nisab 612.36 g x 100 = 61,236
  assert.deepEqual([r.nisab, r.due, r.amount], [61236, false, 0]);
  r = zakat({ cash: 80000, goldG: 10, goldPrice: 7000, silverPrice: 100, business: 20000, owed: 5000, debts: 15000 });
  assert.deepEqual([r.assets, r.net, r.due, r.amount], [175000, 160000, true, 4000]);
  r = zakat({ cash: 160000, goldPrice: 7000, basis: 'gold' });    // gold nisab 87.48 g x 7000 = 612,360
  assert.deepEqual([r.nisab, r.due], [612360, false]);
  r = zakat({ cash: '-500', debts: 'abc', silverPrice: 100 });    // nonsense input counts as 0
  assert.deepEqual([r.assets, r.net, r.amount], [0, 0, 0]);
  r = zakat({ cash: 80000, metal: 70000, business: 20000, other: 5000, silverPrice: 100 });    // gold and silver as one value, other goods
  assert.deepEqual([r.assets, r.missing, r.due, r.amount], [175000, [], true, 4375]);
});

test('D6b: beads on a string: none lies in another, the bead on its way pushes the counted ones, and a bead taken back is not added again by the account', async () => {
  globalThis.window ??= {}; const { beadPlaces } = await import('../public/js/tbstring.js'), { mergeDays } = await import('../public/js/tasbeehsync.js');
  const d = 40, from = 150, to = 320, end = 420; let before = null;
  for (let at = 5; at <= 7; at = Math.round((at + 0.05) * 100) / 100) {
    const l = beadPlaces(at, from, to, d, end), x = Object.fromEntries(l);
    for (let i = 1; i < l.length; i++) { assert.ok(l[i][1] - l[i - 1][1] >= d - 1e-9, `at ${at}: beads ${l[i - 1]} and ${l[i]}`); assert.equal(l[i - 1][0], l[i][0] + 1, 'one after the other'); }
    assert.ok(l[0][1] <= 0 && l.at(-1)[1] >= end - d, 'the string is full at both ends');
    if (before) for (const [n, s] of l) if (n in before) assert.ok(s >= before[n] - 1e-9 && s - before[n] < 20, `bead ${n} moves on without a jump`);
    before = x;
  }
  assert.deepEqual(beadPlaces(5, from, to, d, end).filter(([n]) => n === 5 || n === 4), [[5, 150], [4, 320]]);    // five are counted: the next one waits on the left
  const days = { '2026-12-31': { subhan: 9 } }; assert.equal(mergeDays(days, { '2026-12-31': { subhan: 10, hamd: 3 } }, { '2026-12-31': { subhan: 1 } }), true);
  assert.deepEqual(days, { '2026-12-31': { subhan: 9, hamd: 3 } }); mergeDays(days, { '2026-12-31': { subhan: 15 } }, { '2026-12-31': { subhan: 1 } }); assert.equal(days['2026-12-31'].subhan, 14);
  mergeDays(days, { '2026-12-31': { subhan: 20 } }); assert.equal(days['2026-12-31'].subhan, 20);
});

test('D6c: every photo and category of the wallpaper gallery has its name in Hindi, Urdu and Arabic, in the right script', async () => {
  const fs = await import('node:fs'), read = f => JSON.parse(fs.readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
  const g = read('wallpapers.json'), n = read('wallpaper-names.json');
  const script = [/^[\u0900-\u097f\s\d,:।()ﷺ-]+$/, /^[\u0600-\u06ff\s\d():\ufdfa-]+$/, /^[\u0600-\u06ff\s\d(),:.\ufdfa-]+$/];
  for (const [what, list, table] of [['photo', g.wallpapers.map(w => w.title), n.titles], ['category', g.categories.map(c => c.blurb), n.blurbs]]) {
    assert.deepEqual(Object.keys(table).sort(), [...new Set(list)].sort(), what + ': none missing, none left over');
    for (const [en, l] of Object.entries(table)) { assert.equal(l.length, 3, en); l.forEach((x, i) => assert.match(x, script[i], `${en} [${['hi', 'ur', 'ar'][i]}]`)); }
    for (const i of [0, 1, 2]) { const v = Object.values(table).map(l => l[i]); assert.equal(new Set(v).size, v.length, 'no two alike'); }
  }
});

test('D6d: the second set of wallpapers - 1000 photos, each with its files, photographer, free licence, source and names in four languages; none twice', async () => {
  const fs = await import('node:fs'), url = f => new URL('../public' + f, import.meta.url), read = f => JSON.parse(fs.readFileSync(url('/data/' + f), 'utf8'));
  const { moreRows } = await import('../public/js/wpdata.js'), d = read('wallpapers-more.json'), first = read('wallpapers.json'), rows = moreRows(d);
  assert.ok(rows.length >= 1000, String(rows.length));
  const cats = new Set(first.categories.map(c => c.slug)), script = [/^[\u0900-\u097f\s\d,():।ﷺ-]+$/, /^[\u0600-\u06ff\s\d():\ufdfa-]+$/, /^[\u0600-\u06ff\s\d(),:.\ufdfa-]+$/];
  const ids = new Set(first.wallpapers.map(w => w.id)), sources = new Set(first.wallpapers.map(w => decodeURIComponent(w.source_url)));
  for (const w of rows) {
    assert.match(w.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/); assert.ok(!ids.has(w.id), 'twice: ' + w.id); ids.add(w.id);
    const src = decodeURIComponent(w.src); assert.ok(!sources.has(src), 'twice: ' + src); sources.add(src); assert.match(w.src, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/);
    assert.ok(cats.has(w.cat), w.cat); assert.ok(w.by.trim(), src); assert.match(w.lic, /^(CC0 1\.0|Public domain|CC BY(-SA)? (2\.0|2\.5|3\.0|4\.0))$/); assert.ok(w.lic === 'Public domain' ? w.licUrl === '' : /^https:\/\/creativecommons\.org\/(licenses\/by(-sa)?\/\d\.\d|publicdomain\/zero\/1\.0)\/$/.test(w.licUrl), w.licUrl);
    for (const s of [w.by, w.lic, 'Wikimedia Commons', 'cropped and resized']) assert.ok(w.attr.includes(s));
    assert.equal(w.names.length, 3); w.names.forEach((n, i) => assert.match(n, script[i], `${w.title} [${['hi', 'ur', 'ar'][i]}]`)); assert.match(w.title, /^[\x20-\x7eÀ-žʿ’–]+$/);
    for (const [f, max] of [[w.full, 1050e3], [w.thumb, 225e3]]) { const n = fs.statSync(url(f)).size; assert.ok(n > 2000 && n < max, `${f}: ${n}`); }
    const b = fs.readFileSync(url(w.full)).subarray(0, 30); assert.equal(b.subarray(8, 12).toString(), 'WEBP'); assert.deepEqual([w.w, w.h], [1080, 1920]);
  }
  // no picture without its entry, and the list stays small enough to open at once
  const known = new Set([...rows, ...first.wallpapers.map(w => ({ full: w.full_url, thumb: w.thumb_url }))].flatMap(w => [w.full, w.thumb]));
  for (const c of cats) for (const f of fs.readdirSync(url('/wallpapers/' + c))) assert.ok(known.has(`/wallpapers/${c}/${f}`), 'not in a list: ' + f);
  assert.ok(fs.statSync(url('/data/wallpapers-more.json')).size < 300e3);
});
