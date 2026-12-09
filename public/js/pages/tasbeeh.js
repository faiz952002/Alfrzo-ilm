// /tasbeeh: a digital tasbeeh (counter for dhikr). Counts are kept on this device (js/dailydata.js), per day and phrase,
// and for signed-in members also with their account (js/tasbeehsync.js, migration 025).
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { tasbeeh, saveTasbeeh, today, dayKey, dayTotal, streak, fmtDate } from '../dailydata.js';
import { S } from '../store.js';
import { syncTasbeeh, syncSoon, syncPending, syncAvailable } from '../tasbeehsync.js';

// The common words of remembrance (Arabic with full vowel marks). Meanings: i18n.daily.js.
export const PHRASES = [
  ['subhan', 'سُبْحَانَ ٱللَّٰهِ'], ['hamd', 'ٱلْحَمْدُ لِلَّٰهِ'], ['akbar', 'ٱللَّٰهُ أَكْبَرُ'],
  ['tahlil', 'لَا إِلَٰهَ إِلَّا ٱللَّٰهُ'], ['istighfar', 'أَسْتَغْفِرُ ٱللَّٰهَ'], ['salawat', 'ٱللَّٰهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ'],
];
const TARGETS = [33, 99, 100, 0]; // 0 = no limit
let flushOn = false; // leaving the app sends counts still waiting (set up once)

export default async function tasbeehPage(view, ctx) {
  ctx.setTitle(t('tb.title'), t('dy.intro'));
  const s = tasbeeh();
  if (!PHRASES.some(([k]) => k === s.phrase)) s.phrase = 'subhan';
  const key = () => dayKey(today());

  const arabic = h('p.tb-ar', { lang: 'ar', dir: 'rtl' }), name = h('b.tb-name'), mean = h('small.muted');
  const num = h('span.tb-num', { 'aria-live': 'polite' }), of = h('small.tb-of');
  const ring = h('i.tb-ring');
  const btn = h('button.tb-btn', { type: 'button', 'aria-label': t('tb.tap') }, ring, num, of, h('small.tb-hint', t('tb.tap')));
  const totalEl = h('b'), bars = h('div.tb-week'), streakEl = h('p.small.muted');

  const chips = h('div.chips', { role: 'group', 'aria-label': t('tb.title') }, ...PHRASES.map(([k]) => h('button.chip', { type: 'button', 'data-k': k,
    onclick: () => { s.phrase = k; s.counter = 0; saveTasbeeh(); draw(); } }, t('tb.p.' + k))));
  const tchips = h('div.chips', { role: 'group', 'aria-label': t('tb.target') }, ...TARGETS.map(n => h('button.chip', { type: 'button', 'data-n': n,
    onclick: () => { s.target = n; saveTasbeeh(); draw(); } }, n ? String(n) : t('tb.free'))));

  function draw() {
    const ph = PHRASES.find(([k]) => k === s.phrase);
    arabic.textContent = ph[1]; name.textContent = t('tb.p.' + ph[0]); mean.textContent = t('tb.m.' + ph[0]);
    num.textContent = String(s.counter); of.textContent = s.target ? '/ ' + s.target : '';
    ring.style.setProperty('--p', s.target ? Math.min(1, (s.counter % s.target || (s.counter ? s.target : 0)) / s.target) : 0);
    chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.k === s.phrase)));
    tchips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.n === s.target)));
    totalEl.textContent = `${dayTotal(key())} / ${s.goal}`;
    const n = streak(); streakEl.textContent = n ? t('tb.streak', { n }) : '';
    const t0 = today(), base = Date.UTC(t0.y, t0.m - 1, t0.d, 12), week = [];
    for (let i = 6; i >= 0; i--) { const g = new Date(base - i * 864e5); week.push([g, dayTotal(dayKey({ y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() }))]); }
    const max = Math.max(s.goal, ...week.map(w => w[1]));
    bars.replaceChildren(...week.map(([g, v]) => h('span', { title: `${fmtDate(g, 'UTC', { day: 'numeric', month: 'short' })}: ${v}` },
      h('i', { class: v >= s.goal ? 'met' : '', style: `height:${Math.max(3, Math.round(v / max * 84))}px` }), h('small', fmtDate(g, 'UTC', { weekday: 'narrow' })))));
  }

  btn.onclick = () => {
    const k = key(); s.days[k] ||= {}; s.days[k][s.phrase] = (s.days[k][s.phrase] || 0) + 1; s.counter++;
    const hit = s.target && s.counter % s.target === 0;
    if (s.vibrate && navigator.vibrate) try { navigator.vibrate(hit ? [120, 60, 120] : 15); } catch { /* not supported */ }
    if (hit) toast(t('tb.done', { n: s.counter }));
    saveTasbeeh(); draw(); syncSoon(4000, showSync);
    btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
  };
  const reset = h('button.btn.ghost.sm', { type: 'button', onclick: () => { if (s.counter && !confirm(t('tb.resetQ'))) return; s.counter = 0; saveTasbeeh(); draw(); } }, icon('trash'), t('tb.reset'));
  const vib = h('label.row.small', h('input', { type: 'checkbox', checked: s.vibrate, style: 'width:auto;min-height:0', onchange: e => { s.vibrate = e.target.checked; saveTasbeeh(); } }), t('tb.vibrate'));
  const goal = h('select', { 'aria-label': t('tb.goal'), onchange: e => { s.goal = +e.target.value; saveTasbeeh(); draw(); } },
    ...[33, 100, 300, 500, 1000].map(n => h('option', { value: n, selected: s.goal === n }, String(n))));

  const syncEl = h('p.small.muted.center.tb-sync');
  if (!S.user) syncEl.replaceChildren(t('tb.sync.login'), ' ', h('a', { href: '/login?next=/tasbeeh' }, t('login')));
  else syncEl.textContent = t('dy.device');
  view.append(pageTitle(t('tb.title')), chips,
    h('section.card.tb-main', arabic, name, mean, btn, h('div.row.tb-ctl', reset, vib)),
    h('section.card', h('h2.dy-h', icon('star'), t('tb.target')), tchips),
    h('section.card', h('div.row', h('span.grow', t('tb.today'), ': ', totalEl), h('label.row.small', t('tb.goal'), goal)), streakEl,
      h('h3.small.muted', { style: 'margin-top:10px' }, t('tb.week')), bars),
    syncEl);
  draw();
  // signed in: the same counts on every device (quietly; the counter works the same without it)
  function showSync(state) {
    if (state === 'ok') { syncEl.className = 'small muted center tb-sync ok'; syncEl.replaceChildren(icon('check'), ' ', t('tb.sync.ok')); }
    else if (state === 'error') { syncEl.className = 'small muted center tb-sync'; syncEl.textContent = t('tb.sync.later'); }
  }
  if (syncAvailable()) syncTasbeeh().then(st => { if (view.isConnected) { showSync(st); draw(); } });
  if (!flushOn) { flushOn = true; addEventListener('pagehide', syncPending); document.addEventListener('visibilitychange', () => { if (document.hidden) syncPending(); }); }
  // keyboard: space/enter on the page counts too (button focus), handy on a laptop
  btn.focus({ preventScroll: true });
}
