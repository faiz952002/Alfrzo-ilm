// /qibla (direction of the Kaaba, with the phone's compass when it has one) and /zakat (calculator).
// Both work on the device only; nothing is sent to the server. Maths: js/prayer.js (qibla), js/zakat.js.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon } from '../ui.js';
import { pageTitle } from '../components.js';
import { qibla, kaabaKm } from '../prayer.js';
import { zakat, NISAB_G, RATE } from '../zakat.js';
import { settings } from '../dailydata.js';
import { placePicker } from './daily.js';

const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
export const dirName = deg => t('qb.d.' + DIRS[Math.round(deg / 45) % 8]);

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
    const bearing = qibla(pl.lat, pl.lng);
    const needle = h('div.qb-needle', { style: `transform:rotate(${bearing}deg)` }, h('span.qb-kaaba', { 'aria-hidden': 'true' }));
    const dial = h('div.qb-dial', { role: 'img', 'aria-label': t('qb.aria', { deg: Math.round(bearing), dir: dirName(bearing) }) },
      ...['N', 'E', 'S', 'W'].map((x, i) => h('b.qb-c', { class: 'c' + i }, t('qb.c.' + x))), needle);
    const status = h('p.small.muted.center', t('qb.static'));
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
        dial.style.transform = `rotate(${-head}deg)`;
        const off = ((bearing - head + 540) % 360) - 180;
        dial.classList.toggle('aligned', Math.abs(off) <= 5);
        status.textContent = Math.abs(off) <= 5 ? t('qb.facing') : t(off > 0 ? 'qb.turnR' : 'qb.turnL', { n: Math.round(Math.abs(off)) });
      };
      const ev = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
      window.addEventListener(ev, on);
      const timer = setTimeout(() => { if (!got) status.textContent = t('qb.noSensor'); }, 3000);
      stop = () => { window.removeEventListener(ev, on); clearTimeout(timer); };
      start.hidden = true; status.textContent = t('qb.calib');
    };

    body.replaceChildren(h('section.card.qb-card',
      h('p.qb-deg', h('b', `${Math.round(bearing)}°`), ' ', dirName(bearing)),
      h('p.small.muted.center', t('qb.from', { place: pl.name }), ' · ', t('qb.km', { n: Math.round(km).toLocaleString('en-IN') })),
      h('div.qb-wrap', dial), status, h('div.center', start)), picker);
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
