// The open book of the two readers (js/mushaf.js: the Quran, js/hadithbook.js: the hadith collections): it measures the
// book, puts two pages (or one) on the screen, turns them with the finger, the corners, the margins, the buttons and the
// arrow keys (js/pageturn.js), with the sound of paper (js/pagesound.js), in ten colours (js/mushaflook.js), seven sizes
// and full screen. What stands on a page is the reader's: it gives the words as part of the document (o.text) and drawn
// on a canvas (o.draw) for the leaf in the hand. Arabic books: the next page is on the left, odd pages are right pages.
import { t } from './i18n.js';
import { langChip, takeReopen } from './langsheet.js';
import './i18n.mushaf.js';
import { h, icon, modal, toast } from './ui.js';
import { drawLeaf, fold, path } from './pageturn.js';
import { THEMES, art, bookSvg, frameSvg, headSvg, svgUrl, themeOf } from './mushaflook.js';
import { setNight } from './night.js';
import { pageSound, setSound, setVolume, soundOn, volume } from './pagesound.js';

export const STEPS = [1, 1.15, 1.3, 1.5, 1.75, 2.1, 2.5];      // the size of the letters
export const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
export const px = v => `${Math.round(v * 1000) / 1000}px`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

const SHADE = [[0, 60, 38, 8, 0.36], [0.025, 60, 38, 8, 0.2], [0.07, 60, 38, 8, 0.07], [0.16, 255, 255, 255, 0.24], [0.34, 255, 255, 255, 0], [0.94, 60, 38, 8, 0], [1, 60, 38, 8, 0.12]];
const shades = th => SHADE.map(([k, r, g, b, a]) => [k, `rgba(${r},${g},${b},${th.dark && r === 255 ? a * 0.18 : a})`]);
let grain = null;   // the texture of the paper: a small tile of very faint grains
function paperGrain() {
  if (grain) return grain;
  const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'), d = x.createImageData(96, 96);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(); d.data[i] = 90; d.data[i + 1] = 62; d.data[i + 2] = 20; d.data[i + 3] = v < 0.5 ? v * 18 : 0; }
  x.putImageData(d, 0, 0); return (grain = { c, url: c.toDataURL('image/png') });
}
// the shape of the paper: its upper and lower edges bend down into the spine. side R: spine on the left
const edge = (W, H, dip, side) => {
  const x = v => Math.round((side === 'R' ? v : W - v) * 100) / 100, c = W * 0.012;
  return `M${x(0)} ${dip}C${x(W * 0.06)} ${dip * 0.45} ${x(W * 0.16)} 0 ${x(W * 0.34)} 0L${x(W - c)} 0Q${x(W)} 0 ${x(W)} ${c}L${x(W)} ${H - c}Q${x(W)} ${H} ${x(W - c)} ${H}L${x(W * 0.34)} ${H}C${x(W * 0.16)} ${H} ${x(W * 0.06)} ${H + dip * 0.45} ${x(0)} ${H + dip}Z`;
};
const outline = (W, H, dip) => {   // the same as points (u, y)
  const bz = (a, b, c, d, q) => a * (1 - q) ** 3 + 3 * b * q * (1 - q) ** 2 + 3 * c * q * q * (1 - q) + d * q ** 3, top = [], low = [];
  for (let i = 0; i <= 8; i++) { const q = i / 8, u = bz(0, W * 0.06, W * 0.16, W * 0.34, q); top.push([u, bz(dip, dip * 0.45, 0, 0, q)]); low.push([u, H + bz(dip, dip * 0.45, 0, 0, q)]); }
  return [...top, [W, 0], [W, H], ...low.reverse()];
};

// ---- parts both readers use ----
export const roundBtn = (cls, label, onclick, ...kids) => h('button' + cls, { type: 'button', 'aria-label': label, title: label, onclick }, ...kids);
export const smallBtn = (key, label, f, kid) => h('button.mq-fb', { type: 'button', 'data-fb': key, 'aria-label': label, title: label, onclick: f }, kid);
export const toolBtn = (key, ic, f, more = '') => h('button.mq-tool', { type: 'button', 'data-t': key, onclick: f, ...(more ? { 'aria-haspopup': 'dialog' } : {}) }, h('span.mq-ti', art(ic), more ? icon('chev', 'mq-dn') : null), h('span.mq-tl', t('mq.t.' + key)));
export const seg = (label, opts, cur, pick) => {
  const g = h('div.mq-seg', { role: 'group', 'aria-label': label }), paint = v => { for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  for (const [v, x] of opts) g.append(h('button', { type: 'button', 'data-v': v, onclick: () => { paint(v); pick(v); } }, x)); paint(cur); return g;
};
const headOf = (key, ic, title, close) => h('div.qn-shead', h('h2', ic, title), h('div.qn-sbtns', langChip(close, key), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x'))));
// the sound of paper: on or off and how loud, the same for both readers. sheet(close): the page's list of open popups
export function soundBtn(sheet) {
  const b = h('button.mq-sound', { type: 'button', 'aria-haspopup': 'dialog', 'aria-label': t('mq.sound'), title: t('mq.sound'), onclick: () => modal((el, close) => {
    sheet(close); el.classList.add('qn-sheet', 'mq-sheet'); el.dataset.sheet = 'sound';
    const n = h('b.mq-vn', { 'aria-hidden': 'true' }), bar = h('input', { type: 'range', min: 0, max: 100, step: 5, 'data-vol': 'bar', 'aria-label': t('mq.vol'), oninput: () => pick(+bar.value, false), onchange: () => pageSound() });
    const step = (d, label, sign) => h('button.mq-sz', { type: 'button', 'data-vol': sign, 'aria-label': label, onclick: () => pick(Math.max(0, Math.min(100, +bar.value + d))) }, sign);
    const less = step(-10, t('mq.quieter'), '−'), more = step(10, t('mq.louder'), '+'), sw = h('div');
    const show = () => { const on = soundOn(), v = on ? volume() : 0; bar.value = v; bar.setAttribute('aria-valuetext', `${v}%`); n.textContent = `${v}%`; less.disabled = !v; more.disabled = v === 100; sw.replaceChildren(seg(t('mq.sound'), [['on', t('mq.vOn')], ['off', t('mq.vOff')]], on ? 'on' : 'off', x => { setSound(x === 'on'); show(); pageSound(); })); paint(); };
    // while the finger moves the bar only the number changes; the page is heard when it is let go
    function pick(v, hear = true) { setVolume(v); show(); if (hear) pageSound(); }
    el.append(headOf('sound', icon('sound'), t('mq.sound'), close), sw, h('div.mq-szrow.mq-vol', less, h('label', h('span', t('mq.vol'), n), bar), more), h('p.small.muted', t('mq.volNote'))); show();
  }) });
  const paint = () => { const on = soundOn(); b.replaceChildren(icon(on ? 'sound' : 'soundoff')); b.dataset.on = String(on); };
  paint(); return b;
}

// o: { root, at: { p }, store, label, loading, font: { family, asc, desc }, where, fullBar, sample,
//      sheet(close), has(p), got(p), ensure([p]), names(p), no(p), text(p, side, g), mark(el), draw(x, p, side, tools), key(p, side), headH(g),
//      part(p), scrolls(), tap(el), turned(), shown(), dressed(dark), relaid(), noPage, ends: [first, last], quiet(), sizeNote(step) }
export function openBook(ctx, o) {
  const { root, at, where, fullBar } = o, saved = get(o.store, {}) || {};
  let step = int(saved.size, 0, STEPS.length - 1) ? saved.size : 0, theme = themeOf(saved.theme || 'cream'), light = themeOf(saved.light && saved.light !== 'black' ? saved.light : theme.id === 'black' ? 'cream' : theme.id).id;
  let view = ['two', 'one'].includes(saved.view) ? saved.view : null, full = false, ready = false, alive = true, G = null, turn = null, drag = null, raf = 0;
  const keep = () => set(o.store, { ...(get(o.store, {}) || {}), size: step, theme: theme.id, light, view });
  const els = new Map(), texs = new Map(), pics = {};
  root.style.setProperty('--mq-font', o.font.family);

  const under = h('div.mq-under'), slotL = h('div.mq-slot.l'), slotR = h('div.mq-slot.r'), leaf = h('canvas.mq-leaf', { hidden: true, 'aria-hidden': 'true' });
  const book = h('div.mq-book', { role: 'group', 'aria-label': o.label }, under, slotL, slotR, leaf), persp = h('div.mq-persp', book);
  const wait = h('div.mq-wait', { role: 'status' }, h('div.mq-spin'), h('span', o.loading));
  const stage = h('div.mq-stage', h('i.mq-deco.l', { 'aria-hidden': 'true' }), h('i.mq-deco.r', { 'aria-hidden': 'true' }), persp, wait);
  const seat = h('div', { hidden: true });

  // ---- sizes ----
  function measureBook() {
    const vw = full ? innerWidth : stage.clientWidth || innerWidth, tall = innerHeight;
    const two = view ? view === 'two' : !(full && vw < 700 && vw < tall), tilt = two && !full && !o.scrolls();
    const barH = full ? fullBar.offsetHeight || 60 : 0, room = full ? tall - barH - where.offsetHeight - 14 : vw < 700 ? 9999 : Math.max(430, tall * 0.74);
    let W, H;
    if (two) { W = Math.min((vw - (full ? 8 : 4)) / 2.16, full ? (room - 6) / 1.71 : room / 1.56, full ? 620 : 470); H = W * (vw < 700 && !full ? 1.62 : 1.6); } else {
      W = Math.min((vw - 10) / 1.06, 560); H = W * 1.6;
      if (full || room < 9999) { const most = room - W * 0.05 - 6; if (H > most) { H = Math.max(most, W * 1.45); if (H > most) { H = most; W = H / 1.45; } } else if (full) H = Math.min(most, W * 1.8); }
    }
    W = Math.floor(W); H = Math.round(H);
    const dip = two ? Math.round(W * 0.032) : 0, a = (14 * Math.PI) / 180, D = tilt ? Math.round(H * Math.sin(a) * 0.88 / 0.12) : 0;
    const shown = tilt ? H * Math.cos(a) * 0.88 : H, below = Math.round(W * (full ? (two ? 0.076 : 0.036) : two ? 0.15 : 0.105)) + dip, k = Math.min((window.devicePixelRatio || 1) * 1.5, W > 330 ? 2.5 : 3.2);
    return { W, H, two, tilt, dip, D, a, k, below, top: full ? 6 : 10, height: Math.round(shown + below + (full ? 6 : 10)), key: `${W}x${H}${two ? 't' : 'o'}` };
  }
  // the places on a page: g.f* frame, g.h* line of names, g.t* text
  function places(side) {
    const { W, H, two } = G, gut = W * (two ? 0.042 : 0.026), out = W * 0.024, b = W * 0.046, pad = W * 0.011, fx = side === 'R' ? gut : out, fw = W - gut - out, fy = W * 0.044, fh = H - fy - W * 0.03;
    const x = fx + b + pad, w = fw - 2 * (b + pad), hh = W * 0.062, ty = fy + b + hh + W * 0.006;
    return { b, fx, fy, fw, fh, x, w, hy: fy + b + pad * 0.5, hh, ty, th: fy + fh - b * 1.5 - W * 0.008 - ty, side };
  }

  // a page as part of the document: real text that can be tapped
  function pageEl(p, side) {
    const key = `${p}|${side}`; if (els.has(key)) return els.get(key);
    const g = places(side), { W, H, dip } = G, [a, b] = o.names(p);
    const el = h('div.mq-page.' + side.toLowerCase(), { 'data-p': p, style: `width:${px(W)};height:${px(H + dip)};clip-path:path('${edge(W, H, dip, side)}')` },
      h('div.mq-frame', { style: `left:${px(g.fx)};top:${px(g.fy)};width:${px(g.fw)};height:${px(g.fh)}` }),
      h('div.mq-names', { lang: 'ar', dir: 'rtl', style: `left:${px(g.x)};top:${px(g.hy)};width:${px(g.w)};height:${px(g.hh)};font-size:${px(g.hh * 0.6)};line-height:${px(g.hh)}` }, h('span', a), h('span', b)),
      o.text(p, side, g), h('div.mq-no', { style: `left:${px(g.fx)};width:${px(g.fw)};top:${px(g.fy + g.fh - g.b * 1.33)};height:${px(g.b * 1.3)};line-height:${px(g.b * 1.3)};font-size:${px(g.b * 0.86)}` }, o.no(p)));
    if (els.size > 14) for (const [k, e] of els) if (!e.isConnected) els.delete(k);
    els.set(key, el); o.mark(el); return el;
  }
  // the same page drawn on a canvas: the leaf in the hand
  function tex(p, side) {
    const top = els.get(`${p}|${side}`)?.querySelector('.mq-text')?.scrollTop || 0;
    const key = `${p}|${side}|${step}|${theme.id}|${G.key}|${o.key(p, side)}|${Math.round(top)}`; if (texs.has(key)) return texs.get(key);
    const { W, H, dip, k } = G, g = places(side), c = h('canvas', { width: Math.ceil(W * k), height: Math.ceil((H + dip) * k) }), x = c.getContext('2d'), { asc, desc } = o.font;
    x.scale(k, k); x.clip(new Path2D(edge(W, H, dip, side))); paper(x, side);
    if (pics.frame?.complete) x.drawImage(pics.frame, g.fx, g.fy, g.fw, g.fh);
    x.fillStyle = theme.ink; x.direction = 'rtl'; x.textBaseline = 'alphabetic';
    const base = (y, size, height) => y + (height - (asc + desc) * size) / 2 + asc * size, font = s => { x.font = `${s}px ${o.font.family}`; };
    const [a, b] = o.names(p); font(g.hh * 0.6); x.textAlign = 'right'; x.fillText(a, g.x + g.w, base(g.hy, g.hh * 0.6, g.hh)); x.textAlign = 'left'; x.fillText(b, g.x, base(g.hy, g.hh * 0.6, g.hh));
    x.direction = 'ltr'; x.textAlign = 'center'; font(g.b * 0.86); x.fillText(o.no(p), g.fx + g.fw / 2, base(g.fy + g.fh - g.b * 1.33, g.b * 0.86, g.b * 1.3)); x.direction = 'rtl';
    x.save(); x.beginPath(); x.rect(g.x - 2, g.ty, g.w + 4, g.th); x.clip(); o.draw(x, p, side, { g, top, base, font, theme, head: pics.head?.complete ? pics.head : null }); x.restore();
    if (texs.size > 7) texs.delete(texs.keys().next().value);
    texs.set(key, c); return c;
  }
  function paper(x, side) {
    const { W, H, dip } = G; x.fillStyle = theme.paper; x.fillRect(0, 0, W, H + dip);
    const gr = x.createLinearGradient(side === 'R' ? 0 : W, 0, side === 'R' ? W : 0, 0); for (const [k, c] of shades(theme)) gr.addColorStop(k, c);
    x.fillStyle = gr; x.fillRect(0, 0, W, H + dip); x.fillStyle = x.createPattern(paperGrain().c, 'repeat'); x.fillRect(0, 0, W, H + dip);
  }
  // one page at a time: the back of the sheet is empty, the letters of its front shine through
  function ghost(p) {
    const { W, H, dip, k } = G, c = h('canvas', { width: Math.ceil(W * k), height: Math.ceil((H + dip) * k) }), x = c.getContext('2d'), f = tex(p, 'L');
    x.save(); x.scale(k, k); x.clip(new Path2D(edge(W, H, dip, 'R'))); paper(x, 'R'); x.restore(); x.globalAlpha = 0.07; x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(f, 0, 0); return c;
  }

  // ---- pages on the screen ----
  const right = p => (p % 2 ? p : p - 1), pagesOf = p => (G.two ? [right(p), right(p) + 1] : [p]);
  const ensure = ps => o.ensure(ps.filter(p => o.has(p) && !o.got(p)));
  const put = (slot, p, side) => { const el = pageEl(p, side); if (slot.firstChild !== el) slot.replaceChildren(el); };
  function show() { const ps = pagesOf(at.p); if (G.two) { put(slotR, ps[0], 'R'); put(slotL, ps[1], 'L'); } else { slotR.replaceChildren(); put(slotL, ps[0], 'L'); } }
  const marks = () => { for (const e of [slotL.firstChild, slotR.firstChild]) if (e) o.mark(e); };
  const cover = () => { under.innerHTML = bookSvg(G.W, G.H, G.dip, theme, o.part(at.p), !G.two, !full); };
  function dress() {   // colours of the whole section, and the pictures for them
    const s = root.style, dark = theme.id === 'black'; root.dataset.th = theme.id; root.classList.toggle('dark', dark);
    for (const [k, v] of Object.entries({ paper: theme.paper, ink: theme.ink, stage: theme.stage, band: theme.band, pick: theme.pick, edge: theme.edge, leaf: theme.leaf, gold: theme.dark ? '#e9c869' : theme.band })) s.setProperty('--mq-' + k, v);
    o.dressed(dark);
  }
  function layout() {
    if (!alive) return;
    const n = measureBook(), key = () => `${n.key}|${theme.id}|${step}`; if (turn) end(false);
    const { W, H } = (G = n); texs.clear(); els.clear(); root.classList.toggle('one', !n.two); root.classList.toggle('tilt', n.tilt);
    if (ready) o.relaid?.();
    const w = n.two ? 2 * W : W; stage.style.height = px(n.height); persp.style.cssText = `width:${px(w)};height:${px(H)};bottom:${px(n.below)};perspective:${n.tilt ? px(n.D) : 'none'}`;
    book.style.setProperty('--w', px(W)); root.style.setProperty('--mq-w', px(W)); cover();
    leaf.width = Math.ceil(w * n.k); leaf.height = Math.ceil((H + 2 * W * 0.24) * n.k); leaf.style.cssText = `width:${px(w)};height:${px(H + 2 * W * 0.24)};top:${px(-W * 0.24)}`;
    if (!ready) return;
    const g = places('L'), frame = svgUrl(frameSvg(g.fw, g.fh, g.b, theme)), hh = o.headH(g), headU = svgUrl(headSvg(g.w, hh, theme));
    const gr = d => `linear-gradient(${d},${shades(theme).map(([k, c]) => `${c} ${k * 100}%`).join(',')})`;
    root.style.setProperty('--mq-frame', `url("${frame}")`); root.style.setProperty('--mq-headpic', `url("${headU}")`); root.style.setProperty('--mq-headh', px(hh)); root.style.setProperty('--mq-shr', gr('90deg')); root.style.setProperty('--mq-shl', gr('270deg')); root.style.setProperty('--mq-grain', `url("${paperGrain().url}")`);
    if (pics.key !== key()) { pics.key = key(); pics.frame = new Image(); pics.head = new Image(); pics.frame.src = frame; pics.head.src = headU; }
    show(); idle();
  }
  let idleT = 0;
  function idle() {   // the neighbours: loaded and drawn while nothing else happens, so that a page turns at once
    clearTimeout(idleT); if (!ready) return;
    const p = at.p, d = G.two ? 2 : 1, near = G.two ? [right(p), right(p) + 1, right(p) + 2, right(p) + 3, right(p) - 2, right(p) - 1] : [p, p + 1, p - 1];
    ensure([...near, right(p) + 2 * d, right(p) + 2 * d + 1]).then(() => {
      const jobs = near.filter(q => o.has(q) && o.got(q)).slice(0, G.two ? 6 : 2);
      const run = () => { if (!alive || turn || drag || p !== at.p || !jobs.length || !pics.frame?.complete) return; const q = jobs.shift(); tex(q, G.two ? (q % 2 ? 'R' : 'L') : 'L'); idleT = setTimeout(run, 60); };
      idleT = setTimeout(run, 350);
    }).catch(() => {});
  }

  // ---- turning ----
  const sound = (v, ms) => { if (!o.quiet()) pageSound(v, ms); };
  const target = d => { const q = G.two ? right(at.p) + 2 * d : at.p + d; return o.has(q) ? q : null; };
  function begin(d, to, yc) {
    const { W, H, k, two } = G, a = pagesOf(at.p), b = pagesOf(to); if ([...a, ...b].some(p => !o.got(p))) return null;
    if (turn) end(turn.sure);
    const R1 = [1 / k, 0, 0, 1 / k, 0, 0], L1 = [-1 / k, 0, 0, 1 / k, W, 0], T = { d, to, yc, W, H, outline: outline(W, H, G.dip), hinge: W, u: W, y: yc, from: W };
    if (two) {
      if (d > 0) { Object.assign(T, { sgn: -1, front: tex(a[1], 'L'), back: tex(b[0], 'R'), fm: L1, bm: R1 }); put(slotL, b[1], 'L'); } else { Object.assign(T, { sgn: 1, front: tex(a[0], 'R'), back: tex(b[1], 'L'), fm: R1, bm: L1 }); put(slotR, b[0], 'R'); }
    } else {
      const p = d > 0 ? a[0] : b[0]; Object.assign(T, { sgn: -1, front: tex(p, 'L'), back: ghost(p), fm: L1, bm: R1 }); if (d < 0) T.u = T.from = -W; put(slotL, d > 0 ? b[0] : a[0], 'L');
    }
    turn = T; leaf.hidden = false; paint(); return T;
  }
  function paint() {
    const T = turn, c = leaf.getContext('2d'), { k, W, H } = G; if (!T) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, leaf.width, leaf.height); c.setTransform(T.sgn * k, 0, 0, k, T.hinge * k, W * 0.24 * k);
    const f = fold(W, H, T.yc, T.u, T.y, W * 0.17); if (f) f.k = k;
    drawLeaf(c, T, f, theme.dark ? 0.5 : 0.32);
  }
  function end(done) {
    const T = turn; if (!T) return; turn = null; cancelAnimationFrame(raf);
    if (done) at.p = T.to; show(); leaf.hidden = true; cover();
    if (done) T.then?.(); idle();
  }
  // lets the leaf fall to one side; done: the page is turned
  function fall(done, ms) {
    const T = turn, u0 = T.u, y0 = T.y, u1 = done ? -T.from : T.from, t0 = performance.now(); T.sure = done;
    const tick = n => { if (turn !== T) return; const q = Math.min(1, (n - t0) / ms), e = 1 - (1 - q) ** 3; T.u = u0 + (u1 - u0) * e; T.y = y0 + (T.yc - y0) * e; paint(); if (q < 1) raf = requestAnimationFrame(tick); else end(done); };
    raf = requestAnimationFrame(tick);
  }
  function play(ms = 820) {
    const T = turn, t0 = performance.now(); T.sure = true;
    const tick = n => { if (turn !== T) return; const q = Math.min(1, (n - t0) / ms), e = q < 0.5 ? 2 * q * q : 1 - (2 - 2 * q) ** 2 / 2; [T.u, T.y] = path(T.W, T.H, T.yc, T.from > 0 ? e : 1 - e); paint(); if (q < 1) raf = requestAnimationFrame(tick); else end(true); };
    raf = requestAnimationFrame(tick);
  }
  let busy = 0;
  async function turnTo(p, then, silent = false) {   // to any page: one leaf, in the right direction
    const my = ++busy; if (turn) end(turn.sure);
    if (pagesOf(p)[0] === pagesOf(at.p)[0]) { then?.(); return; }
    try { await ensure(pagesOf(p)); } catch { toast(o.noPage, true); return; }
    if (!alive || my !== busy) return; if (!silent) sound(1);
    const T = calm() || document.hidden ? null : begin(p > at.p ? 1 : -1, p, G.H); if (!T) { at.p = p; show(); idle(); then?.(); return; }
    T.then = then; play();
  }
  function go(d) { if (!ready) return; if (turn) end(turn.sure); const p = target(d); if (p == null) { toast(o.ends[d > 0 ? 1 : 0]); return; } turnTo(p, o.turned); }

  // the finger's place on the page, seen through the tilt of the book
  function spot(e) {
    const r = persp.getBoundingClientRect(), X = e.clientX - r.left - r.width / 2, Y = e.clientY - r.bottom, { H, D, a, two, W } = G;
    let x = X, y = Y; if (D) { y = (Y * D) / (Math.cos(a) * D + Y * Math.sin(a)); x = (X * (D - y * Math.sin(a))) / D; }
    return { x: x + (two ? W : W / 2), y: y + H };
  }
  book.addEventListener('pointerdown', e => {
    if (!ready || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, ...spot(e), cx: e.clientX, cy: e.clientY, t: e.timeStamp, corner: !!e.target.closest?.('.mq-corner'), on: false };
  });
  const move = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.cx, dy = e.clientY - drag.cy, { W, H, two } = G;
    if (!drag.on) {
      if (Math.abs(dx) < 7 || (!drag.corner && Math.abs(dx) < Math.abs(dy) * 1.1)) return;
      const d = dx > 0 ? 1 : -1, to = target(d); if (to == null) { drag = null; return; }
      const yc = drag.y > H * 0.66 ? H : drag.y < H * 0.2 ? 0 : drag.y, T = begin(d, to, yc); if (!T) { drag = null; go(d); return; }
      busy++; drag.on = true; drag.d = d; drag.last = [e.clientX, e.timeStamp]; drag.speed = 0; try { book.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
      const free = d > 0 ? (two ? 2 * W : W) - drag.x : drag.x; drag.gain = Math.min(two ? 2.4 : 3.2, Math.max(1, (two ? 1.96 * W : 1.8 * W) / Math.max(free, W * 0.3)));
      hint(false);
    }
    const p = spot(e), T = turn; if (!T) return;
    const go_ = Math.max(0, (p.x - drag.x) * drag.d * drag.gain), dt = e.timeStamp - drag.last[1]; if (dt > 0) { drag.speed = drag.speed * 0.6 + 0.4 * (((e.clientX - drag.last[0]) * drag.d) / dt); drag.last = [e.clientX, e.timeStamp]; }
    T.u = T.from > 0 ? Math.max(-W, W - go_) : Math.min(W, -W + go_); T.y = T.yc + (p.y - drag.y); cancelAnimationFrame(raf); raf = requestAnimationFrame(paint);
  };
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return; const g = drag; drag = null; if (!g.on || !turn) return;
    muteClick = performance.now() + 350; const T = turn, q = Math.abs(T.u - T.from) / (2 * T.W), yes = e.type === 'pointerup' && (g.speed > 0.35 || (q > 0.36 && g.speed > -0.25));
    const ms = 240 + 420 * (yes ? 1 - q : q); if (yes) sound(1.2 - 0.3 * q, ms); else if (q > 0.12) sound(0.45, ms);
    T.then = o.turned; fall(yes, ms);
  };
  let muteClick = 0;
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  book.addEventListener('click', e => {
    if (!ready || performance.now() < muteClick) return;
    const c = e.target.closest('.mq-corner'); if (c) return go(+c.dataset.d);
    if (o.tap(e.target)) return;
    const { x } = spot(e), w = G.two ? 2 * G.W : G.W; if (x < w * 0.1) go(1); else if (x > w * 0.9) go(-1);   // the margins turn the page too
  });
  // the corners: they can be pulled in any direction, and lift a little when the mouse is there
  const corner = (d, cls) => { const c = h('i.mq-corner.' + cls, { 'data-d': d, title: t(d > 0 ? 'mq.next' : 'mq.prev') }); c.addEventListener('pointerenter', e => e.pointerType === 'mouse' && hint(true, d, cls[0] === 't' ? 0 : 1)); c.addEventListener('pointerleave', () => hint(false)); return c; };
  book.append(corner(1, 'bl'), corner(1, 'tl'), corner(-1, 'br'), corner(-1, 'tr'));
  function hint(on, d = 1, low = 1) {
    if (!on) { if (turn?.hint && !drag?.on) { turn.hint = false; fall(false, 220); } return; }
    if (!ready || turn || drag || calm() || (!G.two && d < 0)) return; const to = target(d); if (to == null) return;
    const T = begin(d, to, low ? G.H : 0); if (!T) return; T.hint = true; const t0 = performance.now(), W = G.W;
    const tick = n => { if (turn !== T || !T.hint) return; const q = Math.min(1, (n - t0) / 260); T.u = W - W * 0.17 * q; T.y = T.yc + (low ? -1 : 1) * W * 0.11 * q; paint(); if (q < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
  }

  // ---- settings ----
  function setStep(d) { const n = Math.max(0, Math.min(STEPS.length - 1, step + d)); if (n === step) return; step = n; keep(); layout(); if (ready) o.shown(); }
  function setTheme(id, mode = false) { theme = themeOf(id); if (id !== 'black') light = id; keep(); dress(); layout(); if (mode) setNight(id === 'black'); }
  function setView(v) { view = v; keep(); if (v === 'two') at.p = right(at.p); layout(); if (ready) o.shown(); }
  function setFull(on) {
    if (on === full) return; full = on; root.classList.toggle('full', on); document.documentElement.classList.toggle('mq-lock', on);
    // the page around it moves in with an effect, which would hold a fixed box: while full, the reader stands on its own
    if (on) { root.replaceWith(seat); document.body.append(root); } else seat.replaceWith(root);
    const el = document.documentElement;
    if (on) el.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {});
    layout(); if (ready) o.shown(); if (!on) root.scrollIntoView({ block: 'start' });
  }

  // ---- sheets ----
  const box = (key, title, ic, build) => { modal((el, close) => { o.sheet(close); el.classList.add('qn-sheet', 'mq-sheet'); el.dataset.sheet = key; el.append(headOf(key, art(ic), title, close)); build(el, close); }); };
  function sizeSheet() {
    box('size', t('mq.t.size'), 'size', el => {
      const dots = h('div.mq-dots', ...STEPS.map((_, i) => h('i', { 'data-i': i }))), sample = h('p.mq-sample', { lang: 'ar', dir: 'rtl', style: `font-family:${o.font.family},Amiri,serif` }, o.sample()), note = h('p.small.muted.center');
      const paint_ = () => { [...dots.children].forEach((x, i) => x.classList.toggle('on', i <= step)); sample.style.fontSize = px(20 * STEPS[step]); note.textContent = o.sizeNote(step); less.disabled = !step; more.disabled = step === STEPS.length - 1; };
      const less = h('button.mq-sz', { type: 'button', 'data-sz': '-', 'aria-label': t('mq.smaller'), onclick: () => { setStep(-1); paint_(); } }, 'A−'), more = h('button.mq-sz', { type: 'button', 'data-sz': '+', 'aria-label': t('mq.larger'), onclick: () => { setStep(1); paint_(); } }, 'A+');
      el.append(h('div.mq-szrow', less, dots, more), sample, note, h('h3', t('mq.view')), seg(t('mq.view'), [['two', t('mq.two')], ['one', t('mq.one')]], G.two ? 'two' : 'one', setView)); paint_();
    });
  }
  function colourSheet() {
    box('colours', t('mq.t.colours'), 'palette', el => {
      const grid = h('div.mq-cols', ...THEMES.map(x => h('button.mq-col', { type: 'button', 'data-c': x.id, 'aria-pressed': String(x.id === theme.id), onclick: e => { setTheme(x.id); for (const b of grid.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, h('i', { style: `background:${x.paper};color:${x.ink};border-color:${x.band}` }, 'ٱللَّه'), h('span', t('mq.c.' + x.id)))));
      el.append(grid);
    });
  }

  // ---- keys, window, end ----
  const keys = e => {
    if (!ready || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.overlay') || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    if (e.key === 'Escape' && full) return setFull(false);
    const r = stage.getBoundingClientRect(); if (r.bottom < 80 || r.top > innerHeight - 80) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(-1); }
  };
  let sized = 0; const onSize = () => { clearTimeout(sized); sized = setTimeout(() => { if (!alive) return; const n = measureBook(); if (!G || n.key !== G.key || n.tilt !== G.tilt || n.height !== G.height) layout(); if (ready) o.shown(); }, 120); };
  const onFs = () => { if (!document.fullscreenElement && full) setFull(false); };
  addEventListener('resize', onSize); document.addEventListener('keydown', keys); document.addEventListener('fullscreenchange', onFs);
  ctx.cleanup(() => {
    alive = false; clearTimeout(idleT); clearTimeout(sized); cancelAnimationFrame(raf);
    removeEventListener('resize', onSize); document.removeEventListener('keydown', keys); document.removeEventListener('fullscreenchange', onFs); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (full) { root.remove(); document.documentElement.classList.remove('mq-lock'); if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {}); }
  });
  // while the book is being fetched, and when that failed
  function waiting() { wait.hidden = false; wait.className = 'mq-wait'; wait.replaceChildren(h('div.mq-spin'), h('span', o.loading)); }
  function failed(text, again) { wait.hidden = false; wait.className = 'mq-wait bad'; wait.replaceChildren(icon('alert'), h('p', text), h('button.btn.gold.sm', { type: 'button', onclick: again }, t('retry'))); }
  // everything is there: the pages appear; the first time in a visit the corner lifts, to show that it can be pulled
  function opened() {
    ready = true; root.classList.add('ready'); wait.hidden = true; if (G.two) at.p = right(at.p); layout();
    let seen = true; try { seen = sessionStorage.getItem('mq.hint') === '1'; sessionStorage.setItem('mq.hint', '1'); } catch { /* private mode */ }
    if (!seen) setTimeout(() => { if (alive && scrollY < 200) { hint(true, 1, 1); setTimeout(() => hint(false), 900); } }, 1600);
    // the language was changed in one of the popups: it is opened again, in the new language
    const k = takeReopen(); if (k) setTimeout(() => { if (alive) (o.again?.[k] || (() => root.querySelector(k === 'sound' ? '.mq-sound' : `.mq-tool[data-t="${k === 'saved' ? 'bookmark' : k}"]`)?.click()))(); }, 60);
  }
  dress();
  return {
    stage, slotL, slotR, layout, opened, waiting, failed, ensure, pagesOf, right, target, turnTo, go, marks, box, sizeSheet, colourSheet, setStep, setTheme, setFull,
    forget: () => { texs.clear(); for (const [k, e] of els) if (!e.isConnected) els.delete(k); },   // the reader gave its pages new numbers
    dark: () => setTheme(theme.id === 'black' ? light : 'black', true), settle: () => { if (turn) end(turn.sure); },
    get step() { return step; }, get full() { return full; }, get ready() { return ready; }, get alive() { return alive; }, get two() { return !!G?.two; }, get dragging() { return !!drag?.on; }, get G() { return G; }, places,
  };
}
