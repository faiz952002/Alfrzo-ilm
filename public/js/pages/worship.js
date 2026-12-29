// /namaz (the person's own record of the five prayers, and what is to be made up) and /ramadan (sehri, iftar, fasts).
// Everything is worked out and kept on the device (js/worshipdata.js, js/ramadan.js); with an account the record is the
// same on every device of that person (migration 030).
import { t, getLang } from '../i18n.js';
import '../i18n.daily.js';
import '../i18n.worship.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { prayerTimes } from '../prayer.js';
import { toHijri, hijriSupported } from '../hijri.js';
import { settings, saveSettings, today, dayKey, fmtTime, fmtDate } from '../dailydata.js';
import { OWED, SLOTS, addOwedDays, marksOf, prayedOn, prayerStreak, record, setMark, setOwed, shiftKey, syncWorship, worshipSyncs } from '../worshipdata.js';
import { fastTimes, nextFast, ramadanOf } from '../ramadan.js';
import { clock } from '../callwin.js';
import { hijriText, placePicker } from './daily.js';

const opts = () => { const s = settings(); return { method: s.method, asr: s.asr }; };
const pName = k => (k === 'fast' ? t('nz.fast') : k === 'witr' ? t('nz.witr') : t(k === 'asr' ? 'pt.asrN' : 'pt.' + k));
const dateOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const quote = (text, src, href) => h('p.nz-quote', text, ' ', h('a', { href }, t(src)));
const section = (cls, ic, title, ...body) => h('section.card' + cls, h('h2.dy-h', icon(ic), title), ...body);

// the buttons "prayed / missed / excused" of one prayer or fast
function choices(k, slot, done) {
  const now = marksOf(k)[slot], fast = slot === 5;
  return h('div.nz-ch', { role: 'group', 'aria-label': pName(SLOTS[slot]) }, ...(fast ? ['f', 'm', 'x'] : ['p', 'm', 'x']).map(x =>
    h('button', { type: 'button', class: 'is-' + x, 'data-mark': x, 'aria-pressed': String(now === x), onclick: () => { setMark(k, slot, x); done(); } }, t(fast ? (x === 'x' ? 'nz.fast.x' : 'rz.' + x) : 'nz.' + x))));
}
// the numbers to make up; only = the fast (on /ramadan) or all
function owedList(only, done) {
  const c = record().owed.c, rows = only ? [6] : [0, 1, 2, 3, 4, 5, 6];
  return h('ul.nz-owed', ...rows.map(i => h('li', { 'data-owed': OWED[i] }, h('span.grow', pName(OWED[i])),
    h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 50000, value: c[i], 'aria-label': t('nz.number', { p: pName(OWED[i]) }), onchange: e => { setOwed(i, +e.target.value); done(); } }),
    h('button.btn.sm' + (c[i] ? '' : '.ghost'), { type: 'button', disabled: !c[i], 'data-less': '', onclick: () => { setOwed(i, c[i] - 1); done(); } }, icon('check'), t(i === 6 ? 'nz.done1.fast' : 'nz.done1')),
    h('button.iconbtn', { type: 'button', 'data-more': '', 'aria-label': `${pName(OWED[i])}: ${t('nz.more1')}`, onclick: () => { setOwed(i, c[i] + 1); done(); } }, icon('plus')))));
}
const whereKept = () => h('p.small.muted', t(worshipSyncs() ? 'nz.synced' : 'nz.device'));

function namaz(view, ctx) {
  ctx.setTitle(t('nz.title'), t('nz.intro'));
  let shift = 0; const body = h('div.dy-grid');
  const draw = () => {
    const s = settings(), pl = s.place, now = dayKey(today()), k = shiftKey(now, -shift), g = dateOf(k), [y, m, d] = k.split('-').map(Number);
    const hj = hijriSupported() ? toHijri(y, m, d, s.hijriAdj) : null, tm = pl ? prayerTimes(y, m, d, pl.lat, pl.lng, opts()) : null, n = prayedOn(k), st = prayerStreak(now);
    const nav = h('div.dy-daynav', h('button.iconbtn', { type: 'button', 'data-day': 'back', 'aria-label': t('pt.prev'), disabled: shift >= 365, onclick: () => { shift++; draw(); } }, icon('chev')),
      h('div', h('b', shift ? fmtDate(g, 'UTC', { weekday: 'long' }) : t('pt.today')), h('small.muted', fmtDate(g, 'UTC', { day: 'numeric', month: 'long', year: 'numeric' }), hj ? ' · ' + hijriText(hj) : '')),
      h('button.iconbtn.fwd', { type: 'button', 'data-day': 'next', 'aria-label': t('pt.nextDay'), disabled: !shift, onclick: () => { shift--; draw(); } }, icon('chev')));
    const slots = [0, 1, 2, 3, 4, ...(hj?.m === 9 ? [5] : [])];
    const day = section('.nz-day', 'clock', t('nz.title'), nav,
      h('div.nz-sum', h('i.nz-ring', { style: `--p:${n / 5}`, 'aria-hidden': 'true' }, h('b', String(n))), h('div', h('b', t('nz.of', { n })), h('small.muted', st ? t('nz.streak', { n: st }) : t('nz.streak0')))),
      h('ul.nz-list', ...slots.map(i => h('li', { 'data-slot': SLOTS[i] }, h('span', h('b', pName(SLOTS[i])), tm && i < 5 ? h('small.muted', fmtTime(tm[SLOTS[i]], pl.tz)) : null), choices(k, i, draw)))),
      h('p.small.muted', t('nz.xnote')));
    const grid = h('div.nz-weeks', { role: 'group', 'aria-label': t('nz.weeks') }, ...Array.from({ length: 35 }, (_, i) => { const x = shiftKey(now, i - 34), c = prayedOn(x), label = t('nz.dayn', { d: fmtDate(dateOf(x), 'UTC', { day: 'numeric', month: 'short' }), n: c });
      return h('button', { type: 'button', class: `n${c}` + (x === k ? ' on' : ''), title: label, 'aria-label': label, 'data-k': x, onclick: () => { shift = 34 - i; draw(); } }, String(dateOf(x).getUTCDate())); }));
    const total = record().owed.c.reduce((a, b) => a + b, 0), many = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 20000, 'aria-label': t('nz.many.n'), placeholder: t('nz.many.n') });
    const owed = section('.nz-qaza', 'undo', t('nz.owed'), h('p.small.muted', t(total ? 'nz.owed.d' : 'nz.owed.none')), owedList(false, draw),
      h('details.nz-many', h('summary', icon('plus'), t('nz.many')), h('p.small.muted', t('nz.many.d')), h('div.row', many, h('button.btn.sm', { type: 'button', 'data-many': '', onclick: () => { const x = Math.round(+many.value); if (!(x > 0 && x <= 20000)) return many.focus(); addOwedDays(x); toast(t('nz.many.done', { n: x })); draw(); } }, t('nz.many.go')))),
      quote(t('nz.src'), 'nz.src.r', '/hadith/bukhari#h-597'), h('p.small.muted', t('nz.ask'), ' ', h('a', { href: '/scholars' }, t('nav.scholars'))));
    const open = body.querySelector('.nz-many')?.open;
    body.replaceChildren(day, h('div', section('', 'calendar', t('nz.weeks'), grid), owed)); if (open) body.querySelector('.nz-many').open = true;
  };
  draw();
  view.append(pageTitle(t('nz.title')), h('p.muted', t('nz.intro')), body, h('nav.dy-links', h('a.btn.ghost.sm', { href: '/prayer' }, icon('clock'), t('pt.title')), h('a.btn.ghost.sm', { href: '/ramadan' }, icon('moon'), t('rz.title')), h('a.btn.ghost.sm', { href: '/tasbeeh' }, icon('lotus'), t('tb.title'))), whereKept());
  keepFresh(ctx, draw);
}
// changed on another device, or after midnight
function keepFresh(ctx, draw) {
  addEventListener('alfrzo:worship', draw); let day = dayKey(today());
  const tick = setInterval(() => { const x = dayKey(today()); if (x !== day) { day = x; draw(); } }, 30e3);
  ctx.cleanup(() => { removeEventListener('alfrzo:worship', draw); clearInterval(tick); });
  syncWorship();
}

function ramadan(view, ctx) {
  ctx.setTitle(t('rz.title'), t('rz.intro'));
  const body = h('div.dy-grid'), left = h('span'); let sel = null, aim = null;
  const draw = () => {
    const s = settings(), pl = s.place, t0 = today(pl?.tz), now = dayKey(t0), r = hijriSupported() ? ramadanOf(t0, s.hijriAdj) : null;
    if (!r) { body.replaceChildren(h('div.notice', icon('alert'), h('div', t('hc.note')))); return; }
    const runs = r.in === 0, at = runs ? r.days[r.today - 1] : null, first = fmtDate(r.days[0].date, 'UTC', { day: 'numeric', month: 'long', year: 'numeric' });
    aim = runs && pl ? nextFast(new Date(), at.day, r.days[r.today]?.day, pl, opts()) : null;
    const f0 = pl ? fastTimes((at || r.days[0]).day, pl, opts()) : null, kept = r.days.filter(x => marksOf(dayKey(x.day))[5] === 'f').length;
    const hero = h('section.card.rz-hero', { 'data-runs': String(runs) }, h('i.rz-moon', { 'aria-hidden': 'true' }, icon('moon')),
      h('b.rz-big', runs ? t('rz.fastn', { n: r.today }) : r.in === 1 ? t('rz.begins1', { y: r.year }) : t('rz.begins', { n: r.in, y: r.year })),
      h('small', runs ? hijriText({ y: r.year, m: 9, d: r.today }) : t('rz.about', { d: first })),
      aim ? h('div.rz-count', h('small', t('rz.in.' + aim.what)), left) : null,
      f0 ? h('div.rz-two', h('div', h('small', t('rz.sehri')), h('b', fmtTime(f0.sehri, pl.tz))), h('div', h('small', t('rz.iftar')), h('b', fmtTime(f0.iftar, pl.tz)))) : null,
      pl ? h('small.rz-place', icon('pin'), pl.name) : null);
    tick();
    if (!sel || !r.days.some(x => dayKey(x.day) === sel)) sel = at ? now : null;
    const pick = r.days.find(x => dayKey(x.day) === sel);
    const mine = runs ? section('.rz-mine', 'check', t('rz.mine'), h('p.small.muted', t('rz.kept', { n: kept }), ' · ', t('rz.mine.d')),
      h('div.rz-days', { role: 'group', 'aria-label': t('rz.mine') }, ...r.days.map(x => { const k = dayKey(x.day), v = marksOf(k)[5]; return h('button', { type: 'button', class: `v${v === '-' ? '0' : v}` + (k === now ? ' now' : ''), 'aria-pressed': String(k === sel), 'data-k': k, title: v === '-' ? null : t('rz.' + v), onclick: () => { sel = k; draw(); } }, String(x.n)); })),
      pick ? h('div.rz-pick', h('b', t('rz.fastn', { n: pick.n }), ' · ', fmtDate(pick.date, 'UTC', { day: 'numeric', month: 'long' })), sel > now ? h('p.small.muted', t('rz.later')) : choices(sel, 5, draw), h('p.small.muted', t('rz.x'))) : null) : null;
    const place = !pl ? section('', 'pin', t('pt.place'), h('p.muted', t('pt.noPlace')), placePicker(draw)) : null;
    const table = pl ? section('.rz-tab', 'calendar', t('rz.table'), h('div.rz-scroll', h('table', h('thead', h('tr', ...['rz.day', 'rz.date', 'rz.sehri', 'rz.iftar'].map(x => h('th', { scope: 'col' }, t(x))))),
      h('tbody', ...r.days.map(x => { const f = fastTimes(x.day, pl, opts()), k = dayKey(x.day); return h('tr', { class: k === now ? 'now' : '' }, h('td', String(x.n)), h('td', fmtDate(x.date, 'UTC', { weekday: 'short', day: 'numeric', month: 'short' })), h('td', fmtTime(f.sehri, pl.tz)), h('td', fmtTime(f.iftar, pl.tz))); })))),
      h('p.small.muted', t('rz.safe'))) : null;
    const adj = h('select', { onchange: e => { saveSettings({ hijriAdj: +e.target.value }); draw(); } }, ...[...new Set([-1, 0, 1, s.hijriAdj])].sort((a, b) => a - b).map(x => h('option', { value: x, selected: s.hijriAdj === x }, Math.abs(x) < 2 ? t('rz.moon.' + x) : String(x))));
    const owed = section('.nz-qaza', 'undo', t('rz.owed'), owedList(true, draw), h('p.small.muted', t('rz.owed.d'), ' ', h('a', { href: '/quran/2#v-185' }, t('rz.owed.r'))), h('p.small.muted', t('rz.fidya')));
    const more = section('', 'lotus', t('rz.dua'), duaBox, quote(t('rz.h2'), 'rz.h2.r', '/hadith/bukhari#h-1957'), quote(t('rz.h1'), 'rz.h1.r', '/hadith/bukhari#h-1923'),
      h('nav.dy-links', h('a.btn.ghost.sm', { href: '/prayer', title: t('rz.alert.d') }, icon('bell'), t('rz.alert')), h('a.btn.ghost.sm', { href: '/quran' }, icon('book'), t('rz.quran')), h('a.btn.ghost.sm', { href: '/zakat' }, icon('scales'), t('zk.title'))),
      h('label.dy-lbl', t('rz.moon'), adj));
    body.replaceChildren(h('div', hero, place, mine, owed), h('div', more, table));
  };
  // the dua at iftar from the app's own collection (public/data/dua, with its source)
  const duaBox = h('div.rz-dua', h('div.skeleton'));
  fetch('/data/dua/dua.json.gz').then(r => (r.ok ? r.json() : null)).then(d => {
    const list = d?.categories?.find(c => c.slug === 'daily-dua')?.items || [], i = list.findIndex(x => /breaking the fast/i.test(x.title)), x = list[i]; if (!x) return duaBox.remove();
    duaBox.replaceChildren(h('p.rz-ar', { lang: 'ar', dir: 'rtl' }, x.arabic), getLang() === 'ar' ? null : h('p.small', { lang: 'en', dir: 'ltr' }, x.meaning), h('a.small', { href: `/dua/daily-dua#d-${i + 1}` }, t('rz.dua.open')));
  }).catch(() => duaBox.remove());
  function tick() { if (!aim) return; const s = (aim.at - Date.now()) / 1000; if (s < 0) return draw(); left.textContent = clock(Math.max(0, s)); }
  draw();
  view.append(pageTitle(t('rz.title')), h('p.muted', t('rz.intro')), body, whereKept());
  const each = setInterval(tick, 1000); ctx.cleanup(() => clearInterval(each));
  keepFresh(ctx, draw);
}

export default function worshipPage(view, ctx) { return ctx.path.replace(/\/$/, '') === '/ramadan' ? ramadan(view, ctx) : namaz(view, ctx); }
