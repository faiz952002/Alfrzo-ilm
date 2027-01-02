// /wallpapers: Islamic wallpapers made on the device - geometric patterns drawn on a canvas (no pictures from
// anywhere else), a colour set, optional words of remembrance in Arabic, saved as a PNG in phone / desktop / square size.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { PHRASES } from './tasbeeh.js';

export const SIZES = { phone: [1080, 2340], tablet: [1536, 2048], desktop: [1920, 1080], square: [1080, 1080] };
export const PALETTES = {
  night: { bg: ['#0b1d3a', '#13325f'], line: '#d9b45a', text: '#f4dc9a', ink: '#0b1d3a', soft: 'rgba(217,180,90,.18)' },
  sky: { bg: ['#eaf2ff', '#cfe0fb'], line: '#2f63c9', text: '#123a86', soft: 'rgba(47,99,201,.14)' },
  emerald: { bg: ['#05392d', '#0b5c47'], line: '#e3bf62', text: '#f6e2a6', ink: '#05392d', soft: 'rgba(227,191,98,.16)' },
  ivory: { bg: ['#fbf6ea', '#efe4c8'], line: '#0a5c47', text: '#07463a', soft: 'rgba(10,92,71,.12)' },
  sea: { bg: ['#064f7a', '#0a7f88'], line: '#eafcff', text: '#ffffff', ink: '#06364f', soft: 'rgba(234,252,255,.2)' },
  violet: { bg: ['#4a1fb0', '#a24be8'], line: '#f4e8ff', text: '#ffffff', ink: '#35107e', soft: 'rgba(244,232,255,.18)' },
  rose: { bg: ['#ffe3ec', '#f7a9c4'], line: '#a8174f', text: '#8a0f3d', soft: 'rgba(168,23,79,.14)' },
  sunrise: { bg: ['#c2410c', '#a3154f'], line: '#ffe2a0', text: '#ffffff', ink: '#6e1f00', soft: 'rgba(255,226,160,.2)' },
};
const BISMILLAH = 'بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
export const TEXTS = [['none', ''], ['bismillah', BISMILLAH], ...PHRASES];
export const DESIGNS = ['star8', 'star6', 'arch', 'crescent', 'glass'];

// ---- patterns. Every function draws on ctx for a w x h picture; `s` is the tile size.
export function star8(c, w, hgt, p, s) {
  c.strokeStyle = p.line; c.lineWidth = Math.max(1.5, s / 40);
  const r = s * 0.36;
  for (let y = -s; y < hgt + s; y += s) for (let x = -s; x < w + s; x += s) {
    for (const rot of [0, Math.PI / 4]) {             // two squares make the eight-pointed star (khatam)
      c.beginPath();
      for (let i = 0; i < 4; i++) { const a = rot + i * Math.PI / 2; c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
      c.closePath(); c.stroke();
    }
    c.beginPath(); c.arc(x + s / 2, y + s / 2, s * 0.08, 0, 2 * Math.PI); c.fillStyle = p.soft; c.fill();
  }
}
function star6(c, w, hgt, p, s) {
  c.strokeStyle = p.line; c.lineWidth = Math.max(1.5, s / 45);
  const r = s * 0.4, dy = s * Math.sqrt(3) / 2;
  for (let row = -1, y = -dy; y < hgt + dy; y += dy, row++) for (let x = (row % 2 ? s / 2 : 0) - s; x < w + s; x += s) {
    for (const rot of [Math.PI / 2, -Math.PI / 2]) {     // two triangles make the six-pointed star
      c.beginPath();
      for (let i = 0; i < 3; i++) { const a = rot + i * 2 * Math.PI / 3; c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
      c.closePath(); c.stroke();
    }
  }
}
function arch(c, w, hgt, p, s) {
  // a mihrab-style pointed arch, drawn three times inside each other, over a fine star pattern
  c.save(); c.globalAlpha = 0.45; star8(c, w, hgt, { ...p, soft: 'transparent' }, s * 0.7); c.restore();
  const cx = w / 2, base = hgt * 0.92, half = Math.min(w, hgt) * 0.36;
  for (let k = 0; k < 3; k++) {
    const hw = half - k * half * 0.12, top = hgt * 0.16 + k * half * 0.16;
    c.beginPath(); c.moveTo(cx - hw, base); c.lineTo(cx - hw, top + hw * 1.1);
    c.quadraticCurveTo(cx - hw, top + hw * 0.2, cx, top); c.quadraticCurveTo(cx + hw, top + hw * 0.2, cx + hw, top + hw * 1.1);
    c.lineTo(cx + hw, base); c.strokeStyle = p.line; c.lineWidth = Math.max(2, half / (k ? 70 : 40)); c.stroke();
  }
}
function crescent(c, w, hgt, p, s) {
  // a crescent moon and stars at fixed, pleasant places (same picture every time)
  const m = Math.min(w, hgt), cx = w * 0.68, cy = hgt * 0.24, r = m * 0.16;
  c.fillStyle = p.line; c.beginPath(); c.arc(cx, cy, r, 0, 2 * Math.PI); c.fill();
  c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(cx + r * 0.42, cy - r * 0.18, r * 0.86, 0, 2 * Math.PI); c.fill();
  c.globalCompositeOperation = 'source-over';
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    const x = rnd() * w, y = rnd() * hgt * 0.75, size = (rnd() * 0.8 + 0.3) * s * 0.06;
    c.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? size * 0.45 : size; c.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
    c.closePath(); c.fillStyle = i % 4 ? p.soft.replace(/[\d.]+\)$/, '.7)') : p.line; c.fill();
  }
}
// a large sheet of glass over a fine star pattern: light falls on it from above, its edge shines
const sheetAt = (w, hgt) => ({ x: w * 0.08, y: hgt * (hgt > w ? 0.33 : 0.18), w: w * 0.84, h: hgt * (hgt > w ? 0.42 : 0.64) });
function glass(c, w, hgt, p, s) {
  const m = Math.min(w, hgt), blob = (x, y, r, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, hgt); };
  blob(w * 0.16, hgt * 0.12, m * 0.7, 0.34); blob(w * 0.9, hgt * 0.84, m * 0.8, 0.22);
  c.save(); c.globalAlpha = 0.34; star8(c, w, hgt, p, s * 0.8); c.restore();
  const b = sheetAt(w, hgt), r = m * 0.07, path = (d = 0) => { c.beginPath(); c.roundRect(b.x + d, b.y + d, b.w - 2 * d, b.h - 2 * d, r - d); };
  c.save(); c.shadowColor = 'rgba(10,20,60,.35)'; c.shadowBlur = m * 0.05; c.shadowOffsetY = m * 0.018; path(); c.fillStyle = 'rgba(255,255,255,.72)'; c.fill(); c.restore();
  const g = c.createLinearGradient(0, b.y, 0, b.y + b.h); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.45, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,.4)'); path(); c.fillStyle = g; c.fill();
  const e = c.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h); for (const [at, col] of [[0, '#ffc93a'], [0.18, '#fff7d8'], [0.5, '#ffffff'], [0.82, '#fff0b8'], [1, '#f5a800']]) e.addColorStop(at, col);
  path(); c.strokeStyle = e; c.lineWidth = m * 0.011; c.stroke(); path(m * 0.016); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = m * 0.003; c.stroke();
}
const DRAW = { star8, star6, arch, crescent, glass };

export function drawWallpaper(canvas, { design = 'star8', palette = 'night', text = 'none', size = 'phone' } = {}) {
  const [w, hgt] = SIZES[size] || SIZES.phone, p = PALETTES[palette] || PALETTES.night;
  canvas.width = w; canvas.height = hgt;
  const c = canvas.getContext('2d');
  const g = c.createLinearGradient(0, 0, w * 0.3, hgt); g.addColorStop(0, p.bg[0]); g.addColorStop(1, p.bg[1]);
  c.fillStyle = g; c.fillRect(0, 0, w, hgt);
  const s = Math.round(Math.min(w, hgt) / 6);
  c.save(); (DRAW[design] || star8)(c, w, hgt, p, s); c.restore();
  const words = (TEXTS.find(([k]) => k === text) || TEXTS[0])[1];
  if (words) {
    let fs = Math.round(Math.min(w, hgt) * (words.length > 20 ? 0.075 : 0.11));
    const sheet = design === 'glass' ? sheetAt(w, hgt) : null;   // on glass the words need no box of their own
    const y = sheet ? sheet.y + sheet.h / 2 : design === 'arch' ? hgt * 0.62 : hgt * (hgt > w ? 0.56 : 0.5);
    c.font = `${fs}px Amiri, 'Noto Naskh Arabic', 'Noto Nastaliq Urdu', serif`;
    if (sheet) { fs = Math.min(sheet.h * 0.34, fs * sheet.w * 0.8 / c.measureText(words).width) | 0; c.font = c.font.replace(/[\d.]+px/, fs + 'px'); }   // large, as wide as the glass allows
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = 'rtl';
    const tw = c.measureText(words).width, padX = fs * 0.8, padY = fs * 0.7;
    if (!sheet) { c.fillStyle = p.bg[0] + 'd9'; c.beginPath(); c.roundRect?.(w / 2 - tw / 2 - padX, y - fs / 2 - padY, tw + 2 * padX, fs + 2 * padY, fs * 0.5); c.fill(); }
    c.fillStyle = sheet ? p.ink || p.text : p.text; c.fillText(words, w / 2, y);
  }
  return canvas;
}

let fontAsked = false;
async function arabicFont() {   // Amiri (OFL) from Google Fonts, the same source as the app's other fonts; only on this page
  if (!fontAsked) { fontAsked = true; document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' })); }
  try { await Promise.race([document.fonts.load('64px Amiri', 'بسم'), new Promise(r => setTimeout(r, 2500))]); } catch { /* the fallback fonts are fine */ }
}

export default async function wallpapers(view, ctx) {
  ctx.setTitle(t('wp.title'), t('wp.intro'));
  const st = { design: 'star8', palette: 'night', text: 'bismillah', size: 'phone' };
  const canvas = h('canvas.wp-canvas', { role: 'img', 'aria-label': t('wp.preview') });
  const redraw = () => { drawWallpaper(canvas, st); canvas.dataset.state = Object.values(st).join('|'); sync(); };
  const chips = (key, list, label) => h('div.chips', { role: 'group', 'aria-label': label }, ...list.map(v => h('button.chip', { type: 'button', 'data-k': key, 'data-v': v,
    onclick: () => { st[key] = v; redraw(); } }, t(`wp.${key}.${v}`))));
  const groups = [chips('design', DESIGNS, t('wp.design')), chips('palette', Object.keys(PALETTES), t('wp.palette')),
    chips('text', TEXTS.map(x => x[0]), t('wp.words')), chips('size', Object.keys(SIZES), t('wp.size'))];
  function sync() { for (const b of view.querySelectorAll('.chip[data-k]')) b.setAttribute('aria-pressed', String(st[b.dataset.k] === b.dataset.v)); }

  const name = () => `alfrzo-ilm-${st.design}-${st.palette}-${st.size}.png`;
  const blob = () => new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('no image'))), 'image/png'));
  const save = h('button.btn', { type: 'button', onclick: async () => {
    try {
      const url = URL.createObjectURL(await blob());
      const a = h('a', { href: url, download: name() }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast(t('wp.saved'));
    } catch { toast(t('wp.fail')); }
  } }, icon('download'), t('wp.download'));
  const share = navigator.canShare ? h('button.btn.ghost', { type: 'button', onclick: async () => {
    try { const f = new File([await blob()], name(), { type: 'image/png' }); if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: 'Alfrzo Ilm' }); else toast(t('wp.noShare')); }
    catch (e) { if (e?.name !== 'AbortError') toast(t('wp.noShare')); }
  } }, icon('share'), t('wp.share')) : null;

  view.append(pageTitle(t('wp.title')), h('p.muted', t('wp.intro')),
    h('div.wp-layout', h('div.wp-prev', canvas),
      h('div.wp-opts', ...[['wp.design', 0], ['wp.palette', 1], ['wp.words', 2], ['wp.size', 3]].map(([k, i]) => h('section.wp-g', h('h2.small', t(k)), groups[i])),
        h('div.row.wp-act', save, share), h('p.small.muted', t('wp.howto')))));
  redraw();
  await arabicFont();
  if (ctx.alive()) redraw();
}
