// Hijri (Islamic) dates from the browser's own Umm al-Qura calendar (Intl, built into every modern browser).
// The real start of a month depends on moon sighting, which differs by country (India is often one day behind
// Saudi Arabia), so the user can shift the date by -2..+2 days in the settings.

const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' });

// Gregorian (y, m, d) -> { y, m, d } Hijri, with `adj` days added first.
export function toHijri(y, m, d, adj = 0) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(Date.UTC(y, m - 1, d + adj, 12)))
    .filter(x => x.type !== 'literal').map(x => [x.type, parseInt(x.value, 10)]));
  return { y: p.year || p.relatedYear, m: p.month, d: p.day };
}
export const hijriSupported = () => { try { const x = toHijri(2026, 12, 9); return x.y === 1448 && x.m === 6; } catch { return false; } };

// Days of the year that are marked in the calendar: [month, day, key]. Dates follow the calendar above;
// the page says that local moon sighting can move them by a day.
export const EVENTS = [
  [1, 1, 'newyear'], [1, 10, 'ashura'], [7, 27, 'israa'], [8, 15, 'shaban'], [9, 1, 'ramadan'], [9, 27, 'qadr'],
  [10, 1, 'fitr'], [12, 9, 'arafah'], [12, 10, 'adha'],
];

// The next `n` marked days from Gregorian (y, m, d), as { key, hijri, date (UTC noon), days }.
export function upcoming(y, m, d, adj = 0, n = 5) {
  const out = [], seen = new Set(), start = Date.UTC(y, m - 1, d, 12);
  for (let i = 0; i < 400 && out.length < n; i++) {
    const g = new Date(start + i * 864e5);
    const hj = toHijri(g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate(), adj);
    for (const [em, ed, key] of EVENTS) if (hj.m === em && hj.d === ed && !seen.has(key)) { seen.add(key); out.push({ key, hijri: hj, date: g, days: i }); }
  }
  return out;
}

// All days of the Hijri month containing Gregorian (y, m, d): [{ date, hijri }], first day first.
export function hijriMonth(y, m, d, adj = 0) {
  const at = Date.UTC(y, m - 1, d, 12), here = toHijri(y, m, d, adj);
  const day = ms => { const g = new Date(ms); return { date: g, hijri: toHijri(g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate(), adj) }; };
  const first = at - (here.d - 1) * 864e5, days = [];
  for (let i = 0; i < 31; i++) { const x = day(first + i * 864e5); if (x.hijri.m !== here.m) break; days.push(x); }
  return days;
}
