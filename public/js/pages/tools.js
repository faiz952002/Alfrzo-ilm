// /qibla (direction of the Kaaba, with the phone's compass when it has one) and /zakat (calculator).
// Both work on the device only; nothing is sent to the server. Maths: js/prayer.js (qibla), js/zakat.js.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { qibla, kaabaKm } from '../prayer.js';
import { layout, drawMap } from '../qiblamap.js';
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
function pointer(bearing, half) {
  const from = half * R_MAP - 6, to = -half * R_MAP + 66;
  return g('g', { transform: `rotate(${bearing.toFixed(2)})` },
    g('path', { d: `M0 ${from.toFixed(1)}V${(to + 26).toFixed(1)}`, class: 'qb-ray glow' }), g('path', { d: `M0 ${from.toFixed(1)}V${(to + 26).toFixed(1)}`, class: 'qb-ray' }),
    g('path', { d: `M0 ${to.toFixed(1)}l17 40l-17 -9l-17 9z`, class: 'qb-tip' }),
    g('path', { d: 'M0 -403L-46 -318L0 -338z', class: 'qb-gold a' }), g('path', { d: 'M0 -403L46 -318L0 -338z', class: 'qb-gold b' }));
}
const pin = () => g('svg', { viewBox: '-50 -100 100 130', class: 'qb-pin', 'aria-hidden': 'true' },
  g('ellipse', { cx: 0, cy: 0, rx: 46, ry: 17, class: 'w' }), g('ellipse', { cx: 0, cy: 0, rx: 28, ry: 10, class: 'w' }),
  g('path', { d: 'M0 2C-9 -20 -34 -36 -34 -61A34 34 0 0 1 34 -61C34 -36 9 -20 0 2z', class: 'p' }), g('circle', { cx: 0, cy: -61, r: 12.5, class: 'd' }));

function qiblaPage(view, ctx) {
  ctx.setTitle(t('qb.title'), t('qb.intro'));
  const body = h('div');
  let stop = () => {};
  ctx.cleanup(() => stop());

  const draw = () => {
    stop(); stop = () => {};
    const pl = settings().place;
    const picker = h('section.card', h('h2.dy-h', icon('pin'), t('pt.place')), placePicker(draw), h('p.small.muted', t('pt.privacy')));
    if (!pl) { body.replaceChildren(h('div.notice', icon('info'), h('div', t('qb.noPlace'))), picker); return; }
    const km = kaabaKm(pl.lat, pl.lng);
    if (km < 1) { body.replaceChildren(h('section.card.center', h('p.dy-big', t('qb.here'))), picker); return; }
    const bearing = qibla(pl.lat, pl.lng), name = pl.gps ? t('pt.mine') : pl.name;
    const map = layout(km, bearing), canvas = h('canvas.qb-map', { width: 8, height: 8, 'aria-hidden': 'true' });
    const at = ([x, y]) => `left:${(50 + x * R_MAP / 9.8).toFixed(2)}%;top:${(50 + y * R_MAP / 9.8).toFixed(2)}%`;
    // names and letters stay upright while the dial turns
    const me = h('div.qb-at.qb-me', { style: at(map.me) }, pin(), h('span.qb-name', name));
    const makkah = h('div.qb-at.qb-mk', { style: at(map.makkah) }, h('i'), h('span.qb-name', t('qb.makkah')));
    const dial = h('div.qb-dial', { role: 'img', 'aria-label': t('qb.aria', { deg: Math.round(bearing), dir: dirName(bearing) }) },
      canvas, g('svg', { viewBox: '-490 -490 980 980', class: 'qb-lines', 'aria-hidden': 'true' }, ...ticks(), g('circle', { r: R_MAP, class: 'qb-rim' }), pointer(bearing, Math.hypot(...map.me))),
      ...['N', 'E', 'S', 'W'].map((x, i) => h('b.qb-c', { class: 'c' + i }, t('qb.c.' + x))), me, makkah);
    // turns the dial the short way round (359° -> 1° is a small step); the names stand on the free side of their signs
    let turned = 0;
    const turnTo = head => {
      turned += ((-head - turned) % 360 + 540) % 360 - 180;
      dial.style.setProperty('--r', `${turned.toFixed(2)}deg`);
      const up = Math.cos((bearing + turned) * Math.PI / 180);
      makkah.classList.toggle('up', up > .45); me.classList.toggle('up', up < -.45);
    };
    turnTo(0);
    const dir = dirName(bearing);
    const scene = h('div.qb-scene', dial, h('div.qb-badge', h('p.qb-deg', { class: dir.length > 7 ? 'long' : '' }, h('b', `${Math.round(bearing)}°`), ' ', h('span', dir))));
    requestAnimationFrame(() => {
      const n = Math.max(240, Math.min(800, Math.round((canvas.clientWidth || 260) * (window.devicePixelRatio || 1)))); canvas.width = canvas.height = n;
      drawMap(canvas, pl.lat, pl.lng, map).then(() => canvas.classList.add('on')).catch(() => {});   // without internet on the first visit the plain sea stays
    });
    const status = h('p.qb-status', { role: 'status' }, t('qb.static'));
    const start = h('button.btn.sm', { type: 'button' }, icon('compass'), t('qb.start'));

    start.onclick = async () => {
      const E = window.DeviceOrientationEvent;
      if (!E) { status.textContent = t('qb.noSensor'); return; }
      try { if (typeof E.requestPermission === 'function' && await E.requestPermission() !== 'granted') { status.textContent = t('qb.denied'); return; } } catch { status.textContent = t('qb.denied'); return; }
      let got = false;
      const on = e => {
        let head = typeof e.webkitCompassHeading === 'number' ? e.webkitCompassHeading : (e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null ? 360 - e.alpha : null;
        if (head == null) return;
        head = (head + (screen.orientation?.angle || 0) + 360) % 360;
        got = true;
        turnTo(head);
        const off = ((bearing - head + 540) % 360) - 180;
        for (const x of [dial, scene, status]) x.classList.toggle('aligned', Math.abs(off) <= 5);
        status.textContent = Math.abs(off) <= 5 ? t('qb.facing') : t(off > 0 ? 'qb.turnR' : 'qb.turnL', { n: Math.round(Math.abs(off)) });
      };
      const ev = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
      window.addEventListener(ev, on);
      const timer = setTimeout(() => { if (!got) status.textContent = t('qb.noSensor'); }, 3000);
      stop = () => { window.removeEventListener(ev, on); clearTimeout(timer); };
      start.hidden = true; status.textContent = t('qb.calib');
    };

    body.replaceChildren(h('section.card.qb-card', scene, status, h('div.center', start),
      h('p.small.muted.center', t('qb.from', { place: name }), ' · ', t('qb.km', { n: Math.round(km).toLocaleString('en-IN') })),
      h('p.qb-credit', t('qb.map'))), picker);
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
