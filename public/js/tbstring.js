// The tasbeeh of beads on a string (pages/tasbeeh.js): the beads lie on a cord across the screen, with a free piece in the
// middle. A tap or a swipe to the right moves one bead over (a count), a swipe to the left moves the last one back.
// The beads are drawn for this site (img/tasbeeh/string: four faces of each kind side by side) and painted on a canvas.
import { h, icon } from './ui.js';
import { tbIcon } from './tbbeads.js';

export const STRING_BEADS = ['wood', 'jade', 'howlite', 'turquoise', 'lapis', 'amethyst', 'crystal', 'pearl', 'amber', 'aqeeq', 'tiger', 'rose', 'onyx'];
const DIR = '/img/tasbeeh/string/', FACE = 224;
export const stringImg = k => `${DIR}${k}-t.webp`;

const pics = new Map();                                                          // address -> the picture, once
const pic = src => { if (!pics.has(src)) { const i = new Image(); i.decoding = 'async'; i.src = src; pics.set(src, i.decode().then(() => i, () => { pics.delete(src); return null; })); } return pics.get(src); };

/** Where the beads lie, along the cord. at: beads moved so far (3.4 = the fourth is on its way); from, to: the ends of the
 *  free piece; d: one bead; end: the length of the cord. Returns [number of the bead, place], left to right.
 *  The bead on its way pushes those that were moved before it, as on a real string, and the next ones follow it. */
export function beadPlaces(at, from, to, d, end) {
  const n = Math.floor(at), f = at - n, p = from + (to - from) * f, push = Math.max(0, p - (to - d)), out = [], late = Math.max(0, f - 0.25) / 0.75;
  for (let i = 1; from - i * d + late * d > -d; i++) out.unshift([n + i, from - i * d + late * d]);
  out.push([n, p]);
  for (let i = 0; to + i * d + push < end + d; i++) out.push([n - 1 - i, to + i * d + push]);
  return out;
}

function cord() {
  const cv = h('canvas.tbs-cord', { 'aria-hidden': 'true' }), g = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion:reduce)');
  let img = null, kind = '', goal = 0, at = 0, raf = 0, last = 0, W = 0, H = 0, table = [];
  // the cord hangs in one long curve, up to the right; table: length along it -> x
  const y = x => { const u = 1 - x / W; return H / 2 + Math.min(W, 760) * 0.119 * (u * u - 0.5); };
  function measure() { table = [0]; for (let x = 1; x <= W + 200; x++) table.push(table[x - 1] + Math.hypot(1, y(x) - y(x - 1))); }
  const xAt = s => { if (s <= 0) return s; let a = 0, b = table.length - 1; if (s >= table[b]) return b; while (b - a > 1) { const m = (a + b) >> 1; if (table[m] <= s) a = m; else b = m; } return a + (s - table[a]) / (table[b] - table[a]); };
  const size = () => { const d = Math.min(76, Math.max(38, W * 0.0985)), gap = Math.min(330, W * 0.43), mid = W * 0.545; return { d, from: table[Math.round(mid - gap / 2)], to: table[Math.round(mid + gap / 2)] }; };
  function paint() {
    const w = cv.clientWidth, t = cv.clientHeight; if (!w || !t) return;
    const k = Math.min(3, window.devicePixelRatio || 1);
    if (w !== W || t !== H || cv.width !== Math.round(w * k)) { W = w; H = t; cv.width = Math.round(w * k); cv.height = Math.round(t * k); measure(); }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.lineCap = 'round';
    for (const [c, wd, dy] of [['rgba(0,0,0,.45)', 4, 2.5], ['#d9d6cc', 2.6, 0], ['#ffffff', 1.1, -0.5]]) { g.strokeStyle = c; g.lineWidth = wd; g.beginPath(); for (let x = -4; x <= W + 4; x += 6) g.lineTo(x, y(x) + dy); g.stroke(); }
    if (!img) return;
    const { d, from, to } = size(), r = d * 0.5 / 0.936;                           // the ball fills 0.936 of its picture
    for (const [n, s] of beadPlaces(at, from, to, d, table[W] || W)) {
      const x = xAt(s), v = ((n % 4) + 4) % 4; if (x < -d || x > W + d) continue;
      g.save(); g.translate(x, y(x)); g.rotate(Math.atan2(y(x + 1) - y(x - 1), 2));
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(1, d * 0.07, d * 0.49, d * 0.48, 0, 0, 7); g.fill();
      g.drawImage(img, v * FACE, 0, FACE, FACE, -r, -r, 2 * r, 2 * r); g.restore();
    }
    cv.dataset.beads = kind; cv.dataset.at = at.toFixed(2);
  }
  const step = now => {
    const dt = Math.min(48, Math.max(0, now - last)); last = now;
    at += (goal - at) * (1 - Math.exp(-dt / 62)); if (Math.abs(goal - at) < 0.004) at = goal;
    paint(); raf = at === goal ? 0 : requestAnimationFrame(step);
  };
  new ResizeObserver(paint).observe(cv);
  const run = () => { if (still.matches) { at = goal; paint(); } else if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
  return { el: cv, async set(k) { kind = k; const i = await pic(`${DIR}${k}.webp`); if (kind !== k || !i) return; img = i; paint(); },
    move(n) { goal += n; if (Math.abs(goal - at) > 3) at = goal - 3 * Math.sign(goal - at); run(); },           // very fast counting: never more than three behind
    /** the finger holds the bead: f is how far it has been drawn, -1 to 1 of the free piece; let go: null */
    hold(f) { if (f == null) { run(); return; } if (raf) { cancelAnimationFrame(raf); raf = 0; } at = goal + Math.max(-0.97, Math.min(0.97, f)); paint(); },
    gap: () => (W ? xAt(size().to) - xAt(size().from) : 160) };
}

/** o: { bead, sound, phrases: [[key, arabic, name]], text: {…}, on: { count, back1, reset, bead, phrase, sound, target, settings, stats, dua, history, back } } */
export function stringStage(o) {
  const x = o.text, line = cord(), num = h('span.tb-num', { 'aria-live': 'polite' }), loop = h('p.tbs-loop'), of = h('span'), day = h('p.tbs-day');
  const ar = h('p.tb-ar', { lang: 'ar', dir: 'rtl' }), name = h('b'), mean = h('small');
  const round = (k, label, f, extra = {}) => h('button.tbs-ic', { type: 'button', 'data-tb': k, onclick: f, ...extra }, h('i', tbIcon(k === 'sound' ? 'bell' : k)), h('span', label));
  const btn = h('button.tb-btn', { type: 'button', 'aria-label': x.tap });
  // tap = one more; a swipe: to the right one more, to the left the last one back. The bead goes with the finger.
  let x0 = null, y0 = 0, drawn = false, eat = false;
  btn.onpointerdown = e => { if (e.button) return; x0 = e.clientX; y0 = e.clientY; drawn = false; eat = false; };
  btn.onpointermove = e => { if (x0 == null) return; const dx = e.clientX - x0; if (!drawn && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(e.clientY - y0)) { drawn = true; try { btn.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } } if (drawn) line.hold(dx < 0 && !o.on.canBack() ? Math.max(-0.06, dx / line.gap()) : dx / line.gap()); };
  const up = done => e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (!drawn) return; eat = true; setTimeout(() => { eat = false; }, 60); if (done && dx > 34) o.on.count(); else if (done && dx < -34) o.on.back1(); else line.hold(null); };
  btn.onkeydown = e => { if (e.key === 'ArrowRight') o.on.count(); else if (e.key === 'ArrowLeft') o.on.back1(); else return; e.preventDefault(); };
  btn.onpointerup = up(true); btn.onpointercancel = up(false); btn.onclick = () => { if (eat) { eat = false; return; } o.on.count(); };
  const picks = STRING_BEADS.map(k => h('button.tbs-bead', { type: 'button', 'data-bead': k, 'aria-label': x.beads[k], title: x.beads[k], 'aria-pressed': String(k === o.bead), onclick: () => { el.bead(k); o.on.bead(k); } }, h('img', { src: stringImg(k), alt: '', width: 132, height: 132, decoding: 'async' })));
  const words = o.phrases.map(([k, a, n]) => h('button.tbs-dhikr', { type: 'button', 'data-k': k, onclick: () => o.on.phrase(k) }, h('span', { lang: 'ar', dir: 'rtl' }, a), h('small', n)));
  const snd = round('sound', x.sound, () => o.on.sound(), { 'aria-pressed': String(o.sound) }); 
  const el = h('section.tb-stage.tbs', btn,
    h('div.tbs-side.l', h('button.tbs-back', { type: 'button', 'aria-label': x.back, onclick: o.on.back }, h('i', tbIcon('back'))), snd, round('reset', x.reset, o.on.reset)),
    h('div.tbs-side.r', h('button.tbs-gear', { type: 'button', 'aria-label': x.settings, title: x.settings, onclick: o.on.settings }, h('i', tbIcon('gear'))), round('stats', x.stats, o.on.stats), round('history', x.history, o.on.history)),
    h('h1.sr-only', x.title), loop, num, h('button.tbs-of', { type: 'button', 'aria-label': x.target, title: x.target, onclick: o.on.target }, of, icon('edit')), line.el,
    h('div.tbs-hint', h('p', x.hint), h('p', `(${x.hint2})`)), h('div.tbs-now', ar, name, mean, day),
    h('div.tbs-panel', h('i.tbs-grip'), h('div.tbs-ph', h('h2', x.start), h('button', { type: 'button', 'data-tb': 'dua', onclick: o.on.dua }, x.all)), h('div.tbs-words', { role: 'group', 'aria-label': x.start }, ...words), h('div.tbs-beads', { role: 'group', 'aria-label': x.choose }, ...picks)));
  line.set(o.bead);
  el.bead = k => { picks.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bead === k))); line.set(k); };
  /** count: all beads since the last reset; within a target they are shown loop by loop: 33 of 33, then 1 of 33 in the next */
  el.show = (count, target, total, ph) => {
    const n = target && count ? (count - 1) % target + 1 : count; num.textContent = String(n); num.dataset.len = String(n).length; of.textContent = target ? '/ ' + target : x.free;
    loop.textContent = x.loop(target && count ? Math.floor((count - 1) / target) + 1 : 1); loop.hidden = !target; day.textContent = total; ar.textContent = ph[1]; name.textContent = ph[2]; mean.textContent = ph[3];
    words.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === ph[0])));
  };
  el.next = (n = 1) => { line.move(n); num.classList.remove('hit'); void num.offsetWidth; num.classList.add('hit'); };
  el.sound = on => snd.setAttribute('aria-pressed', String(on));
  el.reveal = () => { for (const b of [el.querySelector('.tbs-dhikr[aria-pressed=true]'), el.querySelector('.tbs-bead[aria-pressed=true]')]) if (b) { const a = b.getBoundingClientRect(), c = b.parentElement.getBoundingClientRect(); b.parentElement.scrollBy(a.left - c.left - (c.width - a.width) / 2, 0); } };
  return el;
}
