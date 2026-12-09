// Prayer times, calculated on the device (no server, no outside API). Pure functions, no DOM.
// Astronomy: the well-known solar-position formulas (US Naval Observatory approximation, as used by praytimes.org),
// angles per calculation method below. Cross-checked against the `adhan` library in tests/prayer.test.mjs.
// Times are absolute moments (Date); the page shows them in the place's own time zone.

export const METHODS = {
  karachi: { fajr: 18, isha: 18, dhuhr: 1 },        // University of Islamic Sciences, Karachi (common in India/Pakistan)
  mwl: { fajr: 18, isha: 17, dhuhr: 1 },            // Muslim World League
  isna: { fajr: 15, isha: 15, dhuhr: 1 },           // Islamic Society of North America
  egypt: { fajr: 19.5, isha: 17.5, dhuhr: 1 },      // Egyptian General Authority of Survey
  makkah: { fajr: 18.5, ishaMin: 90 },              // Umm al-Qura, Makkah: Isha 90 minutes after Maghrib
};
export const PRAYERS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };
const dsin = d => Math.sin(rad(d)), dcos = d => Math.cos(rad(d)), dtan = d => Math.tan(rad(d));
const darccos = x => deg(Math.acos(x)), darcsin = x => deg(Math.asin(x)), darctan2 = (y, x) => deg(Math.atan2(y, x));
const darccot = x => deg(Math.atan(1 / x));

function julian(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}
function sun(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = darctan2(dcos(e) * dsin(L), dcos(L)) / 15;
  return { decl: darcsin(dsin(e) * dsin(L)), eqt: q / 15 - fix(RA, 24) };
}

// y, m, d: the calendar day at the place. lat/lng in degrees. opts: { method, asr: 'shafi'|'hanafi' }.
// Returns { fajr, sunrise, dhuhr, asr, maghrib, isha } as Date objects, rounded to the nearest minute,
// or null for a time that does not exist that day (far north/south).
export function prayerTimes(y, m, d, lat, lng, opts = {}) {
  const meth = METHODS[opts.method] || METHODS.karachi;
  const asrF = opts.asr === 'hanafi' ? 2 : 1;
  const jd = julian(y, m, d) - lng / (15 * 24);
  const noon = t => fix(12 - sun(jd + t / 24).eqt, 24);
  const angleTime = (angle, t, before) => {
    const { decl } = sun(jd + t / 24);
    const x = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat));
    if (!(x >= -1 && x <= 1)) return NaN;
    const T = darccos(x) / 15;
    return noon(t) + (before ? -T : T);
  };
  const asrTime = t => {
    const { decl } = sun(jd + t / 24);
    return angleTime(-darccot(asrF + dtan(Math.abs(lat - decl))), t, false);
  };
  // two passes: the sun's position is taken at the (approximate) time of each prayer
  let h = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    h = {
      fajr: angleTime(meth.fajr, h.fajr, true), sunrise: angleTime(0.833, h.sunrise, true), dhuhr: noon(h.dhuhr),
      asr: asrTime(h.asr), sunset: angleTime(0.833, h.sunset, false), isha: meth.ishaMin ? NaN : angleTime(meth.isha, h.isha, false),
    };
    for (const k in h) if (!Number.isFinite(h[k])) h[k] = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 }[k];
  }
  const base = Date.UTC(y, m - 1, d);
  const at = hrs => Number.isFinite(hrs) ? new Date(Math.round((base + (hrs - lng / 15) * 3600e3) / 60e3) * 60e3) : null;
  const fajrH = angleTime(meth.fajr, h.fajr, true), ishaH = meth.ishaMin ? h.sunset + meth.ishaMin / 60 : angleTime(meth.isha, h.isha, false);
  return {
    fajr: at(fajrH), sunrise: at(angleTime(0.833, h.sunrise, true)), dhuhr: at(h.dhuhr + (meth.dhuhr || 0) / 60),
    asr: at(asrTime(h.asr)), maghrib: at(angleTime(0.833, h.sunset, false)), isha: at(ishaH),
  };
}

// The calendar day (y, m, d) at a time zone, for a moment.
export function dayAt(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(date).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  return { y: p.year, m: p.month, d: p.day };
}

// The next prayer (not sunrise) after `now`, looking into tomorrow when Isha has passed.
export function nextPrayer(now, place, opts) {
  for (let add = 0; add < 2; add++) {
    const { y, m, d } = dayAt(new Date(now.getTime() + add * 864e5), place.tz);
    const times = prayerTimes(y, m, d, place.lat, place.lng, opts);
    for (const k of PRAYERS) if (k !== 'sunrise' && times[k] && times[k] > now) return { name: k, at: times[k] };
  }
  return null;
}

// Cities to pick from when the device location is not shared. tz: IANA time zone of the city.
export const CITIES = [
  ['Dhanbad', 23.7957, 86.4304, 'Asia/Kolkata'], ['Ranchi', 23.3441, 85.3096, 'Asia/Kolkata'], ['Jamshedpur', 22.8046, 86.2029, 'Asia/Kolkata'],
  ['Patna', 25.5941, 85.1376, 'Asia/Kolkata'], ['Kolkata', 22.5726, 88.3639, 'Asia/Kolkata'], ['Delhi', 28.6139, 77.2090, 'Asia/Kolkata'],
  ['Lucknow', 26.8467, 80.9462, 'Asia/Kolkata'], ['Mumbai', 19.0760, 72.8777, 'Asia/Kolkata'], ['Hyderabad', 17.3850, 78.4867, 'Asia/Kolkata'],
  ['Bengaluru', 12.9716, 77.5946, 'Asia/Kolkata'], ['Chennai', 13.0827, 80.2707, 'Asia/Kolkata'], ['Ahmedabad', 23.0225, 72.5714, 'Asia/Kolkata'],
  ['Bhopal', 23.2599, 77.4126, 'Asia/Kolkata'], ['Srinagar', 34.0837, 74.7973, 'Asia/Kolkata'], ['Guwahati', 26.1445, 91.7362, 'Asia/Kolkata'],
  ['Makkah', 21.4225, 39.8262, 'Asia/Riyadh'], ['Madinah', 24.4672, 39.6111, 'Asia/Riyadh'], ['Dubai', 25.2048, 55.2708, 'Asia/Dubai'],
  ['Dhaka', 23.8103, 90.4125, 'Asia/Dhaka'], ['Karachi', 24.8607, 67.0011, 'Asia/Karachi'], ['London', 51.5074, -0.1278, 'Europe/London'],
].map(([name, lat, lng, tz]) => ({ name, lat, lng, tz }));

// ---- Qibla: the direction of the Kaaba (great-circle bearing, degrees clockwise from true north) and the distance.
export const KAABA = { lat: 21.422487, lng: 39.826206 };
export function qibla(lat, lng) {
  const p1 = rad(lat), p2 = rad(KAABA.lat), dl = rad(KAABA.lng - lng);
  return fix(deg(Math.atan2(Math.sin(dl), Math.cos(p1) * Math.tan(p2) - Math.sin(p1) * Math.cos(dl))), 360);
}
export function kaabaKm(lat, lng) {
  const p1 = rad(lat), p2 = rad(KAABA.lat), dp = p2 - p1, dl = rad(KAABA.lng - lng);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
