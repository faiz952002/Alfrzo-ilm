// /qibla (direction of the Kaaba, with the phone's compass when it has one) and /zakat (calculator).
// Both work on the device only; nothing is sent to the server. Maths: js/prayer.js (qibla), js/zakat.js.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { qibla, kaabaKm } from '../prayer.js';
import { layout, mapPicture } from '../qiblamap.js';
import { zakat, NISAB_G, RATE } from '../zakat.js';
import { settings } from '../dailydata.js';
import { placePicker } from './daily.js';

const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
export const dirName = deg => t('qb.d.' + DIRS[Math.round(deg / 45) % 8]);

// The drawings on the dial, in its own units: the middle is 0,0, the gold ring begins at 490, the round map ends at 405.
const NS = 'http://www.w3.org/2000/svg', R_MAP = 405;
const g = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
function ticks() {
  const line = (a, r0, r1) => { const x = Math.sin(a * Math.PI / 180), y = -Math.cos(a * Math.PI / 180); return `M${(x * r0).toFixed(1)} ${(y * r0).toFixed(1)}L${(x * r1).toFixed(1)} ${(y * r1).toFixed(1)}`; };
  let thin = '', bold = '';
  for (let a = 0; a < 360; a += 5) { if (Math.min(a % 90, 90 - a % 90) < 10) continue; if (a % 15) thin += line(a, 424, 464); else bold += line(a, 420, 472); }
  return [g('path', { d: thin, class: 'qb-t' }), g('path', { d: bold, class: 'qb-t b' })];
}
// the green line from the reader to Makkah and the gold mark at the edge: both at the angle of the Qibla
function pointer(half) {
  const from = half * R_MAP - 6, to = -half * R_MAP + 66;
  return [g('path', { d: `M0 ${from.toFixed(1)}V${(to + 26).toFixed(1)}`, class: 'qb-ray glow' }), g('path', { d: `M0 ${from.toFixed(1)}V${(to + 26).toFixed(1)}`, class: 'qb-ray' }),
    g('path', { d: `M0 ${to.toFixed(1)}l17 40l-17 -9l-17 9z`, class: 'qb-tip' }),
    g('path', { d: 'M0 -403L-46 -318L0 -338z', class: 'qb-gold a' }), g('path', { d: 'M0 -403L46 -318L0 -338z', class: 'qb-gold b' })];
}
const pin = () => g('svg', { viewBox: '-50 -100 100 130', class: 'qb-pin', 'aria-hidden': 'true' },
  g('ellipse', { cx: 0, cy: 0, rx: 46, ry: 17, class: 'w' }), g('ellipse', { cx: 0, cy: 0, rx: 28, ry: 10, class: 'w' }),
  g('path', { d: 'M0 2C-9 -20 -34 -36 -34 -61A34 34 0 0 1 34 -61C34 -36 9 -20 0 2z', class: 'p' }), g('circle', { cx: 0, cy: -61, r: 12.5, class: 'd' }));

function qiblaPage(view, ctx) {
  ctx.setTitle(t('qb.title'), t('qb.intro'));
  const body = h('div'), pick = h('section.card');
  let stop = () => {}, bearing = 0, head = null, turned = 0, shown = '', job = 0;
  ctx.cleanup(() => stop());

  // The compass is made once and stays: another place only changes what it shows, a running compass runs on.
  const canvas = h('canvas.qb-map', { width: 8, height: 8, 'aria-hidden': 'true' }), ray = g('g', {});
  const name = h('span.qb-name'), me = h('div.qb-at.qb-me', pin(), name), makkah = h('div.qb-at.qb-mk', h('i'), h('span.qb-name', t('qb.makkah')));
  const dial = h('div.qb-dial', { role: 'img' }, canvas, g('svg', { viewBox: '-490 -490 980 980', class: 'qb-lines', 'aria-hidden': 'true' }, ...ticks(), g('circle', { r: R_MAP, class: 'qb-rim' }), ray),
    ...['N', 'E', 'S', 'W'].map((x, i) => h('b.qb-c', { class: 'c' + i }, t('qb.c.' + x))), me, makkah);
  const deg = h('b'), dir = h('span'), word = h('p.qb-deg', deg, ' ', dir), scene = h('div.qb-scene', dial, h('div.qb-badge', word));
  const status = h('p.qb-status', { role: 'status' }, t('qb.static')), start = h('button.btn.sm', { type: 'button' }, icon('compass'), t('qb.start')), from = h('p.small.muted.center');
  const card = h('section.card.qb-card', scene, status, h('div.center', start), from, h('p.qb-credit', t('qb.map')));
  const say = text => { if (status.textContent !== text) status.textContent = text; };

  // turns the dial the short way round (359° -> 1° is a small step); the names stand on the free side of their signs
  const turn = () => {
    turned += ((-(head ?? 0) - turned) % 360 + 540) % 360 - 180;
    dial.style.setProperty('--r', `${turned.toFixed(2)}deg`);
    const up = Math.cos((bearing + turned) * Math.PI / 180);
    makkah.classList.toggle('up', up > .45); me.classList.toggle('up', up < -.45);
    if (head == null) return;
    const off = ((bearing - head + 540) % 360) - 180, facing = Math.abs(off) <= 5;
    for (const x of [dial, scene, status]) x.classList.toggle('aligned', facing);
    say(facing ? t('qb.facing') : t(off > 0 ? 'qb.turnR' : 'qb.turnL', { n: Math.round(Math.abs(off)) }));
  };

  const show = async (pl, km) => {
    const key = [pl.lat, pl.lng, pl.gps ? '' : pl.name].join(); if (key === shown) return;      // the same place again: nothing to change
    shown = key;
    const my = ++job, b = qibla(pl.lat, pl.lng), map = layout(km, b), label = pl.gps ? t('pt.mine') : pl.name;
    const set = () => {
      bearing = b;
      for (const [el, [x, y]] of [[me, map.me], [makkah, map.makkah]]) { el.style.left = `${(50 + x * R_MAP / 9.8).toFixed(2)}%`; el.style.top = `${(50 + y * R_MAP / 9.8).toFixed(2)}%`; }
      ray.setAttribute('transform', `rotate(${b.toFixed(2)})`); ray.replaceChildren(...pointer(Math.hypot(...map.me)));
      const d = dirName(b); name.textContent = label; deg.textContent = `${Math.round(b)}°`; dir.textContent = d; word.classList.toggle('long', d.length > 7);
      dial.setAttribute('aria-label', t('qb.aria', { deg: Math.round(b), dir: d }));
      from.textContent = `${t('qb.from', { place: label })} · ${t('qb.km', { n: Math.round(km).toLocaleString('en-IN') })}`;
      turn();
    };
    // the first time the signs come at once and the map as soon as it is there; later the old map stays until the new one is
    // finished, and both change together (the dial is never empty)
    const old = canvas.classList.contains('on'); if (!old) { set(); await new Promise(r => requestAnimationFrame(r)); }
    const n = old ? canvas.width : Math.max(240, Math.min(800, Math.round((canvas.clientWidth || 260) * (window.devicePixelRatio || 1))));
    const pic = await mapPicture(n, pl.lat, pl.lng, map).catch(() => null);                     // without internet on the first visit the plain sea stays
    if (my !== job) return;
    if (old) set();
    if (!pic) return;
    if (canvas.width !== n) canvas.width = canvas.height = n;
    canvas.getContext('2d', { willReadFrequently: true }).putImageData(pic, 0, 0); canvas.classList.add('on');
  };

  start.onclick = async () => {
    const E = window.DeviceOrientationEvent;
    if (!E) return say(t('qb.noSensor'));
    try { if (typeof E.requestPermission === 'function' && await E.requestPermission() !== 'granted') return say(t('qb.denied')); } catch { return say(t('qb.denied')); }
    stop();
    let frame = 0;
    const on = e => {
      const a = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : (e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null ? 360 - e.alpha : null;
      if (a == null) return;
      head = (a + (screen.orientation?.angle || 0) + 360) % 360; start.hidden = true;
      frame ||= requestAnimationFrame(() => { frame = 0; turn(); });                            // at most one turn per picture on the screen
    };
    const ev = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(ev, on);
    const timer = setTimeout(() => { if (head == null) { say(t('qb.noSensor')); start.hidden = false; } }, 3000);
    stop = () => { window.removeEventListener(ev, on); clearTimeout(timer); cancelAnimationFrame(frame); };
    start.hidden = true; say(t('qb.calib'));
  };

  const draw = () => {
    const pl = settings().place, km = pl ? kaabaKm(pl.lat, pl.lng) : 0;
    pick.replaceChildren(h('h2.dy-h', icon('pin'), t('pt.place')), placePicker(draw), h('p.small.muted', t('pt.privacy')));
    if (pl && km >= 1) { if (card.parentNode !== body) body.replaceChildren(card, pick); show(pl, km); }
    else body.replaceChildren(pl ? h('section.card.center', h('p.dy-big', t('qb.here'))) : h('div.notice', icon('info'), h('div', t('qb.noPlace'))), pick);
  };
  draw();
  view.append(pageTitle(t('qb.title')), body, h('div.notice', icon('info'), h('div', t('qb.note'))));
}

function zakatPage(view, ctx) {
  ctx.setTitle(t('zk.title'), t('zk.intro'));
  const v = { basis: 'silver' };
  const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n || 0);
  const result = h('section.card.zk-res', { 'aria-live': 'polite' });
  const field = (k, unit) => h('label.dy-lbl', t('zk.f.' + k), h('div.zk-in', h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', name: k, placeholder: '0',
    oninput: e => { v[k] = e.target.value; calc(); } }), h('span.muted.small', unit)));
  const calc = () => {
    const r = zakat(v);
    const rows = [['zk.r.assets', r.assets], ['zk.f.debts', -(r.assets - r.net) || 0], ['zk.r.net', r.net]];
    // (replaceChildren would write a null part as the text "null": the empty parts are left out)
    result.replaceChildren(...[h('h2.dy-h', icon('scales'), t('zk.result')),
      ...rows.map(([k, n]) => h('p.zk-row', h('span', t(k)), h('b', money(n)))),
      h('p.zk-row', h('span', t('zk.r.nisab', { g: NISAB_G[r.basis], m: t('zk.' + r.basis) })), h('b', r.nisab == null ? t('zk.r.needPrice', { m: t('zk.' + r.basis) }) : money(r.nisab))),
      r.missing.length ? h('div.notice.zk-miss', icon('info'), h('div', r.missing.map(m => t('zk.r.needPrice', { m: t('zk.' + m) })).join(' · '))) :
      r.nisab == null ? null : r.due
        ? h('div.zk-due', h('small', t('zk.r.due', { p: RATE * 100 })), h('b', money(r.amount)))
        : h('div.notice', icon('info'), h('div', t('zk.r.below')))].filter(Boolean));
  };
  const basis = h('select', { name: 'basis', onchange: e => { v.basis = e.target.value; calc(); } },
    h('option', { value: 'silver', selected: true }, t('zk.b.silver')), h('option', { value: 'gold' }, t('zk.b.gold')));
  view.append(pageTitle(t('zk.title')), h('p.muted', t('zk.intro')),
    h('div.dy-grid',
      h('form.card', { onsubmit: e => e.preventDefault(), autocomplete: 'off' },
        h('h2.dy-h', icon('crown'), t('zk.have')), field('cash', '₹'),
        field('goldG', t('zk.g')), field('goldPrice', '₹/' + t('zk.g')), field('silverG', t('zk.g')), field('silverPrice', '₹/' + t('zk.g')),
        field('business', '₹'), field('owed', '₹'), h('h2.dy-h', { style: 'margin-top:6px' }, icon('alert'), t('zk.owe')), field('debts', '₹'),
        h('label.dy-lbl', t('zk.basis'), basis), h('p.small.muted', t('zk.basisD'))),
      result),
    h('div.notice', icon('help'), h('div', t('zk.note'), ' ', h('a', { href: '/ask' }, t('zk.ask')))),
    h('p.small.muted.center', t('zk.private')));
  calc();
}

export default async function tools(view, ctx) {
  return ctx.path.replace(/\/$/, '') === '/zakat' ? zakatPage(view, ctx) : qiblaPage(view, ctx);
}
