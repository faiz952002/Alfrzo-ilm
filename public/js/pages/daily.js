// /daily (hub), /prayer (prayer times), /calendar (Hijri calendar). Everything is calculated on the device:
// prayer times from js/prayer.js, Hijri dates from the browser's Umm al-Qura calendar (js/hijri.js).
// Settings (place, method, Asr, date shift) stay in this browser (js/dailydata.js).
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.worship.js';
import '../i18n.tools2.js';
import { h, icon, toast } from '../ui.js';
import { S } from '../store.js';
import { pushSupported, pushOn } from '../push.js';
import { pageTitle } from '../components.js';
import { METHODS, PRAYERS, CITIES, prayerTimes, nextPrayer } from '../prayer.js';
import { toHijri, upcoming, hijriMonth, hijriSupported } from '../hijri.js';
import { fastTimes, ramadanOf } from '../ramadan.js';
import { prayedOn } from '../worshipdata.js';
import { settings, saveSettings, today, dayTotal, dayKey, tasbeeh, streak, deviceTz, fmtTime, fmtDate } from '../dailydata.js';

const pName = k => t(k === 'asr' ? 'pt.asrN' : 'pt.' + k);
export const hijriText = ({ y, m, d }) => `${d} ${t('hm.' + m)} ${y}`;
const left = ms => { const mins = Math.max(0, Math.round(ms / 60e3)); return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`; };
const opts = () => { const s = settings(); return { method: s.method, asr: s.asr }; };
const card = (ic, title, ...body) => h('section.card.dy-card', h('h2.dy-h', icon(ic), title), ...body);

// "Location found": the place as numbers, and the nearest city of the list when it is close, so the reader can see that it is right
function found(p) {
  const near = CITIES.map(c => [Math.hypot((c.lat - p.lat) * 111, (c.lng - p.lng) * 111 * Math.cos(p.lat * Math.PI / 180)), c.name]).sort((a, b) => a[0] - b[0])[0];
  const at = `${Math.abs(p.lat).toFixed(2)}° ${p.lat < 0 ? 'S' : 'N'}, ${Math.abs(p.lng).toFixed(2)}° ${p.lng < 0 ? 'W' : 'E'}`;
  return h('p.small.dy-gpsok', icon('check'), h('span', t('pt.gpsAt'), ' ', h('bdi', { dir: 'ltr' }, at), near[0] < 40 ? ` · ${t('pt.near', { city: near[1] })}` : ''));
}

// The place chooser: a city list plus "use my location". Calls done() after a change.
export function placePicker(done) {
  const s = settings();
  const sel = h('select', { 'aria-label': t('pt.pick'), onchange: () => {
    const c = CITIES.find(x => x.name === sel.value); if (c) { saveSettings({ place: c }); done(); }
  } }, h('option', { value: '' }, t('pt.pick')), ...CITIES.map(c => h('option', { value: c.name, selected: s.place?.name === c.name }, c.name)));
  if (s.place && !CITIES.some(c => c.name === s.place.name)) sel.prepend(h('option', { value: '', selected: true }, t('pt.mine')));
  // first the quick answer (mobile network, Wi-Fi), and when none comes the GPS itself, which takes longer indoors
  // (a place found long ago is only taken when nothing newer can be had: the reader may have travelled)
  const ask = (precise, age) => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: precise, timeout: precise ? 25000 : 12000, maximumAge: age }));
  // why it did not work stays on the page (not a passing toast): 1 = not allowed, 2 = the phone gives none, 3 = took too long
  const note = h('div.dy-gpsnote', { role: 'status' }, s.place?.gps ? found(s.place) : null);
  const why = code => note.replaceChildren(h('div.notice', icon('info'), h('div', t({ 1: 'pt.gpsDenied', 2: 'pt.gpsOff', 3: 'pt.gpsSlow' }[code] || 'pt.gpsNo'))));
  const gps = h('button.btn.ghost.sm', { type: 'button', onclick: async () => {
    if (!navigator.geolocation) return why(0);
    gps.disabled = true; gps.textContent = t('pt.gpsBusy'); note.replaceChildren();
    try {
      let p = await ask(false, 60e3).catch(e => { if (e.code === 1) throw e; return ask(true, 6 * 3600e3); });
      if (p.coords.accuracy > 5000) p = await ask(true, 0).then(q => (q.coords.accuracy < p.coords.accuracy ? q : p), () => p);   // only roughly known: the GPS may do better
      if (settings().place !== s.place) return;                          // a city was chosen meanwhile: that one counts
      // two decimals (~1 km) is plenty for prayer times and keeps less detail on the device
      saveSettings({ place: { name: t('pt.mine'), lat: +p.coords.latitude.toFixed(2), lng: +p.coords.longitude.toFixed(2), tz: deviceTz(), gps: true } });
      if (gps.isConnected) { done(); toast(t('pt.gpsSet')); }
    } catch (e) { gps.disabled = false; gps.replaceChildren(icon('pin'), t('pt.gps')); why(e.code); }
  } }, icon('pin'), t('pt.gps'));
  return h('div.dy-place', sel, gps, note);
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

// Ramadan: from two months before it begins; in Ramadan it is the first card, with today's sehri and iftar
function ramadanCard(d0, s) {
  const r = hijriSupported() ? ramadanOf(d0, s.hijriAdj) : null; if (!r || r.in > 60) return null;
  const f = s.place ? fastTimes((r.in ? r.days[0] : r.days[r.today - 1]).day, s.place, opts()) : null;
  return { on: !r.in, el: card('moon', t('rz.title'), h('p.dy-big', r.in === 0 ? t('rz.fastn', { n: r.today }) : r.in === 1 ? t('rz.begins1', { y: r.year }) : t('rz.begins', { n: r.in, y: r.year })),
    f ? h('p', `${t('rz.sehri')}: `, h('b', fmtTime(f.sehri, s.place.tz)), ` · ${t('rz.iftar')}: `, h('b', fmtTime(f.iftar, s.place.tz))) : null, h('a.btn.sm.dy-more', { href: '/ramadan' }, t('dy.open'), ' ', icon('arrowRs'))) };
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
    h('div.dy-bar', { role: 'progressbar', 'aria-label': `${t('tb.title')} · ${t('tb.today')}`, 'aria-valuemin': '0', 'aria-valuemax': String(tb.goal), 'aria-valuenow': String(done) }, h('i', { style: `width:${pct}%` })),
    streak() > 0 ? h('p.small.muted', t('tb.streak', { n: streak() })) : null,
    h('a.btn.sm.dy-more', { href: '/tasbeeh' }, t('dy.open'), ' ', icon('arrowRs'))));

  const n5 = prayedOn(dayKey(d0));
  parts.push(card('check', t('nz.title'), h('p', h('b', t('nz.of', { n: n5 }))), h('div.dy-bar', { 'aria-hidden': 'true' }, h('i', { style: `width:${n5 * 20}%` })), h('a.btn.sm.dy-more', { href: '/namaz' }, t('dy.open'), ' ', icon('arrowRs'))));
  const rz = ramadanCard(d0, s); if (rz) parts[rz.on ? 'unshift' : 'push'](rz.el);
  parts.push(card('compass', t('dy.more'), h('nav.dy-links', h('a.btn.ghost.sm', { href: '/namaz' }, icon('check'), t('nz.title')), h('a.btn.ghost.sm', { href: '/hifz' }, icon('quran'), t('hf.title')), h('a.btn.ghost.sm', { href: '/quiz' }, icon('bulb'), t('qz.title')), h('a.btn.ghost.sm', { href: '/mosques' }, icon('pin'), t('mo.title')), h('a.btn.ghost.sm', { href: '/qibla' }, icon('compass'), t('qb.title')),
    h('a.btn.ghost.sm', { href: '/zakat' }, icon('scales'), t('zk.title')), h('a.btn.ghost.sm', { href: '/wallpapers' }, icon('image'), t('wp.title')), h('a.btn.ghost.sm', { href: '/quran' }, icon('book'), t('qr.menu')), h('a.btn.ghost.sm', { href: '/hadith' }, icon('book'), t('hd.title')), h('a.btn.ghost.sm', { href: '/dua' }, icon('lotus'), t('du.title')), h('a.btn.ghost.sm', { href: '/asma-ul-husna' }, icon('star'), t('an.title')))));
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
    const setup = h('section.card', h('h2.dy-h', icon('pin'), t('pt.place')), placePicker(() => { changed = true; draw(); }),
      h('label.dy-lbl', t('pt.method'), h('select', { onchange: e => { saveSettings({ method: e.target.value }); changed = true; draw(); } },
        ...Object.keys(METHODS).map(k => h('option', { value: k, selected: s.method === k }, t('pt.m.' + k))))),
      h('label.dy-lbl', t('pt.asr'), h('select', { onchange: e => { saveSettings({ asr: e.target.value }); changed = true; draw(); } },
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
    rem.sync(changed); changed = false;
  };
  // only a change made here (place, method, Asr) moves the saved reminder - not opening the page or the minute tick
  let changed = false;
  const rem = reminderCard(ctx);
  draw();
  view.append(pageTitle(t('pt.title')), body, rem.el, h('div.notice', icon('info'), h('div', t('pt.note'))));
  const tick = setInterval(draw, 60e3);
  ctx.cleanup(() => clearInterval(tick));
}

// Phone reminders before / at prayer time (migration 024; the server sends them through the alerts of 022).
// Saving keeps the place (2 decimals, about 1 km), time zone, method and Asr rule on the account; turning off deletes it.
const RP = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
function reminderCard(ctx) {
  const el = h('section.card.pr-card', { hidden: true });
  let row = null, ready = false, lastKey = '';
  const placeKey = () => { const s = settings(), p = s.place; return p ? [p.lat.toFixed(2), p.lng.toFixed(2), p.tz, s.method, s.asr].join('|') : ''; };
  const save = async (prayers, minutes) => {
    const s = settings(), p = s.place;
    const r = await S.sb.rpc('prayer_reminder_set', { p_lat: +p.lat.toFixed(2), p_lng: +p.lng.toFixed(2), p_tz: p.tz, p_method: s.method, p_asr: s.asr, p_prayers: prayers, p_minutes: minutes });
    if (r.error) throw r.error;
    row = { prayers, minutes_before: minutes }; lastKey = placeKey();
  };
  const render = () => {
    const pl = settings().place;
    el.hidden = !ready || !pl;
    if (el.hidden) return;
    const head = h('h2.dy-h', icon('bell'), t('pr.title'));
    if (!S.user) { el.replaceChildren(head, h('p.muted', t('pr.login')), h('a.btn.sm', { href: '/login?next=/prayer' }, icon('user'), t('login'))); return; }
    if (!pushSupported()) { el.replaceChildren(head, h('p.muted', t('pr.noPush'))); return; }
    const chosen = new Set(row?.prayers || RP);
    const boxes = RP.map(k => h('label.pr-p', h('input', { type: 'checkbox', value: k, checked: chosen.has(k) }), pName(k)));
    const mins = h('select', { 'aria-label': t('pr.when') }, ...[0, 5, 10, 15, 30].map(n => h('option', { value: n, selected: (row?.minutes_before ?? 10) === n }, n ? t('pr.before', { n }) : t('pr.atTime'))));
    const go = h('button.btn.sm', { type: 'button', onclick: async () => {
      const prayers = boxes.map(b => b.firstChild).filter(i => i.checked).map(i => i.value);
      if (!prayers.length) return toast(t('pr.pickOne'));
      go.disabled = true;
      try {
        const st = await pushOn();
        if (st !== 'on') { toast(t(st === 'denied' ? 'pr.blocked' : 'pr.noPush')); return; }
        await save(prayers, +mins.value); toast(t('pr.saved')); render();
      } catch { toast(t('pr.fail')); } finally { go.disabled = false; }
    } }, icon('bell'), row ? t('pr.update') : t('pr.on'));
    const off = row ? h('button.btn.ghost.sm', { type: 'button', onclick: async () => {
      const r = await S.sb.from('prayer_reminders').delete().eq('user_id', S.user.id);
      if (r.error) return toast(t('pr.fail'));
      row = null; toast(t('pr.offDone')); render();
    } }, t('pr.off')) : null;
    // saved for another place (set on another device): say so; Update uses this one
    const other = row && placeKey() !== lastKey;
    el.replaceChildren(head, row ? (other ? h('p.pr-state.pr-other', icon('info'), t('pr.other')) : h('p.pr-state', icon('check'), t('pr.isOn', { place: pl.name }))) : h('p.muted', t('pr.intro')),
      h('div.pr-ps', ...boxes), h('label.dy-lbl', t('pr.when'), mins), h('div.row', { style: 'flex-wrap:wrap' }, go, off), h('p.small.muted', t('pr.privacy')));
  };
  (async () => {
    if (S.user) {
      let r;
      try { r = await S.sb.from('prayer_reminders').select('prayers,minutes_before,lat,lng,tz,method,asr').maybeSingle(); }
      catch { return; }               // no internet: the prayer times still work; no reminder card
      if (!ctx.alive()) return;
      if (r.error) return;            // 024 not applied yet: no reminder card at all
      row = r.data || null;
      if (row) lastKey = [Number(row.lat).toFixed(2), Number(row.lng).toFixed(2), row.tz, row.method, row.asr].join('|');
    }
    ready = true; render();
  })();
  // the place, method or Asr rule was changed on this page: keep the saved reminder in step (once per change)
  function sync(userChanged) {
    if (!ready) return;
    if (userChanged && row && settings().place && placeKey() !== lastKey) save(row.prayers, row.minutes_before).then(() => { toast(t('pr.saved')); render(); }).catch(() => toast(t('pr.fail')));
    render();
  }
  return { el, sync };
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
    const grid = h('div.dy-cal', { role: 'group', 'aria-label': `${t('hm.' + hm.m)} ${hm.y}` },
      ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => h('span.wd', { 'aria-hidden': 'true' }, fmtDate(new Date(Date.UTC(2026, 10, 1 + i)), 'UTC', { weekday: getLang() === 'ur' ? 'short' : 'narrow' }) || x)),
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
