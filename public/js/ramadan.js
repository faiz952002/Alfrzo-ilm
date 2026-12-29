// Ramadan worked out on the device: which days it has (js/hijri.js, with the reader's own shift for moon sighting) and the
// end of sehri / time of iftar of each day (js/prayer.js: Fajr and Maghrib at the chosen place).
import { hijriMonth, toHijri } from './hijri.js';
import { prayerTimes } from './prayer.js';

const parts = g => ({ y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() });
// the Ramadan that runs now or comes next: { year, days: [{ date, day: {y,m,d}, n }], in: days until it begins (0 = it runs), today: number of the fast }
export function ramadanOf({ y, m, d }, adj = 0) {
  const base = Date.UTC(y, m - 1, d, 12);
  for (let i = 0; i < 380; i++) {
    const g = parts(new Date(base + i * 864e5)), hj = toHijri(g.y, g.m, g.d, adj);
    if (hj.m !== 9) { if (hj.m < 8) i += 14; continue; }   // far away: in bigger steps (a month has 29 or 30 days)
    const days = hijriMonth(g.y, g.m, g.d, adj).map(x => ({ date: x.date, day: parts(x.date), n: x.hijri.d }));
    return { year: hj.y, days, in: Math.max(0, Math.round((+days[0].date - base) / 864e5)), today: i === 0 ? hj.d : 0 };
  }
  return null;
}
export function fastTimes(day, place, opts) { const x = prayerTimes(day.y, day.m, day.d, place.lat, place.lng, opts); return { sehri: x.fajr, iftar: x.maghrib }; }
// what is counted down to now: the end of sehri, iftar, or the next day's sehri
export function nextFast(now, day, next, place, opts) {
  const a = fastTimes(day, place, opts); if (a.sehri && now < a.sehri) return { what: 'sehri', at: a.sehri };
  if (a.iftar && now < a.iftar) return { what: 'iftar', at: a.iftar, from: a.sehri };
  const b = next && fastTimes(next, place, opts); return b?.sehri ? { what: 'sehri', at: b.sehri } : null;
}
