// The tasbeeh of beads (pages/tasbeeh.js): sixteen beads on a string around the count, in a garden or before a mosque.
// The scene is a picture (img/tasbeeh); the panels are drawn here, the beads on a canvas so that they can move on by one
// with every count. All measures are those of the owner's design, 1024 wide and 1536 high (--u in app.css is one of them).
import { h } from './ui.js';

export const SCENES = ['garden', 'masjid'];
export const BEADS = ['marble', 'onyx', 'mahogany', 'golden', 'ivory', 'black'];
const DIR = '/img/tasbeeh/';
export const beadImg = k => `${DIR}bead-${k}.webp`;
const ringImg = k => (k === 'marble' ? `${DIR}bead-ring.webp` : beadImg(k));      // the marble bead of the string is the plain one

// where the beads lie (their centres), clockwise from the top
const LEFT = [[511, 585], [405, 607], [322, 663], [271, 743], [251, 838], [271, 930], [319, 1009], [400, 1061], [511, 1076]];
const PLACES = [...LEFT.slice(1, -1).map(([x, y]) => [1022 - x, y]), LEFT[8], ...LEFT.slice(1, -1).reverse()];
PLACES.unshift(LEFT[0]);
const X0 = 190, Y0 = 524, W = 644, H = 610, TURN = 190;                           // the canvas within the design; one move takes 190 ms

const svg = (box, body, cls = '') => { const d = h('div'); d.innerHTML = `<svg viewBox="${box}" class="${cls}" aria-hidden="true" focusable="false">${body}</svg>`; return d.firstChild; };
const GOLD = '<stop offset="0" stop-color="#fff0b8"/><stop offset=".3" stop-color="#e6b849"/><stop offset=".65" stop-color="#f7d77c"/><stop offset="1" stop-color="#c78a1c"/>';
const HEAD = 'M352,152 H812 C828,152 836,160 845,172 C864,176 876,194 876,216 C876,238 864,258 845,264 C837,274 828,280 812,280 H222 C206,280 196,272 188,262 C166,258 151,238 151,213 C151,186 168,166 191,160 C196,142 208,130 226,130 H300 C324,130 340,138 352,152 Z';
const OUT = 'M511,643 C505,664 494,678 478,691 C464,703 448,712 430,716 C405,716 385,726 372,740 C360,754 354,770 354,790 V1006 H668 V790 C668,770 662,754 650,740 C637,726 617,716 592,716 C574,712 558,703 544,691 C528,678 517,664 511,643 Z';
const IN = 'M511,684 C504,702 494,716 480,727 C470,736 458,742 444,745 C420,744 403,753 393,768 C385,780 384,795 383,812 C378,820 372,826 364,832 V1006 H658 V832 C650,826 644,820 639,812 C638,795 637,780 629,768 C619,753 602,744 578,745 C564,742 552,736 542,727 C528,716 518,702 511,684 Z';
const star = (x, y, r) => `<path d="M${x},${y - r} Q${x + r * 0.18},${y - r * 0.18} ${x + r},${y} Q${x + r * 0.18},${y + r * 0.18} ${x},${y + r} Q${x - r * 0.18},${y + r * 0.18} ${x - r},${y} Q${x - r * 0.18},${y - r * 0.18} ${x},${y - r} Z"/>`;
const BAND = [[497, 693, 5], [478, 710, 8], [456, 724, 5], [433, 731, 8], [409, 735, 5], [389, 748, 8], [376, 766, 5], [369, 787, 7], [368, 808, 4]];
const MOSQUE = 'M438,759 Q511,754 584,759 L584,760 H438 Z M479,758 V738 H477 L481,726 L485,738 H483 V758 Z M539,758 V738 H537 L541,726 L545,738 H543 V758 Z M462,758 V747 Q462,742 466,740 L467,734 L468,740 Q472,742 472,747 V758 Z M550,758 V747 Q550,742 554,740 L555,734 L556,740 Q560,742 560,747 V758 Z M487,758 V748 H495 V744 Q493,738 497,732 Q502,725 510,722 L511,711 L512,722 Q520,725 525,732 Q529,738 527,744 V748 H535 V758 Z';
const headSvg = () => svg('140 120 748 172', `<defs><linearGradient id="tbg" x1="0" y1="0" x2="0" y2="1">${GOLD}</linearGradient><linearGradient id="tbh" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#06522b"/><stop offset=".5" stop-color="#034422"/><stop offset="1" stop-color="#02361b"/></linearGradient></defs><path d="${HEAD}" fill="url(#tbh)" stroke="url(#tbg)" stroke-width="4.5" stroke-linejoin="round"/>`, 'tbb-hsvg');
const archSvg = () => svg('340 630 342 390', `<defs><linearGradient id="tbg2" x1="0" y1="0" x2="1" y2="1">${GOLD}</linearGradient><linearGradient id="tba" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b6235"/><stop offset="1" stop-color="#03401f"/></linearGradient><linearGradient id="tbc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f6e8d0"/></linearGradient>
<linearGradient id="tbf" x1="0" y1="0" x2="0" y2="1"><stop offset=".78" stop-color="#fff"/><stop offset=".97" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="tbm" maskUnits="userSpaceOnUse" x="340" y="630" width="342" height="390"><rect x="340" y="630" width="342" height="390" fill="url(#tbf)"/></mask></defs>
<g mask="url(#tbm)"><path d="${OUT}" fill="url(#tba)" stroke="url(#tbg2)" stroke-width="5" stroke-linejoin="round"/><path d="${IN}" fill="url(#tbc)" stroke="url(#tbg2)" stroke-width="4" stroke-linejoin="round"/></g>
<g fill="#f3d27a">${star(511, 664, 9)}${BAND.map(([x, y, r]) => star(x, y, r) + star(1022 - x, y, r)).join('')}</g><path d="${MOSQUE}" fill="#0a4f2a"/>`, 'tbb-arch');

/** The small icons of the design (filled, not the line icons of the site). */
const IC = {
  gear: '<path fill-rule="evenodd" d="M10.2 1.6h3.6l.6 2.9 1.7.7 2.5-1.6 2.5 2.5-1.6 2.5.7 1.7 2.9.6v3.6l-2.9.6-.7 1.7 1.6 2.5-2.5 2.5-2.5-1.6-1.7.7-.6 2.9h-3.6l-.6-2.9-1.7-.7-2.5 1.6-2.5-2.5 1.6-2.5-.7-1.7-2.9-.6v-3.6l2.9-.6.7-1.7-1.6-2.5 2.5-2.5 2.5 1.6 1.7-.7zM12 8.6a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" transform="translate(0,-.6)"/>',
  style: '<path fill-rule="evenodd" d="M12 2C6 2 1.600 6.400 1.600 12S6 22 11.200 22c1.700 0 2.500-1 2.500-2.200 0-1.500-1.200-1.900-1.200-3.200 0-1.200 1-2 2.300-2h3c2.600 0 4.600-1.800 4.600-4.300C22.400 5.500 17.700 2 12 2zM6 13.400a1.600 1.600 0 1 1 0-3.200 1.600 1.600 0 0 1 0 3.200zM8.800 8.600a1.600 1.600 0 1 1 0-3.200 1.600 1.600 0 0 1 0 3.200zM14 7.800a1.600 1.600 0 1 1 0-3.200 1.600 1.600 0 0 1 0 3.200zM18.200 11a1.600 1.600 0 1 1 0-3.200 1.600 1.600 0 0 1 0 3.200z"/>',
  reset: '<path d="M18.600 15.700A7.700 7.700 0 1 1 17.300 6.800" fill="none" stroke="currentColor" stroke-width="3.200"/><path d="M21.800 2.200v8.300h-8.300z"/>',
  bell: '<path d="M12 1.800c-.9 0-1.500.6-1.500 1.500v.5C7.400 4.500 5.600 7 5.600 10.200c0 4.300-1 5.700-2.600 7-.6.500-.3 1.600.6 1.600h16.800c.9 0 1.200-1.100.6-1.600-1.600-1.300-2.600-2.700-2.600-7 0-3.200-1.800-5.700-4.900-6.400v-.5c0-.9-.6-1.500-1.500-1.500zM9.600 20.200a2.500 2.500 0 0 0 4.800 0z"/>',
  stats: '<rect x="2.600" y="11" width="4.800" height="11" rx="1"/><rect x="9.600" y="2.600" width="4.800" height="19.400" rx="1"/><rect x="16.600" y="8" width="4.800" height="14" rx="1"/>',
  dua: '<path fill-rule="evenodd" d="M1.500 3.400C5 2.200 8.600 2.500 11.300 4.300v16.900C8.600 19.500 5 19.200 1.500 20.300zM22.500 3.400C19 2.200 15.400 2.500 12.700 4.300v16.900c2.700-1.700 6.300-2 9.800-.9zM4 7v1.500c1.800-.4 3.600-.2 5 .5V7.500C7.600 6.800 5.800 6.600 4 7zm0 4v1.500c1.800-.4 3.600-.2 5 .5v-1.500c-1.400-.7-3.200-.9-5-.5zm0 4v1.500c1.800-.4 3.600-.2 5 .5v-1.500c-1.400-.7-3.200-.9-5-.5zM20 7v1.500c-1.800-.4-3.600-.2-5 .5V7.500c1.400-.7 3.200-.9 5-.5zm0 4v1.500c-1.800-.4-3.600-.2-5 .5v-1.500c1.400-.7 3.200-.9 5-.5zm0 4v1.500c-1.800-.4-3.600-.2-5 .5v-1.500c1.400-.7 3.200-.9 5-.5z"/>',
  history: '<circle cx="12" cy="12" r="9.300" fill="none" stroke="currentColor" stroke-width="2.400"/><path d="M12 6.300v6.200l4.200 2.200" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linejoin="round"/>',
  back: '<path d="M14.800 4.500 7.300 12l7.500 7.500" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="M5 12.800 9.800 17.500 19.200 7.200" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
};
export const tbIcon = k => svg('0 0 24 24', IC[k], 'tbb-ic');
const DOTS = Array.from({ length: 13 }, (_, i) => { const a = i / 13 * 2 * Math.PI; return `<circle cx="${(26 + 21 * Math.sin(a)).toFixed(1)}" cy="${(26 - 21 * Math.cos(a)).toFixed(1)}" r="4.6"/>`; }).join('');

const pics = new Map();                                                          // address -> the picture, once
const pic = src => { if (!pics.has(src)) { const i = new Image(); i.decoding = 'async'; i.src = src; pics.set(src, i.decode().then(() => i, () => { pics.delete(src); return null; })); } return pics.get(src); };

/** The string of beads on a canvas. set(kind): other beads; next(): it moves on by one bead. */
function beadString() {
  const cv = h('canvas.tbb-string', { 'aria-hidden': 'true' }), g = cv.getContext('2d'); let bead = null, gold = null, at = 1, raf = 0, from = 0, kind = '';
  const place = p => { const i = Math.floor(p), f = p - i, a = PLACES[i % 16], b = PLACES[(i + 1) % 16]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  function paint() {
    const w = cv.clientWidth; if (!w || !bead || !gold) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), px = Math.round(w * dpr), k = px / W;
    if (cv.width !== px) { cv.width = px; cv.height = Math.round(H * k); }
    g.setTransform(k, 0, 0, k, -X0 * k, -Y0 * k); g.clearRect(X0, Y0, W, H); g.imageSmoothingQuality = 'high';
    const c = PLACES.map((_, i) => place(i + at));
    g.fillStyle = 'rgba(20,24,16,.22)'; for (const [x, y] of c) { g.beginPath(); g.ellipse(x + 2, y + 7, 43, 42, 0, 0, 7); g.fill(); }
    for (const [x, y] of c) g.drawImage(bead, x - 44.5, y - 44.5, 89, 89);
    c.forEach(([x, y], i) => { const [x2, y2] = c[(i + 1) % 16], d = Math.hypot(x2 - x, y2 - y), wd = d - 67; g.save(); g.translate((x + x2) / 2, (y + y2) / 2); g.rotate(Math.atan2(y2 - y, x2 - x)); g.drawImage(gold, -wd / 2, -22, wd, 44); g.restore(); });
    cv.dataset.beads = kind;
  }
  const step = now => { const f = Math.min(1, Math.max(0, (now - from) / TURN));       // the first frame can carry a time from before the tap
     at = 1 - (1 - f) ** 3; paint(); raf = f < 1 ? requestAnimationFrame(step) : 0; };
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  new ResizeObserver(paint).observe(cv);
  return { el: cv, async set(k) { kind = k; const [b, r] = await Promise.all([pic(ringImg(k)), pic(DIR + 'gold.webp')]); if (kind !== k || !b || !r) return; bead = b; gold = r; paint(); },
    next() { if (still.matches) return; from = performance.now(); if (!raf) raf = requestAnimationFrame(step); } };
}

/** The stage. o: { scene, bead, sound, text: {…}, on: { count, reset, bead, sound, style, settings, stats, dua, history, back } } */
export function beadStage(o) {
  const x = o.text, string = beadString(), num = h('span.tb-num', { 'aria-live': 'polite' }), of = h('small.tb-of'), total = h('b.tbb-total');
  const press = (cls, k, label, f, extra = {}) => h('button.' + cls, { type: 'button', 'data-tb': k, onclick: f, ...extra }, tbIcon(k), h('span', label));
  const btn = h('button.tb-btn', { type: 'button', 'aria-label': x.tap, onclick: o.on.count });
  const picks = BEADS.map(k => h('button.tbb-bead', { type: 'button', 'data-bead': k, 'aria-pressed': String(k === o.bead), onclick: () => { el.bead(k); o.on.bead(k); } },
    h('img', { src: beadImg(k), alt: '', width: 96, height: 96, decoding: 'async' }), h('span', x.beads[k]), h('i.tbb-tick', tbIcon('check'))));
  const snd = press('tbb-pill', 'bell', x.sound, () => o.on.sound(), { 'aria-pressed': String(o.sound) }); snd.dataset.tb = 'sound';
  const el = h('section.tb-stage.tbb', { 'data-scene': o.scene },
    h('img.tbb-bg', { src: `${DIR}${o.scene}-s.webp`, srcset: `${DIR}${o.scene}-s.webp 1080w, ${DIR}${o.scene}.webp 1600w`, sizes: '(max-width:620px) 100vw, 600px', alt: '', width: 1080, height: 1620, decoding: 'async', fetchpriority: 'high' }),
    h('div.tbb-in',
      h('button.tbb-back', { type: 'button', 'aria-label': x.back, onclick: o.on.back }, tbIcon('back')),
      h('div.tbb-head', headSvg(), h('img', { src: DIR + 'bracelet.webp', alt: '', width: 507, height: 558, decoding: 'async' }), h('div.tbb-title', h('h1', x.title), h('p', x.sub)),
        h('button.tbb-gear', { type: 'button', 'aria-label': x.settings, title: x.settings, onclick: o.on.settings }, tbIcon('gear'))),
      h('div.tbb-pick', { role: 'group', 'aria-label': x.choose }, h('p.tbb-pt', svg('0 0 52 52', DOTS), x.choose), h('div.tbb-beads', ...picks)),
      h('img.tbb-tassel', { src: DIR + 'tassel.webp', alt: '', decoding: 'async' }), archSvg(), string.el,
      h('div.tbb-count', num, of), h('div.tbb-sum', h('i'), total, h('i')), btn,
      press('tbb-pill.tbb-style', 'style', x.style, o.on.style), press('tb-reset', 'reset', x.reset, o.on.reset), snd,
      h('div.tbb-tabs', press('tbb-tab', 'stats', x.stats, o.on.stats), press('tbb-tab', 'dua', x.dua, o.on.dua), press('tbb-tab', 'history', x.history, o.on.history))));
  snd.classList.add('tbb-sound'); string.set(o.bead);
  el.bead = k => { picks.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bead === k))); string.set(k); };
  el.show = (n, target, day) => { num.textContent = String(n); num.dataset.len = String(n).length; of.textContent = target ? '/ ' + target : ''; total.textContent = day; };
  el.next = () => { string.next(); num.classList.remove('hit'); void num.offsetWidth; num.classList.add('hit'); };
  el.sound = on => snd.setAttribute('aria-pressed', String(on));
  return el;
}

// ---- the sound of the beads: one bead slides on the string and meets the next; when the number is full, a soft bell
let ac = null;
const ready = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
// one knock of two beads: a very short noise and three tones that die away at once; every one is a little different
function knock(to, t0, loud, low) {
  const p = 1 + (Math.random() - 0.5) * 0.07, n = Math.round(ac.sampleRate * 0.012), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n / 6));
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 3200 * low * p; f.Q.value = 0.8; g.gain.value = loud * 0.9; s.connect(f).connect(g).connect(to); s.start(t0);
  for (const [hz, v, len] of [[1750, 0.5, 0.05], [2930, 0.32, 0.034], [4600, 0.16, 0.02]]) {
    const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = hz * low * p; e.gain.setValueAtTime(v * loud, t0); e.gain.exponentialRampToValueAtTime(0.0001, t0 + len); o.connect(e).connect(to); o.start(t0); o.stop(t0 + len + 0.01);
  }
}
function bell(to, t0, loud) {
  for (const [hz, v, len] of [[659.3, 0.34, 1.7], [1318.5, 0.2, 1.2], [1977.5, 0.1, 0.8], [2637, 0.05, 0.5]]) {
    const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = hz; e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(v * loud, t0 + 0.012); e.gain.exponentialRampToValueAtTime(0.0001, t0 + len); o.connect(e).connect(to); o.start(t0); o.stop(t0 + len + 0.02);
  }
}
/** scene: the mosque sounds a little deeper and with some echo; vol 0-100; full: the number is complete; deep: below 1 = deeper (wood). */
export function beadSound(scene, vol, full, deep = 1) {
  if (!(vol > 0)) return;
  try {
    ready(); const out = ac.createGain(), t0 = ac.currentTime + 0.002, hall = scene === 'masjid', low = hall ? 0.82 : deep; out.gain.value = 1.1 * (vol / 100) ** 1.4; out.connect(ac.destination);
    knock(out, t0, 0.55, low); knock(out, t0 + 0.045, 0.3, low * 1.06);
    if (hall) { const d = ac.createDelay(0.4), v = ac.createGain(), f = ac.createBiquadFilter(); d.delayTime.value = 0.085; v.gain.value = 0.26; f.type = 'lowpass'; f.frequency.value = 2400; out.connect(d).connect(f).connect(v); v.connect(d); v.connect(ac.destination); setTimeout(() => { try { v.disconnect(); d.disconnect(); out.disconnect(); } catch { /* gone */ } }, 2600); }
    if (full) bell(out, t0 + 0.08, 0.6);
  } catch { /* no audio */ }
}
