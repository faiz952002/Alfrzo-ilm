// /zakat: the zakat calculator, after the owner's picture (img/zakat): what you own in four rows, the price for the nisab,
// weights, money owed and debts in a part that opens, the zakat due. Everything stays on the page: nothing is sent or kept
// on the device. The arithmetic: js/zakat.js.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, modal } from '../ui.js';
import { S } from '../store.js';
import { zakat, NISAB_G, RATE } from '../zakat.js';
import { langChip, takeReopen } from '../langsheet.js';

const DIR = '/img/zakat/';
const svg = (box, body, cls) => { const d = h('div'); d.innerHTML = `<svg viewBox="${box}" class="${cls}" preserveAspectRatio="none" aria-hidden="true" focusable="false">${body}</svg>`; return d.firstChild; };
const IC = {
  back: '<path d="M20.500 12H4M11 4.500 3.500 12l7.500 7.500" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
  coins: '<g fill="none" stroke="#fff" stroke-width="2"><ellipse cx="13" cy="7" rx="8" ry="3.200" fill="#fff"/><path d="M5 9.500c0 4.400 16 4.400 16 0M4 14c0 4.400 16 4.400 16 0M5.500 18.500c0 4.400 16 4.400 16 0" stroke-width="2.600"/></g>',
  heart: '<path fill="currentColor" d="M20.500 13.600c-3.700-2.900-6.300-5-6.300-7.700 0-2 1.500-3.400 3.300-3.400 1.200 0 2.300.6 3 1.700.7-1.100 1.800-1.700 3-1.700 1.800 0 3.300 1.400 3.300 3.400 0 2.700-2.600 4.800-6.300 7.700zM2.200 16.600l4.300-.7v10.300l-4.300.9zM7.700 16.200c2.500-1.200 5-1.100 7 .3l5 .1c1.600.1 1.700 2.300.1 2.500l-5.300.4c-.7.100-.7 1 0 1.100l5.900.1 6.600-4c1.500-.8 2.800.9 1.600 2.100-2.900 2.900-6 5.300-9.300 6.900-1.100.5-2.200.6-3.400.4l-8.200-1.300z"/>',
  calc: '<path fill="currentColor" fill-rule="evenodd" d="M6 1.500h12A2.500 2.500 0 0 1 20.500 4v16a2.500 2.500 0 0 1-2.500 2.500H6A2.500 2.500 0 0 1 3.500 20V4A2.500 2.500 0 0 1 6 1.500zM6.500 5v4h11V5zm0 6.500v2.400h2.600v-2.400zm4.200 0v2.400h2.600v-2.400zm4.200 0v2.400h2.600v-2.400zm-8.400 4.600v2.400h2.600v-2.400zm4.200 0v2.400h2.600v-2.400zm4.200 0v2.400h2.600v-2.400z"/>',
  reset: '<path d="M20 9.200A8.600 8.600 0 0 0 4.300 8M4 14.800A8.600 8.600 0 0 0 19.700 16" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/><path d="M3.600 3.400v5.200h5.200M20.400 20.600v-5.200h-5.200" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
};
const PILL = 'M1,56 C11,51 17,45 21,34 C25,15 35,4 54,2 H296 C315,4 325,15 329,34 C333,45 339,51 349,56 C339,61 333,67 329,78 C325,97 315,108 296,110 H54 C35,108 25,97 21,78 C17,67 11,61 1,56 Z';
const LINE = 'M12,56 C20,52 25,46 28,36 C32,19 40,10 56,8 H294 C310,10 318,19 322,36 C325,46 330,52 338,56 C330,60 325,66 322,76 C318,93 310,102 294,104 H56 C40,102 32,93 28,76 C25,66 20,60 12,56 Z';
const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n || 0);

const KEYS = ['cash', 'metal', 'business', 'other', 'owed', 'debts', 'goldG', 'goldPrice', 'silverG', 'silverPrice'];
let v = { basis: 'silver' }, open = false;                                       // kept while the app is open: another language does not empty the page

export default async function zakatPage(view, ctx) {
  ctx.setTitle(t('zk.title'), t('zk.intro'));
  const F = {}, num = k => { const x = Number(v[k]); return Number.isFinite(x) && x > 0 ? x : 0; };
  let shown = KEYS.some(k => v[k]);
  const input = (k, unit, label) => (F[k] = h('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', name: k, placeholder: '0', value: v[k] || '', 'aria-label': label, oninput: e => { v[k] = e.target.value; shown = true; typed(k); calc(); } }), h('span.zk-in', F[k], h('i', unit)));
  const row = (k, img) => h('label.zk-asset', h('img', { src: `${DIR}${img}.webp`, alt: '', width: 480, height: 181, decoding: 'async' }), h('span.zk-tx', h('b', t(`zk.a.${k}`)), h('small', t(`zk.a.${k}D`))), input(k, '₹', t(`zk.a.${k}`)));
  const field = (k, unit) => h('label.zk-f', h('span', t('zk.f.' + k)), input(k, unit, t('zk.f.' + k)));

  // gold and silver: the value as one number, or worked out from weight and price; the last one typed counts
  function typed(k) {
    if (k === 'metal') { for (const w of ['goldG', 'silverG']) { v[w] = ''; F[w].value = ''; } }
    else if (/^(gold|silver)/.test(k) && (num('goldG') || num('silverG'))) { v.metal = ''; F.metal.value = Math.round((num('goldG') * num('goldPrice') + num('silverG') * num('silverPrice')) * 100) / 100 || ''; }
    else if (/G$/.test(k) && !num('metal')) F.metal.value = '';
  }

  const pillNo = h('b.zk-sum'), result = h('section.zk-res', { 'aria-live': 'polite' });
  function calc() {
    const r = zakat(v), wait = r.missing.length || r.nisab == null, any = r.assets > 0 || r.missing.length;
    const text = any && wait ? '₹ ?' : money(r.amount).replace('₹', '₹ '); pillNo.textContent = text; pillNo.dataset.len = String(Math.min(14, text.length)); due.classList.toggle('on', r.due);
    result.hidden = !shown; const g = t('zk.' + r.basis);
    result.replaceChildren(...[...[['zk.r.assets', r.assets], ['zk.f.debts', -(r.assets - r.net) || 0], ['zk.r.net', r.net]].map(([k, n]) => h('p.zk-row', h('span', t(k)), h('b', money(n)))),
      h('p.zk-row', h('span', t('zk.r.nisab', { g: NISAB_G[r.basis], m: g })), h('b', r.nisab == null ? t('zk.r.needPrice', { m: g }) : money(r.nisab))),
      r.missing.length ? h('p.zk-say.warn', icon('info'), h('span', r.missing.map(m => t('zk.r.needPrice', { m: t('zk.' + m) })).join(' · '))) :
      r.nisab == null ? h('p.zk-say.warn', icon('info'), h('span', t('zk.r.why'))) :
      r.due ? h('p.zk-say.ok', icon('check'), h('span', t('zk.r.due', { p: RATE * 100 }), ' ', h('b', money(r.amount)))) : r.assets ? h('p.zk-say', icon('info'), h('span', t('zk.r.below'))) : null].filter(Boolean));
    return r;
  }

  // the price that decides the nisab stands in the open row, the other one with the weights
  const priceSlot = h('span.zk-slot'), otherSlot = h('span.zk-slot'), priceName = h('small');
  const prices = { silver: input('silverPrice', '₹/' + t('zk.g'), t('zk.f.silverPrice')), gold: input('goldPrice', '₹/' + t('zk.g'), t('zk.f.goldPrice')) }, otherName = h('span');
  const place = () => { const a = v.basis === 'gold' ? 'gold' : 'silver', b = a === 'gold' ? 'silver' : 'gold'; priceSlot.replaceChildren(prices[a]); otherSlot.replaceChildren(prices[b]); priceName.textContent = t(`zk.f.${a}Price`); otherName.textContent = t(`zk.f.${b}Price`); };
  const basis = h('select', { name: 'basis', onchange: e => { v.basis = e.target.value; place(); calc(); } }, ...['silver', 'gold'].map(k => h('option', { value: k, selected: v.basis === k }, t('zk.b.' + k))));
  const panel = h('div.zk-panel', { id: 'zk-panel', hidden: !open }, field('goldG', t('zk.g')), h('label.zk-f', otherName, otherSlot), field('silverG', t('zk.g')), field('owed', '₹'), field('debts', '₹'), h('label.zk-f', h('span', t('zk.basis')), basis), h('p.zk-small', t('zk.basisD')));
  const more = h('button.zk-more', { type: 'button', 'aria-expanded': String(open), 'aria-controls': 'zk-panel', onclick: () => { open = panel.hidden; panel.hidden = !open; more.setAttribute('aria-expanded', String(open)); } }, h('span', t('zk.more')), icon('chev'));

  const due = h('div.zk-duebar', h('img', { src: DIR + 'coins.webp', alt: '', width: 760, height: 361, decoding: 'async' }), h('i.zk-sep'), h('div.zk-duet', h('h2', t('zk.dueT')), h('p', t('zk.dueD', { p: RATE * 100 }))),
    h('div.zk-pill', svg('0 0 350 112', `<defs><linearGradient id="zkp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f7a0a"/><stop offset=".45" stop-color="#046106"/><stop offset="1" stop-color="#014508"/></linearGradient><linearGradient id="zkg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8e6a6"/><stop offset=".5" stop-color="#d3a63c"/><stop offset="1" stop-color="#f3d98b"/></linearGradient></defs><path d="${PILL}" fill="url(#zkp)" stroke="url(#zkg)" stroke-width="3"/><path d="${LINE}" fill="none" stroke="#e9cf7f" stroke-width="1.600" opacity=".85"/>`, 'zk-psvg'), pillNo));

  function info() {
    return modal((el, close) => { el.classList.add('qn-sheet'); el.dataset.sheet = 'zkinfo'; el.append(h('div.qn-shead', h('h2', icon('info'), t('zk.info')), h('div.qn-sbtns', langChip(close, 'zkinfo'), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x')))),
      h('p', t('zk.intro')), h('p', t('zk.note')), h('p', t('zk.basisD')), h('p', t('zk.notCount')), h('p.muted.small', t('zk.private')), h('a.btn.gold', { href: '/ask', onclick: close }, icon('help'), t('zk.ask'))); });
  }
  const calculate = () => {
    shown = true; const r = calc();
    const need = r.missing[0] ? F[r.missing[0] + 'Price'] : r.nisab == null ? F[r.basis + 'Price'] : null;
    if (need) { if (need.closest('.zk-panel')?.hidden) more.click(); need.focus({ preventScroll: true }); need.closest('.zk-in').scrollIntoView({ block: 'center', behavior: 'smooth' }); need.closest('.zk-in').classList.add('need'); setTimeout(() => need.closest('.zk-in').classList.remove('need'), 1800); return; }
    due.scrollIntoView({ block: 'center', behavior: 'smooth' }); due.classList.remove('pop'); void due.offsetWidth; due.classList.add('pop');
  };
  const reset = () => { v = { basis: 'silver' }; basis.value = 'silver'; Object.values(F).forEach(i => { i.value = ''; }); shown = false; place(); calc(); };

  view.append(h('form.zk', { autocomplete: 'off', onsubmit: e => { e.preventDefault(); calculate(); } },
    h('div.zk-hero', h('img', { src: DIR + 'scene-s.webp', srcset: `${DIR}scene-s.webp 1200w, ${DIR}scene.webp 2200w`, sizes: '(max-width:920px) 100vw, 900px', alt: '', width: 1200, height: 641, decoding: 'async', fetchpriority: 'high' }),
      h('button.zk-rnd.zk-back', { type: 'button', 'aria-label': t('back'), onclick: () => (history.length > 1 ? history.back() : S.go('/')) }, svg('0 0 24 24', IC.back, '')),
      h('button.zk-rnd.zk-inf', { type: 'button', 'aria-label': t('zk.info'), title: t('zk.info'), onclick: info }, icon('info')),
      h('div.zk-arch', h('h1', t('zk.h')), h('i.zk-orn'), h('p', h('span', t('zk.sub1')), h('span', t('zk.sub2'))))),
    h('section.zk-card.zk-assets', h('div.zk-tab', h('i', svg('0 0 26 24', IC.coins, '')), h('h2', t('zk.tab')), svg('0 0 66 60', '<path d="M0,0 C20,0 27,13 34,30 C41,47 49,60 66,60 L66,62 H0 Z" fill="#faf8f4"/>', 'zk-curve')),
      row('cash', 'cash'), row('metal', 'gold'), row('business', 'stock'), row('other', 'house')),
    h('section.zk-card.zk-nisab', h('label.zk-asset', h('i.zk-disc', icon('scales')), h('span.zk-tx', h('b', t('zk.nisab')), priceName), priceSlot), h('p.zk-small', t('zk.notCount')), more, panel),
    due, result,
    h('section.zk-about', h('i.zk-disc', svg('0 0 30 29', IC.heart, '')), h('i.zk-sep'), h('div', h('h2', t('zk.aboutT')), h('p', t('zk.aboutD'))), h('img', { src: DIR + 'dusk.webp', alt: '', width: 1100, height: 324, loading: 'lazy', decoding: 'async' })),
    h('div.zk-btns', h('img.l', { src: DIR + 'flowers-left.webp', alt: '', loading: 'lazy', decoding: 'async' }), h('button.zk-go', { type: 'submit' }, svg('0 0 24 24', IC.calc, ''), t('zk.calc')), h('button.zk-clear', { type: 'button', onclick: reset }, svg('0 0 24 24', IC.reset, ''), t('zk.reset')), h('img.r', { src: DIR + 'flowers-right.webp', alt: '', loading: 'lazy', decoding: 'async' }))),
  h('div.notice.zk-note', icon('help'), h('div', t('zk.note'), ' ', h('a', { href: '/ask' }, t('zk.ask')))),
  h('p.small.muted.center', t('zk.private')));
  if (num('goldG') || num('silverG')) typed('goldG');
  place(); calc(); if (takeReopen() === 'zkinfo') info();
}
