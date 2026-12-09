// /daily (hub), /prayer (prayer times), /calendar (Hijri calendar). Everything is calculated on the device:
// prayer times from js/prayer.js, Hijri dates from the browser's Umm al-Qura calendar (js/hijri.js).
// Settings (place, method, Asr, date shift) stay in this browser (js/dailydata.js).
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { METHODS, PRAYERS, CITIES, prayerTimes, nextPrayer } from '../prayer.js';
import { toHijri, upcoming, hijriMonth, hijriSupported } from '../hijri.js';
import { settings, saveSettings, today, dayTotal, dayKey, tasbeeh, streak, deviceTz, fmtTime, fmtDate } from '../dailydata.js';

const pName = k => t(k === 'asr' ? 'pt.asrN' : 'pt.' + k);
export const hijriText = ({ y, m, d }) => `${d} ${t('hm.' + m)} ${y}`;
const left = ms => { const mins = Math.max(0, Math.round(ms / 60e3)); return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`; };
const opts = () => { const s = settings(); return { method: s.method, asr: s.asr }; };
const card = (ic, title, ...body) => h('section.card.dy-card', h('h2.dy-h', icon(ic), title), ...body);

// The place chooser: a city list plus "use my location". Calls done() after a change.
export function placePicker(done) {
  const s = settings();
  const sel = h('select', { 'aria-label': t('pt.pick'), onchange: () => {
    const c = CITIES.find(x => x.name === sel.value); if (c) { saveSettings({ place: c }); done(); }
  } }, h('option', { value: '' }, t('pt.pick')), ...CITIES.map(c => h('option', { value: c.name, selected: s.place?.name === c.name }, c.name)));
  if (s.place && !CITIES.some(c => c.name === s.place.name)) sel.prepend(h('option', { value: '', selected: true }, t('pt.mine')));
  const gps = h('button.btn.ghost.sm', { type: 'button', onclick: () => {
    if (!navigator.geolocation) return toast(t('pt.gpsNo'));
    gps.disabled = true; gps.textContent = t('pt.gpsBusy');
    navigator.geolocation.getCurrentPosition(p => {
      // two decimals (~1 km) is plenty for prayer times and keeps less detail on the device
      saveSettings({ place: { name: t('pt.mine'), lat: +p.coords.latitude.toFixed(2), lng: +p.coords.longitude.toFixed(2), tz: deviceTz(), gps: true } });
      done();
    }, () => { gps.disabled = false; gps.replaceChildren(icon('pin'), t('pt.gps')); toast(t('pt.gpsNo')); }, { timeout: 15000, maximumAge: 6 * 3600e3 });
  } }, icon('pin'), t('pt.gps'));
  return h('div.dy-place', sel, gps);
}

// Today's list of times with the next one marked. `day` is { y, m, d } at the place.
function timesList(day, place) {
  const tm = prayerTimes(day.y, day.m, day.d, place.lat, place.lng, opts());
  const nx = nextPrayer(new Date(), place, opts());
  return h('ul.dy-times', ...PRAYERS.map(k => h('li', { class: nx && tm[k] && +tm[k] === +nx.at ? 'next' : (k === 'sunrise' ? 'sun' : ''), 'data-p': k },
    h('span', pName(k)), h('b', fmtTime(tm[k], place.tz)))));
}

function nextCard(place) {
  const nx = nextPrayer(new Date(), place, opts());
  if (!nx) return null;
  return h('div.dy-next', h('small', t('pt.next')), h('b', pName(nx.name), ' · ', fmtTime(nx.at, place.tz)),
    h('span.muted.small', t('pt.in', { t: left(nx.at - Date.now()) }), ' · ', place.name));
}

function hub(view, ctx) {
  ctx.setTitle(t('dy.title'), t('dy.intro'));
  const s = settings(), d0 = today();
  const prayer = card('clock', t('pt.title'));
  const fillPrayer = () => {
    const pl = settings().place;
    prayer.replaceChildren(prayer.firstChild);
    if (!pl) prayer.append(h('p.muted', t('pt.noPlace')), placePicker(fillPrayer));
    else prayer.append(nextCard(pl), timesList(today(pl.tz), pl));
    prayer.append(h('a.btn.ghost.sm.dy-more', { href: '/prayer' }, t('dy.open'), ' ', icon('arrowRs')));
  };
  fillPrayer();

  const parts = [prayer];
  if (hijriSupported()) {
    const hj = toHijri(d0.y, d0.m, d0.d, s.hijriAdj);
    parts.push(card('calendar', t('dy.hijri'), h('p.dy-big', hijriText(hj)), h('p.muted.small', fmtDate(new Date(Date.UTC(d0.y, d0.m - 1, d0.d, 12)))),
      eventsList(upcoming(d0.y, d0.m, d0.d, s.hijriAdj, 3)), h('a.btn.ghost.sm.dy-more', { href: '/calendar' }, t('dy.open'), ' ', icon('arrowRs'))));
  }
  const tb = tasbeeh(), done = dayTotal(dayKey(d0)), pct = Math.min(100, Math.round(done / tb.goal * 100));
  parts.push(card('lotus', t('tb.title'), h('p', h('b', String(done)), ' / ', String(tb.goal), ' · ', t('tb.today')),
    h('div.dy-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(tb.goal), 'aria-valuenow': String(done) }, h('i', { style: `width:${pct}%` })),
    streak() > 0 ? h('p.small.muted', t('tb.streak', { n: streak() })) : null,
    h('a.btn.sm.dy-more', { href: '/tasbeeh' }, t('dy.open'), ' ', icon('arrowRs'))));

  parts.push(card('compass', t('dy.more'), h('nav.dy-links', h('a.btn.ghost.sm', { href: '/qibla' }, icon('compass'), t('qb.title')),
    h('a.btn.ghost.sm', { href: '/zakat' }, icon('scales'), t('zk.title')))));
  view.append(pageTitle(t('dy.title')), h('p.muted', t('dy.intro')), h('div.dy-grid', ...parts), h('p.small.muted.center', t('dy.device')));
  const tick = setInterval(() => { if (settings().place) fillPrayer(); }, 60e3);
  ctx.cleanup(() => clearInterval(tick));
}

function eventsList(list) {
  return h('ul.dy-events', ...list.map(e => h('li', h('span', t('ev.' + e.key)), h('small.muted', `${e.hijri.d} ${t('hm.' + e.hijri.m)} · `,
    fmtDate(e.date, 'UTC', { day: 'numeric', month: 'short' }), ' · ', e.days === 0 ? t('dy.todayEv') : t('dy.inDays', { n: e.days })))));
}

function prayerPage(view, ctx) {
  ctx.setTitle(t('pt.title'), t('pt.note'));
  let shift = 0;
  const body = h('div');
  const draw = () => {
    const s = settings(), pl = s.place;
    body.replaceChildren();
    const setup = h('section.card', h('h2.dy-h', icon('pin'), t('pt.place')), placePicker(draw),
      h('label.dy-lbl', t('pt.method'), h('select', { onchange: e => { saveSettings({ method: e.target.value }); draw(); } },
        ...Object.keys(METHODS).map(k => h('option', { value: k, selected: s.method === k }, t('pt.m.' + k))))),
      h('label.dy-lbl', t('pt.asr'), h('select', { onchange: e => { saveSettings({ asr: e.target.value }); draw(); } },
        ...['hanafi', 'shafi'].map(k => h('option', { value: k, selected: s.asr === k }, t('pt.' + k))))),
      h('p.small.muted', t('pt.privacy')));
    if (!pl) { body.append(h('div.notice', icon('info'), h('div', t('pt.noPlace'))), setup); return; }
    const d0 = today(pl.tz), g = new Date(Date.UTC(d0.y, d0.m - 1, d0.d + shift, 12));
    const day = { y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() };
    const nav = h('div.dy-daynav', h('button.iconbtn', { type: 'button', 'aria-label': t('pt.prev'), onclick: () => { shift--; draw(); } }, icon('chev')),
      h('div', h('b', shift === 0 ? t('pt.today') : fmtDate(g, 'UTC', { weekday: 'long' })), h('small.muted', fmtDate(g, 'UTC', { day: 'numeric', month: 'long', year: 'numeric' }),
        hijriSupported() ? ' · ' + hijriText(toHijri(day.y, day.m, day.d, s.hijriAdj)) : '')),
      h('button.iconbtn.fwd', { type: 'button', 'aria-label': t('pt.nextDay'), onclick: () => { shift++; draw(); } }, icon('chev')));
    body.append(h('section.card', shift === 0 ? nextCard(pl) : null, nav, timesList(day, pl)), setup);
  };
  draw();
  view.append(pageTitle(t('pt.title')), body, h('div.notice', icon('info'), h('div', t('pt.note'))));
  const tick = setInterval(draw, 60e3);
  ctx.cleanup(() => clearInterval(tick));
}

function calendarPage(view, ctx) {
  ctx.setTitle(t('hc.title'), t('hc.note'));
  view.append(pageTitle(t('hc.title')));
  if (!hijriSupported()) { view.append(h('div.notice', icon('alert'), h('div', t('hc.note')))); return; }
  let offset = 0; // months away from today: we step by jumping past the month's first/last day
  const body = h('div');
  const draw = () => {
    const s = settings(), d0 = today();
    let g = new Date(Date.UTC(d0.y, d0.m - 1, d0.d, 12));
    for (let i = 0; i < Math.abs(offset); i++) {
      const m = hijriMonth(g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate(), s.hijriAdj);
      g = new Date(+(offset > 0 ? m.at(-1).date : m[0].date) + (offset > 0 ? 1 : -1) * 864e5);
    }
    const days = hijriMonth(g.getUTCFullYear(), g.getUTCMonth() + 1, g.getUTCDate(), s.hijriAdj), hm = days[0].hijri;
    const todayKey = dayKey(d0), ev = new Map(upcoming(days[0].date.getUTCFullYear(), days[0].date.getUTCMonth() + 1, days[0].date.getUTCDate(), s.hijriAdj, 9)
      .filter(e => e.days < days.length).map(e => [e.hijri.d, e.key]));
    const lead = days[0].date.getUTCDay();
    const grid = h('div.dy-cal', { role: 'grid', 'aria-label': `${t('hm.' + hm.m)} ${hm.y}` },
      ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => h('span.wd', { 'aria-hidden': 'true' }, fmtDate(new Date(Date.UTC(2026, 10, 1 + i)), 'UTC', { weekday: 'narrow' }) || x)),
      ...Array.from({ length: lead }, () => h('span.pad')),
      ...days.map(x => {
        const k = dayKey({ y: x.date.getUTCFullYear(), m: x.date.getUTCMonth() + 1, d: x.date.getUTCDate() }), e = ev.get(x.hijri.d);
        return h('span.day', { class: (k === todayKey ? 'now ' : '') + (e ? 'ev' : ''), 'aria-current': k === todayKey ? 'date' : null, title: e ? t('ev.' + e) : null, 'data-d': k },
          h('b', String(x.hijri.d)), h('small', String(x.date.getUTCDate())));
      }));
    const head = h('div.dy-daynav', h('button.iconbtn', { type: 'button', 'aria-label': t('hc.prev'), onclick: () => { offset--; draw(); } }, icon('chev')),
      h('div', h('b.dy-month', `${t('hm.' + hm.m)} ${hm.y}`), h('small.muted', fmtDate(days[0].date, 'UTC', { day: 'numeric', month: 'short' }), ' – ',
        fmtDate(days.at(-1).date, 'UTC', { day: 'numeric', month: 'short', year: 'numeric' }), ' · ', t('hc.days', { n: days.length }))),
      h('button.iconbtn.fwd', { type: 'button', 'aria-label': t('hc.next'), onclick: () => { offset++; draw(); } }, icon('chev')));
    const adj = h('label.dy-lbl', t('hc.adj'), h('select', { onchange: e => { saveSettings({ hijriAdj: +e.target.value }); draw(); } },
      ...[-2, -1, 0, 1, 2].map(n => h('option', { value: n, selected: s.hijriAdj === n }, (n > 0 ? '+' : '') + n))), h('small.muted', t('hc.adjD')));
    body.replaceChildren(h('section.card', head, grid), card('star', t('dy.events'), eventsList(upcoming(d0.y, d0.m, d0.d, s.hijriAdj, 9))), h('section.card', adj));
  };
  draw();
  view.append(body, h('div.notice', icon('info'), h('div', t('hc.note'))));
}

export default async function daily(view, ctx) {
  const p = ctx.path.replace(/\/$/, '');
  if (p === '/prayer') return prayerPage(view, ctx);
  if (p === '/calendar') return calendarPage(view, ctx);
  return hub(view, ctx);
}
