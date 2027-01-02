// Prayer reminders (migration 024): every 30 seconds the server works out, for each member who switched reminders on,
// whether one of their chosen prayers (minus the minutes they asked for) fell due since the last round, and sends a
// phone alert to their devices (022). Prayer times: the same code the browser uses (public/js/prayer.js).
// The list of members (prayer_reminder_targets, service role only) is read again every 5 minutes. If 024 is not applied
// yet, the worker notices it and backs off quietly (checks again every 10 minutes). Nothing is stored by the server;
// a reminder already sent is remembered in memory for 3 hours so it is never sent twice.
import { prayerTimes, dayAt } from '../../public/js/prayer.js';
import { sendPush } from './webpush.js';

const NAMES = {
  hi: { fajr: 'फ़ज्र', dhuhr: 'ज़ुहर', asr: 'अस्र', maghrib: 'मग़रिब', isha: 'इशा' },
  en: { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' },
  ur: { fajr: 'فجر', dhuhr: 'ظہر', asr: 'عصر', maghrib: 'مغرب', isha: 'عشاء' },
  ar: { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' },
  bn: { fajr: 'ফজর', dhuhr: 'যোহর', asr: 'আসর', maghrib: 'মাগরিব', isha: 'এশা' },
  gu: { fajr: 'ફજ્ર', dhuhr: 'ઝુહર', asr: 'અસ્ર', maghrib: 'મગરિબ', isha: 'ઇશા' },
  mr: { fajr: 'फज्र', dhuhr: 'जुहर', asr: 'असर', maghrib: 'मगरिब', isha: 'इशा' },
  ta: { fajr: 'ஃபஜ்ர்', dhuhr: 'லுஹர்', asr: 'அஸர்', maghrib: 'மஃரிப்', isha: 'இஷா' },
  te: { fajr: 'ఫజ్ర్', dhuhr: 'జుహర్', asr: 'అసర్', maghrib: 'మగ్రిబ్', isha: 'ఇషా' },
  ml: { fajr: 'ഫജ്ർ', dhuhr: 'ളുഹ്ർ', asr: 'അസ്ർ', maghrib: 'മഗ്‌രിബ്', isha: 'ഇശാ' },
  kn: { fajr: 'ಫಜ್ರ್', dhuhr: 'ಝುಹರ್', asr: 'ಅಸರ್', maghrib: 'ಮಗ್ರಿಬ್', isha: 'ಇಶಾ' },
  or: { fajr: 'ଫଜର', dhuhr: 'ଜୁହର', asr: 'ଅସର', maghrib: 'ମଗରିବ', isha: 'ଇଶା' },
};
// [now, in some minutes] in each language
const SAY = {
  hi: [(n, t) => `${n} का वक़्त हो गया (${t})`, (n, t, m) => `${n} का वक़्त ${m} मिनट में (${t})`],
  en: [(n, t) => `It is time for ${n} (${t})`, (n, t, m) => `${n} in ${m} minutes (${t})`],
  ur: [(n, t) => `${n} کا وقت ہو گیا (${t})`, (n, t, m) => `${n} کا وقت ${m} منٹ میں (${t})`],
  ar: [(n, t) => `حان وقت صلاة ${n} (${t})`, (n, t, m) => `صلاة ${n} بعد ${m} دقيقة (${t})`],
  bn: [(n, t) => `${n} নামাজের সময় হয়েছে (${t})`, (n, t, m) => `${m} মিনিট পরে ${n} নামাজের সময় (${t})`],
  gu: [(n, t) => `${n}નો સમય થઈ ગયો (${t})`, (n, t, m) => `${m} મિનિટમાં ${n}નો સમય (${t})`],
  mr: [(n, t) => `${n}ची वेळ झाली (${t})`, (n, t, m) => `${m} मिनिटांत ${n}ची वेळ (${t})`],
  ta: [(n, t) => `${n} தொழுகை நேரம் வந்துவிட்டது (${t})`, (n, t, m) => `${m} நிமிடத்தில் ${n} தொழுகை நேரம் (${t})`],
  te: [(n, t) => `${n} సమయం అయింది (${t})`, (n, t, m) => `${m} నిమిషాల్లో ${n} సమయం (${t})`],
  ml: [(n, t) => `${n} നമസ്കാര സമയമായി (${t})`, (n, t, m) => `${m} മിനിറ്റിനുള്ളിൽ ${n} നമസ്കാര സമയം (${t})`],
  kn: [(n, t) => `${n} ಸಮಯವಾಗಿದೆ (${t})`, (n, t, m) => `${m} ನಿಮಿಷಗಳಲ್ಲಿ ${n} ಸಮಯ (${t})`],
  or: [(n, t) => `${n} ନମାଜର ସମୟ ହୋଇଗଲା (${t})`, (n, t, m) => `${m} ମିନିଟ୍ ପରେ ${n} ନମାଜର ସମୟ (${t})`],
};
const CLOCK = { ur: 'ur-PK-u-nu-latn', ar: 'ar-EG-u-nu-latn' };   // (the others: 11:37 am)
export function reminderText(prayer, at, tz, minutes, language) {
  const l = SAY[language] ? language : 'hi', name = NAMES[l][prayer];
  const time = new Intl.DateTimeFormat(CLOCK[l] || 'en-IN', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(at);
  return minutes ? SAY[l][1](name, time, minutes) : SAY[l][0](name, time);
}

// The reminders of one member that fall in (from, to]: [{ prayer, at, due }]
export function dueReminders(t, from, to) {
  const out = [], seen = new Set(), lead = (Number(t.minutes_before) || 0) * 60e3;
  const lat = Number(t.lat), lng = Number(t.lng);
  for (const ms of [to, to + 3600e3]) {             // the next day too: a reminder before Fajr can fall the evening before
    const { y, m, d } = dayAt(new Date(ms), t.tz);
    const times = prayerTimes(y, m, d, lat, lng, { method: t.method, asr: t.asr });
    for (const p of t.prayers || []) {
      const at = times[p]; if (!at) continue;
      const due = +at - lead, key = p + +at;
      if (due > from && due <= to && !seen.has(key)) { seen.add(key); out.push({ prayer: p, at, due }); }
    }
  }
  return out;
}

export function prayerWorker(cfg, { sb, vapid, log = console, send = sendPush, now = () => Date.now(), tickMs = 30_000, refreshMs = 300_000 }) {
  let timer = null, running = false, missingUntil = 0, targets = [], loadedAt = 0, last = 0, hasList = false;
  const sent = new Map();   // key -> time it was due (forgotten after 3 hours)
  const stats = { rounds: 0, sent: 0, failed: 0, dropped: 0, dbFailures: 0, members: 0 };

  async function load(t) {
    const r = await sb.rpc('prayer_reminder_targets', { p_limit: 5000 });
    if (!r.ok) {
      if (r.status === 404 || r.data?.code === 'PGRST202') { missingUntil = t + 600_000; if (stats.dbFailures++ === 0) log.warn?.('prayer reminders: migration 024 is not applied; reminders are off'); }
      else { stats.dbFailures++; log.warn?.('prayer reminders: list failed ' + r.status); }
      return false;
    }
    targets = Array.isArray(r.data) ? r.data : []; loadedAt = t; hasList = true; stats.members = targets.length;
    return true;
  }

  async function round() {
    const t = now();
    if (running || t < missingUntil) return stats;
    running = true; stats.rounds++;
    try {
      // the list could not be refreshed: go on with the one already loaded; with none, skip this round (and its window)
      if (t - loadedAt >= refreshMs && !(await load(t)) && !hasList) { last = t; return stats; }
      // only what fell due since the last round, and never more than two rounds back: after an outage or a pause,
      // reminders that are already late ("Fajr in 10 minutes" at Dhuhr) are not sent
      const from = Math.max(last || 0, t - 2 * tickMs); last = t;
      for (const [k, due] of sent) if (due < t - 3 * 3600e3) sent.delete(k);
      const gone = [];
      for (const m of targets) {
        let list; try { list = dueReminders(m, from, t); } catch { continue; }
        for (const r of list) {
          const key = `${m.user_id}|${r.prayer}|${+r.at}`;
          if (sent.has(key)) continue;
          sent.set(key, r.due);
          const payload = { title: 'Alfrzo Ilm', body: reminderText(r.prayer, r.at, m.tz, m.minutes_before, m.language), url: '/prayer', tag: 'prayer-' + r.prayer };
          for (const dev of Array.isArray(m.devices) ? m.devices : []) {
            try {
              const { status } = await send(dev, payload, { vapid, subject: cfg.push.subject, urgency: 'high', ttl: 1800 });
              if (status >= 200 && status < 300) stats.sent++;
              else { stats.failed++; if (status === 404 || status === 410) gone.push(dev.id); }
            } catch { stats.failed++; }
          }
        }
      }
      if (gone.length) { const d = await sb.rpc('push_drop', { p_ids: gone }); if (d.ok) stats.dropped += Number(d.data) || 0; loadedAt = 0; }
    } catch (e) { stats.dbFailures++; log.warn?.('prayer reminders: round failed ' + (e?.message || e)); }
    finally { running = false; }
    return stats;
  }

  return {
    round, stats,
    start() { if (!timer) { timer = setInterval(round, tickMs); timer.unref?.(); } },
    stop() { clearInterval(timer); timer = null; },
  };
}
