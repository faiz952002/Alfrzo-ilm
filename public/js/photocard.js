// "Photo card": a verse, hadith or dua as a picture to share or save, drawn on the device. The words are never cut: if they
// do not fit, the letters get smaller, then the picture taller; if that is not enough, the card says so.
import { t } from './i18n.js';
import './i18n.daily.js';
import './i18n.tools2.js';
import { h, icon, modal, toast } from './ui.js';
import { PALETTES, star8 } from './pages/wallpapers.js';

const SHAPES = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920] };
const AR = "Amiri, 'Noto Naskh Arabic', serif", OTHER = { ur: "'Noto Nastaliq Urdu', Amiri, serif", hi: "'Noto Sans Devanagari', 'Nirmala UI', sans-serif" };
const FACE = "'Noto Sans', 'Noto Sans Devanagari', system-ui, sans-serif";
function wrap(c, text, width) {
  const out = []; for (const part of text.split('\n')) { let line = ''; for (const w of part.split(/\s+/).filter(Boolean)) { const x = line ? `${line} ${w}` : w; if (line && c.measureText(x).width > width) { out.push(line); line = w; } else line = x; } if (line) out.push(line); }
  return out;
}
// { ar, text, lang, dir, ref, src }; returns true if everything fits
export function drawCard(canvas, d, { palette = 'night', shape = 'square', tr = true } = {}, least = 30) {
  const [w, H] = SHAPES[shape], p = PALETTES[palette], c = canvas.getContext('2d'); canvas.width = w; canvas.height = H;
  const g = c.createLinearGradient(0, 0, w * 0.3, H); g.addColorStop(0, p.bg[0]); g.addColorStop(1, p.bg[1]); c.fillStyle = g; c.fillRect(0, 0, w, H);
  c.save(); c.globalAlpha = 0.16; star8(c, w, H, p, 150); c.restore();
  c.fillStyle = p.bg[0] + 'b8'; c.beginPath(); c.roundRect(44, 44, w - 88, H - 88, 46); c.fill();
  c.strokeStyle = p.line; for (const [m, r, lw] of [[44, 46, 5], [60, 34, 1.5]]) { c.lineWidth = lw; c.beginPath(); c.roundRect(m, m, w - 2 * m, H - 2 * m, r); c.stroke(); }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  // foot: the reference, where the words are from, the name of the app
  const mid = w / 2, foot = H - 108; c.direction = 'ltr'; c.fillStyle = p.text; c.font = `700 30px ${FACE}`; c.fillText('Alfrzo Ilm', mid, foot);
  c.globalAlpha = 0.8; c.font = `400 23px ${FACE}`; const src = d.src ? wrap(c, d.src, w - 220).slice(0, 3) : []; src.forEach((l, i) => c.fillText(l, mid, foot - 46 - (src.length - 1 - i) * 30)); c.globalAlpha = 1;
  const refY = foot - 52 - src.length * 30 - 20; c.font = `700 34px ${FACE}`; c.direction = 'inherit'; const refs = wrap(c, d.ref, w - 220); refs.forEach((l, i) => c.fillText(l, mid, refY - (refs.length - 1 - i) * 44));
  const lineY = refY - refs.length * 44 - 14; c.strokeStyle = p.line; c.lineWidth = 2; c.beginPath(); c.moveTo(mid - 150, lineY); c.lineTo(mid + 150, lineY); c.stroke();
  c.fillStyle = p.line; c.save(); c.translate(mid, lineY); c.rotate(Math.PI / 4); c.fillRect(-8, -8, 16, 16); c.restore();
  const top = 116, room = lineY - 40 - top, width = w - 210, fam = OTHER[d.lang] || FACE, trLine = d.lang === 'ur' ? 2.05 : 1.5, withTr = tr && d.text;
  let fit = null;
  for (let fs = 76; fs >= least && !fit; fs -= 2) {
    const small = Math.max(25, Math.round(fs * 0.56)); c.font = `${fs}px ${AR}`; const a = wrap(c, d.ar, width);
    c.font = `500 ${small}px ${fam}`; const b = withTr ? wrap(c, d.text, width) : [], high = a.length * fs * 1.95 + (b.length ? 34 + b.length * small * trLine : 0);
    if (high <= room) fit = { fs, small, a, b, high };
  }
  if (!fit) return false;
  let y = top + (room - fit.high) / 2; c.fillStyle = p.text; c.font = `${fit.fs}px ${AR}`; c.direction = 'rtl';
  for (const l of fit.a) { c.fillText(l, mid, y + fit.fs * 1.3); y += fit.fs * 1.95; }
  if (fit.b.length) { y += 34; c.direction = d.dir || 'ltr'; c.font = `500 ${fit.small}px ${fam}`; c.globalAlpha = 0.94; for (const l of fit.b) { c.fillText(l, mid, y + fit.small * (d.lang === 'ur' ? 1.35 : 1.05)); y += fit.small * trLine; } c.globalAlpha = 1; }
  return true;
}
async function fonts(lang) {
  if (!document.querySelector('link[href*="family=Amiri"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Amiri&display=swap' }));
  const want = [document.fonts.load('64px Amiri', 'بسم'), document.fonts.load("700 30px 'Noto Sans'", 'Al')]; if (lang === 'ur') want.push(document.fonts.load("30px 'Noto Nastaliq Urdu'", 'اردو')); if (lang === 'hi') want.push(document.fonts.load("30px 'Noto Sans Devanagari'", 'हिन्दी'));
  try { await Promise.race([Promise.all(want), new Promise(r => setTimeout(r, 2500))]); } catch { /* the other fonts are fine */ }
}
const LOOKS = Object.keys(PALETTES), KEEP = 'alfrzo.photocard';
export function photoCard(d) {
  let st = { palette: 'night', shape: 'square', tr: true }; try { const x = JSON.parse(localStorage.getItem(KEEP)); if (LOOKS.includes(x?.palette)) st.palette = x.palette; } catch { /* private mode */ }
  return modal((sheet, close) => {
    sheet.classList.add('pc-sheet'); const canvas = h('canvas.pc-canvas', { role: 'img', 'aria-label': `${t('pc.title')}: ${d.ref}` }), note = h('p.small.muted', { role: 'status' });
    let ok = false; const acts = h('div.row.pc-acts'), opts = h('div.pc-opts');
    // the first shape in which everything fits; the person can choose another one
    const draw = auto => {
      ok = drawCard(canvas, d, st, auto ? 46 : 30); const all = least => { for (const x of Object.keys(SHAPES)) if (!ok) { st.shape = x; ok = drawCard(canvas, d, st, least); } };
      if (auto) { all(46); all(30); if (!ok && d.text) { st.tr = false; all(30); } }   // large letters first
      canvas.dataset.ok = String(ok); canvas.hidden = !ok; note.textContent = ok ? '' : t('pc.long'); paint();
    };
    const chip = (key, v, label) => h('button.chip', { type: 'button', 'data-pc': `${key}:${v}`, 'aria-pressed': String(st[key] === v), onclick: () => { st[key] = v; if (key === 'palette') try { localStorage.setItem(KEEP, JSON.stringify({ palette: v })); } catch { /* private mode */ } draw(false); } }, label);
    const paint = () => { opts.replaceChildren(h('div.chips', { role: 'group', 'aria-label': t('wp.palette') }, ...LOOKS.map(k => chip('palette', k, t('wp.palette.' + k)))),
      h('div.chips', { role: 'group', 'aria-label': t('wp.size') }, ...Object.keys(SHAPES).map(k => chip('shape', k, t('pc.' + k)))), d.text ? h('div.chips', { role: 'group', 'aria-label': t('pc.text') }, chip('tr', true, t('pc.withTr')), chip('tr', false, t('pc.arOnly'))) : '');
      for (const b of acts.children) b.disabled = !ok; };
    const file = async () => new File([await new Promise((y, n) => canvas.toBlob(b => (b ? y(b) : n(new Error('no picture'))), 'image/png'))], `alfrzo-ilm-${d.file || 'card'}.png`, { type: 'image/png' });
    acts.append(...[h('button.btn', { type: 'button', 'data-pc': 'save', onclick: async () => { try { const f = await file(), url = URL.createObjectURL(f), a = h('a', { href: url, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000); toast(t('wp.saved')); } catch { toast(t('wp.fail'), true); } } }, icon('download'), t('pc.save')),
      navigator.canShare ? h('button.btn.gold', { type: 'button', 'data-pc': 'share', onclick: async () => { try { const f = await file(); if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: d.ref }); else toast(t('wp.noShare')); } catch (e) { if (e?.name !== 'AbortError') toast(t('wp.noShare')); } } }, icon('share'), t('share')) : null].filter(Boolean));
    sheet.append(h('div.row', h('h2.grow', t('pc.title')), h('button.iconbtn', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x'))), h('div.pc-prev', canvas, note), opts, acts);
    draw(true); fonts(d.lang).then(() => { if (sheet.isConnected) draw(!ok); });
  });
}
