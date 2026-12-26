// The Mushaf reader at the top of /quran: the 604 pages of the Madani Mushaf as an open book. Both pages are seen, a page
// is turned with the finger (js/pageturn.js), the letters grow and shrink, ten colours (js/mushaflook.js), recitation and
// translation of the chosen ayah (js/quranaudio.js), bookmarks, favourites, search, progress and history, full screen.
// The words come from public/data/quran/mushaf and are never changed; the letters are the King Fahd Complex's own font.
// Kept on this device only: colours, size, page bookmarks, favourites, progress, history. The last ayah read and the
// ayah bookmarks are the ones of the Quran pages (they go with the account).
import { t, getLang } from './i18n.js';
import './i18n.mushaf.js';
import { h, icon, modal, toast, debounce } from './ui.js';
import { FONT, PAGES, arNum, flowing, juzOf, loadFont, loadMushaf, loadPage, mark, pageOf, printed } from './mushafdata.js';
import { drawLeaf, fold, path } from './pageturn.js';
import { THEMES, art, bookSvg, frameSvg, headSvg, svgUrl, themeOf } from './mushaflook.js';
import { audioSheet, heard, now, onAudio, playFrom, toggle } from './quranaudio.js';
import { searchQuran } from './quransearch.js';
import { pills, setNight } from './night.js';
import { today } from './dailydata.js';

const SET = 'alfrzo.quran.mushaf', PMARKS = 'alfrzo.quran.pmarks', FAVS = 'alfrzo.quran.favs', DAYS = 'alfrzo.quran.days', HIST = 'alfrzo.quran.hist';
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
export const STEPS = [1, 1.15, 1.3, 1.5, 1.75, 2.1, 2.5];      // the size of the letters; the first is the printed page
const GOALS = [1, 2, 4, 5, 10, 20], EM = 16.5;                  // the width of the text, in em
const TR_NAME = { hi: 'हिन्दी', ur: 'اردو', en: 'English' };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

// ---- what is kept: pages, favourites, progress, history ----
const pageMarks = () => get(PMARKS, []).filter?.(p => int(p, 1, PAGES)) || [];
const favs = () => get(FAVS, []).filter?.(x => int(x?.[0], 1, 114) && int(x?.[1], 1, 286)) || [];
const flip = (k, list, same, x) => { const on = !list.some(same); set(k, on ? [x, ...list].slice(0, 300) : list.filter(y => !same(y))); return on; };
const dayKey = (back = 0) => { const { y, m, d } = today(), x = new Date(Date.UTC(y, m - 1, d - back)); return x.toISOString().slice(0, 10); };
// { goal, d: { 'YYYY-MM-DD': [page, ...] } }: the pages read on each of the last 60 days
export function progress() {
  const x = get(DAYS, {}), d = {};
  for (const [k, v] of Object.entries(x?.d || {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && Array.isArray(v)) d[k] = v.filter(p => int(p, 1, PAGES));
  let streak = 0; for (let i = d[dayKey()]?.length ? 0 : 1; d[dayKey(i)]?.length; i++) streak++;
  return { goal: GOALS.includes(x?.goal) ? x.goal : 2, d, streak, today: d[dayKey()]?.length || 0 };
}
function noteRead(pages) {
  const x = progress(), k = dayKey(), had = x.d[k] || [], more = pages.filter(p => !had.includes(p)); if (!more.length) return false;
  x.d[k] = [...had, ...more]; const keys = Object.keys(x.d).sort().slice(-60);
  set(DAYS, { goal: x.goal, d: Object.fromEntries(keys.map(q => [q, x.d[q]])) });
  return had.length < x.goal && x.d[k].length >= x.goal;
}
const history_ = () => get(HIST, []).filter?.(x => int(x?.p, 1, PAGES) && Number.isFinite(x?.t)) || [];
function noteHistory(p, s, v) {
  const l = history_(), day = dayKey();
  // the same sitting (pages turned one after the other) is one entry, with its last page
  if (l[0] && l[0].day === day && Math.abs(l[0].p - p) <= 4) l.shift();
  set(HIST, [{ p, s, v, day, t: Date.now() }, ...l].slice(0, 40));
}

// ---- drawing ----
const ruler = document.createElement?.('canvas').getContext?.('2d');
const widths = new Map();
const measure = x => { let w = widths.get(x); if (w === undefined) { ruler.font = `100px ${FONT}`; widths.set(x, w = ruler.measureText(x).width / 100); } return w; };
let space = 0.22;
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

export function mushafReader(ctx, dep) {
  const saved = get(SET, {}) || {}, root = h('section.mq', { 'aria-label': t('mq.title') });
  let step = int(saved.size, 0, STEPS.length - 1) ? saved.size : 0, theme = themeOf(saved.theme || 'cream'), light = themeOf(saved.light && saved.light !== 'black' ? saved.light : theme.id === 'black' ? 'cream' : theme.id).id;
  let view = ['two', 'one'].includes(saved.view) ? saved.view : null, full = false, ready = false, follow = true;
  const keep = () => set(SET, { size: step, theme: theme.id, light, view });
  const at = { p: 1, s: 1, v: 1 };
  let index = null, mu = null, G = null, turn = null, drag = null, raf = 0, trs = [], alive = true;
  const data = new Map(), els = new Map(), texs = new Map(), pics = {};
  const surah = s => index.surahs[s - 1], name = s => (/^(ur|ar)$/.test(getLang()) ? surah(s).ar : surah(s).name);
  const sheet = f => dep.sheet(f);

  // ---- the parts ----
  const btn = (cls, label, onclick, ...kids) => h('button' + cls, { type: 'button', 'aria-label': label, title: label, onclick }, ...kids);
  const cartA = h('b.mq-sname', '…'), cartB = h('span.mq-ayaof');
  const cart = btn('.mq-cart', t('mq.index'), () => indexSheet(), h('span.mq-cartin', cartA, cartB));
  const head = h('div.mq-head', btn('.mq-round.mq-ayap', t('mq.ayaPrev'), () => stepAya(-1), icon('chev', 'flipx')), cart, btn('.mq-round.mq-ayan', t('mq.ayaNext'), () => stepAya(1), icon('chev')));
  const under = h('div.mq-under'), slotL = h('div.mq-slot.l'), slotR = h('div.mq-slot.r'), leaf = h('canvas.mq-leaf', { hidden: true, 'aria-hidden': 'true' });
  const book = h('div.mq-book', { role: 'group', 'aria-label': t('mq.bookLabel') }, under, slotL, slotR, leaf), persp = h('div.mq-persp', book);
  const wait = h('div.mq-wait', { role: 'status' }, h('div.mq-spin'), h('span', t('mq.loading')));
  const stage = h('div.mq-stage', h('i.mq-deco.l', { 'aria-hidden': 'true' }), h('i.mq-deco.r', { 'aria-hidden': 'true' }), persp, wait);
  const where = h('p.mq-where', { 'aria-live': 'polite' });
  const prevB = h('button.mq-turn.prev', { type: 'button', onclick: () => go(-1) }, art('back2'), h('span', t('mq.prev'))), nextB = h('button.mq-turn.next', { type: 'button', onclick: () => go(1) }, h('span', t('mq.next')), art('next2'));
  const playIc = h('span.mq-playic', icon('play')), playT = h('span', t('mq.audio'));
  const playB = h('button.mq-play', { type: 'button', onclick: () => { follow = true; const a = now(); if (a && (a.playing || (a.s === at.s && (a.v || 1) === at.v))) toggle(); else if (index) playFrom(index, at.s, at.v); } }, playIc, playT);
  const bar = h('div.mq-bar', prevB, playB, nextB);
  const tool = (key, ic, f, more = '') => h('button.mq-tool', { type: 'button', 'data-t': key, onclick: () => { if (index || key === 'mode') f(); }, ...(more ? { 'aria-haspopup': 'dialog' } : {}) }, h('span.mq-ti', typeof ic === 'string' ? art(ic) : ic, more ? icon('chev', 'mq-dn') : null), h('span.mq-tl', t('mq.t.' + key)));
  const modeB = tool('mode', 'moon', () => setTheme(theme.id === 'black' ? light : 'black', true));
  const tools = h('div.mq-tools', { role: 'toolbar', 'aria-label': t('mq.tools') },
    tool('bookmark', 'bookmark', () => savedSheet()), tool('search', 'search', () => searchSheet()), tool('translation', 'translate', () => trSheet(), '1'), tool('size', 'size', () => sizeSheet(), '1'), modeB,
    tool('index', 'index', () => indexSheet()), tool('reciter', 'reciter', () => sheet(audioSheet(index, { s: at.s, v: at.v }))), tool('colours', 'palette', () => colourSheet()), tool('full', 'full', () => setFull(!full)), tool('more', 'more', () => moreSheet()));
  const trPill = h('button.mq-trpill', { type: 'button', onclick: () => index && trSheet() }, icon('globe'), h('span', t('mq.t.translation'))), trBody = h('div.mq-trbody'), trActs = h('div.mq-acts');
  const trBox = h('div.mq-tr', trPill, trBody, trActs);
  // full screen: a small bar of its own
  const small = (key, label, f, kid) => h('button.mq-fb', { type: 'button', 'data-fb': key, 'aria-label': label, title: label, onclick: f }, kid);
  const fullBar = h('div.mq-fullbar', small('prev', t('mq.prev'), () => go(-1), art('back2')), small('minus', t('mq.smaller'), () => setStep(-1), 'A−'), small('play', t('mq.audio'), () => playB.click(), icon('play')),
    small('plus', t('mq.larger'), () => setStep(1), 'A+'), small('colours', t('mq.t.colours'), () => colourSheet(), art('palette')), small('exit', t('mq.exitFull'), () => setFull(false), icon('x')), small('next', t('mq.next'), () => go(1), art('next2')));
  root.append(h('h1.sr-only', t('qr.title')), pills('.in-page'), head, stage, where, bar, tools, trBox, fullBar);

  const seat = h('div', { hidden: true });

  // ---- sizes ----
  function measureBook() {
    const vw = full ? innerWidth : stage.clientWidth || innerWidth, tall = innerHeight;
    const two = view ? view === 'two' : !(full && vw < 700 && vw < tall), tilt = two && !full && !step;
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
  const models = new Map();
  function model(p, side) {
    const key = `${p}|${side}|${step}|${G.key}`; if (models.has(key)) return models.get(key);
    const g = places(side), page = data.get(p), first = p <= 2; let lines, fs = g.w / EM, lh, y0;
    if (step === 0) {
      if (first) { const widest = Math.max(...printed(page, measure, space, 99, true).map(l => l.w || 0)); fs *= Math.min(1.42, EM / widest); }
      lines = printed(page, measure, space, g.w / fs, first); lh = Math.min(g.th / lines.length, fs * (first ? 2.7 : 2.12)); y0 = (g.th - lh * lines.length) / 2;
    } else { fs *= STEPS[step]; lines = flowing(page, measure, space, g.w / fs); lh = fs * 1.98; y0 = Math.max(0, (g.th - lh * lines.length) / 2); }
    const m = { g, lines, fs, lh, y0, total: lh * lines.length }; if (models.size > 24) models.clear(); models.set(key, m); return m;
  }
  const px = v => `${Math.round(v * 1000) / 1000}px`;
  const names = p => { const [s, v] = mu.starts[p - 1]; return [surah(s).ar, `الجزء ${arNum(juzOf(index.juz, s, v))}`]; };
  const sung = () => { const a = now(); return a && a.v ? `${a.s}:${a.v}` : ''; };

  // a page as part of the document: real text, each ayah can be tapped
  function pageEl(p, side) {
    const key = `${p}|${side}`; if (els.has(key)) return els.get(key);
    const m = model(p, side), { g } = m, { W, H, dip } = G, [a, b] = names(p);
    const text = h('div.mq-text' + (step ? '.roll' : ''), { lang: 'ar', dir: 'rtl', style: `left:${px(g.x)};top:${px(g.ty)};width:${px(g.w)};height:${px(g.th)};font-size:${px(m.fs)};line-height:${px(m.lh)}` },
      h('div', { style: `padding-top:${px(m.y0)}` }, ...m.lines.map(l => {
        if (l.head) return h('div.mq-sh', { style: `height:${px(m.lh)}` }, h('span', surah(l.head).ar));
        if (l.bism) return h('div.mq-l.c', { style: `height:${px(m.lh)}` }, mu.bismillah);
        const kids = [];
        l.segs.forEach((x, i) => { if (i) kids.push(' '); const end = x.words[x.words.length - 1][0] === '۝'; kids.push(h('span.mq-a', { 'data-a': `${x.s}:${x.v}` }, x.words.slice(0, end ? -1 : undefined).join(' '), end ? [' ', h('span.mq-n', mark(x.v))] : null)); });
        const off = (g.w / m.fs - l.w) / 2;
        return h('div.mq-l', { style: `height:${px(m.lh)}` }, h('span.mq-in', { style: `word-spacing:${l.gap.toFixed(4)}em;transform:scaleX(${l.sx.toFixed(4)});${off > 0.01 ? `margin-right:${off.toFixed(3)}em` : ''}` }, ...kids));
      })));
    const el = h('div.mq-page.' + side.toLowerCase(), { 'data-p': p, style: `width:${px(W)};height:${px(H + dip)};clip-path:path('${edge(W, H, dip, side)}')` },
      h('div.mq-frame', { style: `left:${px(g.fx)};top:${px(g.fy)};width:${px(g.fw)};height:${px(g.fh)}` }),
      h('div.mq-names', { lang: 'ar', dir: 'rtl', style: `left:${px(g.x)};top:${px(g.hy)};width:${px(g.w)};height:${px(g.hh)};font-size:${px(g.hh * 0.6)};line-height:${px(g.hh)}` }, h('span', a), h('span', b)),
      text, h('div.mq-no', { style: `left:${px(g.fx)};width:${px(g.fw)};top:${px(g.fy + g.fh - g.b * 1.33)};height:${px(g.b * 1.3)};line-height:${px(g.b * 1.3)};font-size:${px(g.b * 0.86)}` }, String(p)));
    if (els.size > 14) for (const [k, e] of els) if (!e.isConnected) els.delete(k);
    els.set(key, el); mark_(el); return el;
  }
  function mark_(el) {
    const on = `${at.s}:${at.v}`, sg = sung();
    for (const a of el.querySelectorAll('.mq-a')) { a.classList.toggle('on', a.dataset.a === on); a.classList.toggle('sung', a.dataset.a === sg); }
  }
  // the same page drawn on a canvas: the leaf in the hand
  function tex(p, side) {
    const top = els.get(`${p}|${side}`)?.querySelector('.mq-text')?.scrollTop || 0, on = `${at.s}:${at.v}`, here = data.get(p).some(l => Array.isArray(l) && l.some(x => `${x[0]}:${x[1]}` === on));
    const key = `${p}|${side}|${step}|${theme.id}|${G.key}|${here ? on : ''}|${Math.round(top)}`; if (texs.has(key)) return texs.get(key);
    const { W, H, dip, k } = G, m = model(p, side), { g, fs, lh } = m, c = h('canvas', { width: Math.ceil(W * k), height: Math.ceil((H + dip) * k) }), x = c.getContext('2d');
    x.scale(k, k); x.clip(new Path2D(edge(W, H, dip, side))); paper(x, side);
    if (pics.frame?.complete) x.drawImage(pics.frame, g.fx, g.fy, g.fw, g.fh);
    x.fillStyle = theme.ink; x.direction = 'rtl'; x.textBaseline = 'alphabetic';
    const base = (y, size, height) => y + (height - 1.76 * size) / 2 + 1.17 * size, font = s => { x.font = `${s}px ${FONT}`; };
    const [a, b] = names(p); font(g.hh * 0.6); x.textAlign = 'right'; x.fillText(a, g.x + g.w, base(g.hy, g.hh * 0.6, g.hh)); x.textAlign = 'left'; x.fillText(b, g.x, base(g.hy, g.hh * 0.6, g.hh));
    x.direction = 'ltr'; x.textAlign = 'center'; font(g.b * 0.86); x.fillText(String(p), g.fx + g.fw / 2, base(g.fy + g.fh - g.b * 1.33, g.b * 0.86, g.b * 1.3)); x.direction = 'rtl';
    x.save(); x.beginPath(); x.rect(g.x - 2, g.ty, g.w + 4, g.th); x.clip();
    m.lines.forEach((l, i) => {
      const y = g.ty + m.y0 + i * lh - top; if (y > g.ty + g.th || y + lh < g.ty) return;
      if (l.head) { const hh = Math.min(lh * 0.86, fs * 1.9); if (pics.head?.complete) x.drawImage(pics.head, g.x, y + (lh - hh) / 2, g.w, hh); font(fs * 0.86); x.textAlign = 'center'; x.fillText(surah(l.head).ar, g.x + g.w / 2, base(y, fs * 0.86, lh)); return; }
      if (l.bism) { font(fs); x.textAlign = 'center'; x.fillText(mu.bismillah, g.x + g.w / 2, base(y, fs, lh)); return; }
      font(fs); x.textAlign = 'right'; x.save(); x.translate(g.x + g.w - ((g.w / fs - l.w) / 2) * fs, base(y, fs, lh)); x.scale(l.sx, 1);
      let pos = 0;
      for (const q of l.segs) {
        const n = q.w.reduce((u, w) => u + w + space + l.gap, 0);
        if (`${q.s}:${q.v}` === on) { x.fillStyle = theme.pick; x.fillRect(-(pos + n - space - l.gap) * fs, -1.17 * fs, (n - space - l.gap) * fs, 1.76 * fs); x.fillStyle = theme.ink; }
        q.words.forEach((w, j) => { x.fillText(w, -pos * fs, 0); pos += q.w[j] + space + l.gap; });
      }
      x.restore();
    });
    x.restore();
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
  const ensure = ps => Promise.all(ps.filter(p => p >= 1 && p <= PAGES && !data.has(p)).map(p => loadPage(p).then(x => data.set(p, x))));
  const put = (slot, p, side) => { const el = pageEl(p, side); if (slot.firstChild !== el) slot.replaceChildren(el); };
  function show() { const ps = pagesOf(at.p); if (G.two) { put(slotR, ps[0], 'R'); put(slotL, ps[1], 'L'); } else { slotR.replaceChildren(); put(slotL, ps[0], 'L'); } }
  function dress() {   // colours of the whole section, and the pictures for them
    const s = root.style, dark = theme.id === 'black'; root.dataset.th = theme.id; root.classList.toggle('dark', dark);
    for (const [k, v] of Object.entries({ paper: theme.paper, ink: theme.ink, stage: theme.stage, band: theme.band, pick: theme.pick, edge: theme.edge, leaf: theme.leaf })) s.setProperty('--mq-' + k, v);
    modeB.querySelector('.mq-art').replaceWith(art(dark ? 'sun' : 'moon')); modeB.setAttribute('aria-pressed', String(dark));
  }
  function layout() {
    if (!alive) return;
    const n = measureBook(), key = `${n.key}|${theme.id}|${step}`; if (turn) end(false);
    const { W, H } = (G = n); texs.clear(); els.clear(); root.classList.toggle('one', !n.two); root.classList.toggle('tilt', n.tilt);
    const w = n.two ? 2 * W : W; stage.style.height = px(n.height); persp.style.cssText = `width:${px(w)};height:${px(H)};bottom:${px(n.below)};perspective:${n.tilt ? px(n.D) : 'none'}`;
    book.style.setProperty('--w', px(W)); root.style.setProperty('--mq-w', px(W)); under.innerHTML = bookSvg(W, H, n.dip, theme, at.p / PAGES, !n.two, !full);
    leaf.width = Math.ceil(w * n.k); leaf.height = Math.ceil((H + 2 * W * 0.24) * n.k); leaf.style.cssText = `width:${px(w)};height:${px(H + 2 * W * 0.24)};top:${px(-W * 0.24)}`;
    if (!ready) return;
    const g = places('L'), m = model(at.p, 'L'), frame = svgUrl(frameSvg(g.fw, g.fh, g.b, theme)), hh = Math.min(m.lh * 0.86, m.fs * 1.9), headU = svgUrl(headSvg(g.w, hh, theme));
    const gr = d => `linear-gradient(${d},${shades(theme).map(([k, c]) => `${c} ${k * 100}%`).join(',')})`;
    root.style.setProperty('--mq-frame', `url("${frame}")`); root.style.setProperty('--mq-headpic', `url("${headU}")`); root.style.setProperty('--mq-headh', px(hh)); root.style.setProperty('--mq-shr', gr('90deg')); root.style.setProperty('--mq-shl', gr('270deg')); root.style.setProperty('--mq-grain', `url("${paperGrain().url}")`);
    if (pics.key !== key) { pics.key = key; pics.frame = new Image(); pics.head = new Image(); pics.frame.src = frame; pics.head.src = headU; }
    show(); idle();
  }
  let idleT = 0;
  function idle() {   // the neighbours: loaded and drawn while nothing else happens, so that a page turns at once
    clearTimeout(idleT); if (!ready) return;
    const p = at.p, d = G.two ? 2 : 1, near = G.two ? [right(p), right(p) + 1, right(p) + 2, right(p) + 3, right(p) - 2, right(p) - 1] : [p, p + 1, p - 1];
    ensure([...near, right(p) + 2 * d, right(p) + 2 * d + 1]).then(() => {
      const jobs = near.filter(q => q >= 1 && q <= PAGES).slice(0, G.two ? 6 : 2);
      const run = () => { if (!alive || turn || drag || p !== at.p || !jobs.length || !pics.frame?.complete) return; const q = jobs.shift(); tex(q, G.two ? (q % 2 ? 'R' : 'L') : 'L'); idleT = setTimeout(run, 60); };
      idleT = setTimeout(run, 350);
    }).catch(() => {});
  }

  // ---- turning ----
  const target = d => { const q = G.two ? right(at.p) + 2 * d : at.p + d; return q >= 1 && q <= PAGES ? q : null; };
  function begin(d, to, yc) {
    const { W, H, k, two } = G, a = pagesOf(at.p), b = pagesOf(to); if ([...a, ...b].some(p => !data.has(p))) return null;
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
    if (done) at.p = T.to; show(); leaf.hidden = true; under.innerHTML = bookSvg(G.W, G.H, G.dip, theme, at.p / PAGES, !G.two, !full);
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
  async function turnTo(p, then) {   // to any page: one leaf, in the right direction
    const my = ++busy; if (turn) end(turn.sure);
    if (pagesOf(p)[0] === pagesOf(at.p)[0]) { then?.(); return; }
    try { await ensure(pagesOf(p)); } catch { toast(t('mq.noPage'), true); return; }
    if (!alive || my !== busy) return;
    const T = calm() || document.hidden ? null : begin(p > at.p ? 1 : -1, p, G.H); if (!T) { at.p = p; show(); idle(); then?.(); return; }
    T.then = then; play();
  }
  // the reader turned the page: the first ayah of the page is the current one
  const turned = () => { const [s, v] = mu.starts[pagesOf(at.p)[0] - 1]; choose(s, v); const a = now(); follow = !!a && pagesOf(at.p).includes(pageOf(mu.starts, a.s, a.v || 1)); };
  function go(d) { if (!ready) return; if (turn) end(turn.sure); const p = target(d); if (p == null) { toast(t(d > 0 ? 'mq.last' : 'mq.first')); return; } turnTo(p, turned); }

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
    g.stop = true; muteClick = performance.now() + 350; const T = turn, q = Math.abs(T.u - T.from) / (2 * T.W), yes = e.type === 'pointerup' && (g.speed > 0.35 || (q > 0.36 && g.speed > -0.25));
    T.then = turned; fall(yes, 240 + 420 * (yes ? 1 - q : q));
  };
  let muteClick = 0;
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  book.addEventListener('click', e => {
    if (!ready || performance.now() < muteClick) return;
    const c = e.target.closest('.mq-corner'); if (c) return go(+c.dataset.d);
    const a = e.target.closest('.mq-a'); if (a) { const [s, v] = a.dataset.a.split(':').map(Number); choose(s, v); return; }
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

  // ---- the current ayah ----
  let dwell = 0;
  function choose(s, v, save = true) {
    at.s = s; at.v = v; for (const e of [slotL.firstChild, slotR.firstChild]) if (e) mark_(e);
    paintHead(); paintTr();
    slotL.querySelector('.mq-a.on')?.closest('.mq-l') && keepSeen(); slotR.querySelector('.mq-a.on') && keepSeen();
    stay();
    if (!save) return;
    dep.setLast({ s, v }); const u = new URL(location.href); if (u.pathname === '/quran') { u.search = `?p=${pageOf(mu.starts, s, v)}`; u.hash = ''; history.replaceState(history.state, '', u.pathname + u.search); }
  }
  // pages that stayed open and in sight for ten seconds count for the day and go into the history
  function stay() {
    clearTimeout(dwell); const p = at.p, ps = pagesOf(p);
    dwell = setTimeout(() => {
      if (!alive || at.p !== p) return; const r = stage.getBoundingClientRect();
      if (document.hidden || r.bottom < 120 || r.top > innerHeight - 80) return stay();
      noteHistory(ps[0], at.s, at.v); if (noteRead(ps)) toast(t('mq.goalDone'));
    }, 10000);
  }
  // larger letters: the chosen ayah is moved into the part of the page that is seen
  function keepSeen() {
    if (!step) return;
    for (const slot of [slotL, slotR]) { const a = slot.querySelector('.mq-a.on'), box = slot.querySelector('.mq-text'); if (!a || !box) continue; const y = a.closest('.mq-l').offsetTop, top = box.scrollTop; if (y < top || y > top + box.clientHeight - 40) box.scrollTop = Math.max(0, y - box.clientHeight * 0.15); }
  }
  // to an ayah, turning the page if it is on another one
  function goAya(s, v, save = true) { const p = pageOf(mu.starts, s, v); if (pagesOf(p)[0] === pagesOf(at.p)[0]) { if (turn) end(turn.sure); choose(s, v, save); } else turnTo(p, () => choose(s, v, save)); }
  function stepAya(d) {
    if (!ready) return; let { s, v } = at; v += d;
    if (v < 1) { if (s === 1) return toast(t('mq.first')); s--; v = surah(s).ayas; } else if (v > surah(s).ayas) { if (s === 114) return toast(t('mq.last')); s++; v = 1; }
    const a = now(); if (a?.playing) { follow = true; playFrom(index, s, v); } else goAya(s, v);
  }
  function paintHead() {
    const x = surah(at.s), ps = pagesOf(at.p); cartA.textContent = /^(ur|ar)$/.test(getLang()) ? x.ar : t('mq.surah', { s: x.name }); cartB.textContent = t('mq.ayaOf', { v: at.v, n: x.ayas });
    where.textContent = `${full ? `${cartA.textContent} ${at.s}:${at.v} · ` : ''}${ps.length > 1 ? t('mq.pages', { a: ps[0], b: ps[1], n: PAGES }) : t('mq.page', { a: ps[0], n: PAGES })} · ${t('qr.juz', { n: juzOf(index.juz, at.s, at.v) })}`;
    prevB.disabled = target(-1) == null; nextB.disabled = target(1) == null;
  }
  const trNow = () => trs.find(x => x.id === dep.trChoice(trs)) || null;
  let trJob = 0;
  async function paintTr() {
    const my = ++trJob, { s, v } = at, tr = trNow(), ref = `${name(s)} ${s}:${v}`;
    trPill.lastChild.textContent = tr ? t('mq.trOf', { l: t('mq.l.' + tr.lang) }) : t('mq.arabicOnly');
    if (!tr) trBody.replaceChildren(h('p.mq-trtext.muted', t('mq.trPick'))); else {
      try {
        const x = (await dep.loadTr(tr.id, s))[v - 1]; if (my !== trJob || !alive) return;
        trBody.replaceChildren(h('p.mq-trtext', { lang: tr.lang, dir: tr.dir }, Array.isArray(x) ? x[0] : x), Array.isArray(x) ? h('p.mq-trfn', { lang: tr.lang, dir: tr.dir }, x[1]) : '',
          h('p.mq-trsrc', h('b', ref), ' · ', h('a', { href: tr.url, target: '_blank', rel: 'noopener' }, tr.title), ` · ${tr.version} · QuranEnc.com`));
      } catch { if (my === trJob && alive) trBody.replaceChildren(h('p.mq-trtext.muted', t('qr.trError'))); }
    }
    if (my !== trJob || !alive) return; const m = dep.isMarked(s, v), f = favs().some(([a, b]) => a === s && b === v);
    const act = (key, ic, label, on, pressed) => h('button.mq-act', { type: 'button', 'data-act': key, 'aria-label': label, title: label, onclick: on, ...(pressed === undefined ? {} : { 'aria-pressed': String(pressed) }) }, icon(ic));
    trActs.replaceChildren(act('play', 'play', t('qa.playV'), () => { follow = true; playFrom(index, at.s, at.v); }), act('mark', 'bookmark', t('mq.markAya'), () => { toast(t(dep.toggleMark(at.s, at.v) ? 'qr.marked' : 'qr.unmarked')); paintTr(); }, m),
      act('fav', 'heart', t('mq.fav'), () => { toggleFav(at.s, at.v); paintTr(); }, f), act('tafsir', 'quran', t('qt.title'), () => sheet(dep.tafsir(at.s, at.v))), act('copy', 'copy', t('hd.copy'), () => shareAya(true)), act('share', 'share', t('share'), () => shareAya(false)),
      h('a.mq-act.wide', { href: `/quran/${s}#v-${v}`, 'data-act': 'open' }, icon('book'), h('span', t('mq.openSurah'))));
  }
  const toggleFav = (s, v) => { const on = flip(FAVS, favs(), ([a, b]) => a === s && b === v, [s, v]); toast(t(on ? 'mq.favOn' : 'mq.favOff')); return on; };
  async function shareAya(copy) {
    const { s, v } = at, url = `${location.origin}/quran/${s}#v-${v}`, ref = `${name(s)} ${s}:${v}`;
    try {
      const ar = (await dep.loadSurah(s))[v - 1], tr = trNow(), x = tr && [(await dep.loadTr(tr.id, s))[v - 1]].flat()[0], text = [ar, x, `— ${ref}${tr ? ` · ${tr.title} (QuranEnc.com)` : ''}`].filter(Boolean).join('\n\n');
      if (!copy && navigator.share) await navigator.share({ title: ref, text, url }); else { await navigator.clipboard.writeText(copy ? text : url); toast(t(copy ? 'qr.copied' : 'hd.linkCopied')); }
    } catch (e) { if (e?.name !== 'AbortError') toast(t('hd.copyNo'), true); }
  }

  // ---- settings ----
  function setStep(d) { const n = Math.max(0, Math.min(STEPS.length - 1, step + d)); if (n === step) return; step = n; keep(); layout(); keepSeen(); }
  function setTheme(id, mode = false) { theme = themeOf(id); if (id !== 'black') light = id; keep(); dress(); layout(); if (mode) setNight(id === 'black'); }
  function setView(v) { view = v; keep(); if (v === 'two') at.p = right(at.p); layout(); if (ready) paintHead(); }
  function setFull(on) {
    if (on === full) return; full = on; root.classList.toggle('full', on); document.documentElement.classList.toggle('mq-lock', on);
    // the page around it moves in with an effect, which would hold a fixed box: while full, the reader stands on its own
    if (on) { root.replaceWith(seat); document.body.append(root); } else seat.replaceWith(root);
    const el = document.documentElement;
    if (on) el.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {});
    layout(); if (ready) { paintHead(); keepSeen(); } if (!on) root.scrollIntoView({ block: 'start' });
  }

  // ---- sheets ----
  const box = (key, title, ic, build) => sheet((() => { let c = null; modal((el, close) => { c = close; el.classList.add('qn-sheet', 'mq-sheet'); el.dataset.sheet = key; el.append(h('div.qn-shead', h('h2', art(ic), title), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x')))); build(el, close); }); return c; })());
  const seg = (label, opts, cur, pick) => { const g = h('div.mq-seg', { role: 'group', 'aria-label': label }); const paint = v => { for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); }; for (const [v, x] of opts) g.append(h('button', { type: 'button', 'data-v': v, onclick: () => { paint(v); pick(v); } }, x)); paint(cur); return g; };
  function indexSheet() {
    if (!index) return;
    box('index', t('mq.t.index'), 'index', (el, close) => {
      const to = (s, v) => { close(); goAya(s, v); }, pg = (s, v) => t('mq.pg', { n: pageOf(mu.starts, s, v) });
      const rows = index.surahs.map(x => h('button.mq-row', { type: 'button', 'data-s': x.n, onclick: () => to(x.n, 1) }, h('b.mq-rn', x.n), h('span.grow', h('b', x.name), h('small', `${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })} · ${pg(x.n, 1)}`)), h('span.mq-rar', { lang: 'ar' }, x.ar)));
      const norm = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
      const find = h('input', { type: 'search', placeholder: t('qr.find'), 'aria-label': t('qr.find'), oninput: () => { const raw = find.value.trim(), q = norm(raw); rows.forEach((r, i) => { const x = index.surahs[i]; r.hidden = !(!raw || String(x.n) === raw || (q && (norm(x.name).includes(q) || norm(x.en).includes(q))) || x.ar.includes(raw)); }); } });
      const juz = h('div.mq-juz', ...index.juz.map(([s, v], i) => h('button.mq-row', { type: 'button', 'data-j': i + 1, onclick: () => to(s, v) }, h('span.grow', h('b', t('qr.juz', { n: i + 1 })), h('small', `${index.surahs[s - 1].name} ${s}:${v} · ${pg(s, v)}`)))));
      const num = h('input', { type: 'number', min: 1, max: PAGES, inputmode: 'numeric', value: at.p, 'aria-label': t('mq.pageNo') }), range = h('input', { type: 'range', min: 1, max: PAGES, value: at.p, 'aria-label': t('mq.pageNo') }), tell = h('p.small.muted.center');
      const sync = v => { const p = Math.max(1, Math.min(PAGES, Math.floor(+v) || 1)), [s, a] = mu.starts[p - 1]; tell.textContent = `${index.surahs[s - 1].name} ${s}:${a} · ${t('qr.juz', { n: juzOf(index.juz, s, a) })}`; return p; };
      num.addEventListener('input', () => { range.value = sync(num.value); }); range.addEventListener('input', () => { num.value = sync(range.value); }); sync(at.p);
      const page = h('form.mq-pagego', { onsubmit: e => { e.preventDefault(); const p = sync(num.value); close(); turnTo(p, () => choose(...mu.starts[p - 1])); } }, h('label', t('mq.pageNo'), num), range, tell, h('button.btn.gold', { type: 'submit' }, t('mq.openPage')));
      const parts = { surah: h('div', find, h('div.mq-list', ...rows)), juz, page }, showPart = k => { for (const [q, e] of Object.entries(parts)) e.hidden = q !== k; };
      el.append(seg(t('mq.t.index'), [['surah', t('qn.surah')], ['juz', t('mq.juz')], ['page', t('mq.pageW')]], 'surah', showPart), ...Object.values(parts)); showPart('surah');
      requestAnimationFrame(() => { const r = rows[at.s - 1]; r.classList.add('cur'); r.scrollIntoView({ block: 'center' }); });
    });
  }
  function searchSheet() {
    box('search', t('mq.t.search'), 'search', (el, close) => {
      const out = h('div.mq-list', { 'aria-live': 'polite' }), q = h('input', { type: 'search', placeholder: t('mq.searchPh'), 'aria-label': t('mq.t.search') });
      const hit = (s, v, ar, tx, tr) => h('button.mq-hit', { type: 'button', 'data-hit': `${s}:${v}`, onclick: () => { close(); goAya(s, v); } }, h('small', `${index.surahs[s - 1].name} ${s}:${v} · ${t('mq.pg', { n: pageOf(mu.starts, s, v) })}`), ar ? h('span.mq-hitar', { lang: 'ar', dir: 'rtl' }, ar) : null, tx ? h('span.mq-hittr', { lang: tr.lang, dir: tr.dir }, tx) : null);
      let job = 0;
      const run = async () => {
        const my = ++job, x = q.value.trim(), ref = /^(\d{1,3})\s*[:.\s-]\s*(\d{1,3})$/.exec(x), low = x.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, ''); if (!x) return out.replaceChildren(h('p.muted.center', t('mq.searchHelp')));
        if (ref) { const s = +ref[1], v = +ref[2]; if (s >= 1 && s <= 114 && v >= 1 && v <= surah(s).ayas) { const a = await dep.loadSurah(s).catch(() => null); if (my === job) out.replaceChildren(hit(s, v, a?.[v - 1])); } else out.replaceChildren(h('p.muted.center', t('qr.vnone'))); return; }
        const names_ = index.surahs.filter(a => String(a.n) === x || (low.length > 1 && (a.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '').includes(low) || a.en.toLowerCase().replace(/[^a-z0-9]/g, '').includes(low))) || (x.length > 1 && a.ar.includes(x)));
        const rows = names_.map(a => h('button.mq-row', { type: 'button', 'data-s': a.n, onclick: () => { close(); goAya(a.n, 1); } }, h('b.mq-rn', a.n), h('span.grow', h('b', a.name), h('small', a.en)), h('span.mq-rar', { lang: 'ar' }, a.ar)));
        if (/^\d+$/.test(x)) { if (+x >= 1 && +x <= PAGES) rows.push(h('button.mq-row', { type: 'button', 'data-page': x, onclick: () => { close(); turnTo(+x, () => choose(...mu.starts[+x - 1])); } }, h('b.mq-rn', '📖'), h('span.grow', h('b', t('mq.page', { a: x, n: PAGES }))))); return out.replaceChildren(...rows); }
        if (x.length < 2) return out.replaceChildren(...rows);
        out.replaceChildren(...rows, h('div.skeleton'));
        try {
          const tr = trNow(), [a, b] = await Promise.all([dep.loadAll(), tr ? dep.loadTrText(tr.id).catch(() => null) : null]); if (my !== job || !alive) return;
          const of = l => Object.fromEntries(l.map((y, i) => [i + 1, y])), { hits, more } = searchQuran(x, of(a), b && of(b));
          out.replaceChildren(...rows, h('p.small.muted', hits.length ? t(more ? 'qr.vmore' : hits.length === 1 ? 'qr.vfound1' : 'qr.vfound', { n: hits.length }) : t('qr.vnone')), ...hits.map(({ s, v }) => hit(s, v, a[s - 1][v - 1], b && [b[s - 1][v - 1]].flat()[0], tr)));
        } catch { if (my === job) out.replaceChildren(...rows, h('p.muted.center', t('qr.error'))); }
      };
      q.addEventListener('input', debounce(run, 350));
      el.append(h('form.mq-find', { role: 'search', onsubmit: e => { e.preventDefault(); run(); } }, q, h('button.btn.gold.sm', { type: 'submit' }, t('qr.vgo'))), out); run();
    });
  }
  function savedSheet() {
    box('saved', t('mq.saved'), 'bookmark', (el, close) => {
      const body = h('div');
      const paint = () => {
        const p = G.two ? pageOf(mu.starts, at.s, at.v) : at.p, a = `${name(at.s)} ${at.s}:${at.v}`, big = (key, ic, text, on, f) => h('button.mq-big', { type: 'button', 'data-k': key, 'aria-pressed': String(on), onclick: () => { f(); paint(); paintTr(); } }, art(ic), h('span', text));
        const list = (key, title, items) => (items.length ? h('section', { 'data-list': key }, h('h3', title), h('div.mq-list', ...items)) : null);
        const row = (id, title, sub, open, off) => h('div.mq-row', { 'data-id': id }, h('button.grow', { type: 'button', onclick: () => { close(); open(); } }, h('b', title), h('small', sub)), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('mq.remove'), title: t('mq.remove'), onclick: () => { off(); paint(); paintTr(); } }, icon('x')));
        const ayat = dep.marks().filter(([s, v]) => int(s, 1, 114) && int(v, 1, surah(s).ayas)), ref = (s, v) => [`${name(s)} ${s}:${v}`, t('mq.pg', { n: pageOf(mu.starts, s, v) })];
        body.replaceChildren(h('div.mq-bigs', big('aya', 'bookmark', t('mq.bmAya', { a }), dep.isMarked(at.s, at.v), () => dep.toggleMark(at.s, at.v)), big('page', 'index', t('mq.bmPage', { n: p }), pageMarks().includes(p), () => flip(PMARKS, pageMarks(), y => y === p, p)), big('fav', 'heart', t('mq.favAya'), favs().some(([s, v]) => s === at.s && v === at.v), () => flip(FAVS, favs(), ([s, v]) => s === at.s && v === at.v, [at.s, at.v]))),
          ...[list('marks', t('mq.lMarks'), ayat.map(([s, v]) => row(`${s}:${v}`, ...ref(s, v), () => goAya(s, v), () => dep.toggleMark(s, v)))), list('pages', t('mq.lPages'), pageMarks().map(q => row(q, t('mq.page', { a: q, n: PAGES }), `${name(mu.starts[q - 1][0])} ${mu.starts[q - 1].join(':')}`, () => turnTo(q, () => choose(...mu.starts[q - 1])), () => flip(PMARKS, pageMarks(), y => y === q, q)))),
            list('favs', t('mq.lFavs'), favs().map(([s, v]) => row(`${s}:${v}`, ...ref(s, v), () => goAya(s, v), () => flip(FAVS, favs(), ([a2, b2]) => a2 === s && b2 === v, [s, v]))))].filter(Boolean));
      };
      paint(); el.append(body);
    });
  }
  function trSheet() {
    box('translation', t('mq.t.translation'), 'translate', el => {
      const cur = dep.trChoice(trs), list = h('div.mq-list'), opt = (id, title, sub, lang) => h('button.mq-row', { type: 'button', 'data-tr': id, 'aria-pressed': String(id === cur), onclick: e => { dep.setTr(id); for (const b of list.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); paintTr(); } }, h('span.grow', h('b', { lang }, title), sub ? h('small', sub) : null), icon('check', 'mq-ok'));
      list.append(...trs.map(x => opt(x.id, TR_NAME[x.lang] || x.lang, `${x.title} · ${x.version} · QuranEnc.com`, x.lang)), opt('none', t('mq.arabicOnly'), t('mq.arabicOnlySub')));
      el.append(list, h('p.small.muted', t('mq.trNote')), h('button.btn.ghost', { type: 'button', onclick: () => sheet(audioSheet(index, { s: at.s, v: at.v })) }, icon('headphones'), t('mq.trHear')));
    });
  }
  function sizeSheet() {
    box('size', t('mq.t.size'), 'size', el => {
      const dots = h('div.mq-dots', ...STEPS.map((_, i) => h('i', { 'data-i': i }))), sample = h('p.mq-sample', { lang: 'ar', dir: 'rtl' }, mu.bismillah), note = h('p.small.muted.center');
      const paint = () => { [...dots.children].forEach((x, i) => x.classList.toggle('on', i <= step)); sample.style.fontSize = px(20 * STEPS[step]); note.textContent = step ? t('mq.sizeFlow') : t('mq.sizePrint'); less.disabled = !step; more.disabled = step === STEPS.length - 1; };
      const less = h('button.mq-sz', { type: 'button', 'data-sz': '-', 'aria-label': t('mq.smaller'), onclick: () => { setStep(-1); paint(); } }, 'A−'), more = h('button.mq-sz', { type: 'button', 'data-sz': '+', 'aria-label': t('mq.larger'), onclick: () => { setStep(1); paint(); } }, 'A+');
      el.append(h('div.mq-szrow', less, dots, more), sample, note, h('h3', t('mq.view')), seg(t('mq.view'), [['two', t('mq.two')], ['one', t('mq.one')]], G.two ? 'two' : 'one', setView)); paint();
    });
  }
  function colourSheet() {
    box('colours', t('mq.t.colours'), 'palette', el => {
      const grid = h('div.mq-cols', ...THEMES.map(x => h('button.mq-col', { type: 'button', 'data-c': x.id, 'aria-pressed': String(x.id === theme.id), onclick: e => { setTheme(x.id); for (const b of grid.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, h('i', { style: `background:${x.paper};color:${x.ink};border-color:${x.band}` }, 'ٱللَّه'), h('span', t('mq.c.' + x.id)))));
      el.append(grid);
    });
  }
  function moreSheet() {
    box('more', t('mq.t.more'), 'more', (el, close) => {
      const x = progress(), pc = Math.min(1, x.today / x.goal), week = Array.from({ length: 7 }, (_, i) => x.d[dayKey(6 - i)]?.length || 0), top = Math.max(x.goal, ...week), all = new Set(Object.values(x.d).flat()).size;
      const loc = { hi: 'hi-IN', ur: 'ur-PK', ar: 'ar', en: 'en-IN' }[getLang()] || 'en-IN', day = i => new Date(dayKey(6 - i) + 'T00:00:00Z').toLocaleDateString(loc, { weekday: 'short', timeZone: 'UTC' });
      const goal = h('select', { 'aria-label': t('mq.goal'), onchange: () => { set(DAYS, { ...get(DAYS, {}), goal: +goal.value }); close(); moreSheet(); } }, ...GOALS.map(n => h('option', { value: n }, t('mq.goalN', { n })))); goal.value = String(x.goal);
      const link = (key, ic, label, f) => h('button.mq-row', { type: 'button', 'data-m': key, onclick: () => { close(); f(); } }, icon(ic), h('span.grow', h('b', label)), icon('chev', 'mq-go')), hr = heard(), list = history_().slice(0, 12);
      el.append(h('section.mq-prog', h('div.mq-ring', { style: `--p:${pc}`, role: 'img', 'aria-label': t('mq.todayN', { n: x.today, g: x.goal }) }, h('b', `${x.today}/${x.goal}`)), h('div.grow', h('h3', t('mq.today')), h('p.small.muted', t('mq.todayN', { n: x.today, g: x.goal })), h('p.small', t('mq.streak', { n: x.streak }), ' · ', t('mq.pages60', { n: all }))), h('label', t('mq.goal'), goal)),
        h('div.mq-week', { 'aria-label': t('mq.week'), role: 'img' }, ...week.map((n, i) => h('span', h('i', { style: `height:${Math.round((n / top) * 100)}%`, title: t('mq.pagesN', { n }) }), h('small', day(i))))),
        h('div.mq-list', ...[hr ? link('heard', 'headphones', t('mq.contListen', { s: name(hr.s), v: `${hr.s}:${hr.v}` }), () => { follow = true; playFrom(index, hr.s, Math.min(hr.v, surah(hr.s).ayas)); }) : null, link('offline', 'download', t('mq.offline'), () => dep.offline()), link('tafsir', 'quran', t('qt.title'), () => sheet(dep.tafsir(at.s, at.v))), link('share', 'share', t('mq.sharePage'), () => sharePage())].filter(Boolean)),
        h('h3', t('mq.history')), list.length ? h('div.mq-list.mq-hist', ...list.map(q => h('button.mq-row', { type: 'button', 'data-h': q.p, onclick: () => { close(); goAya(q.s, q.v); } }, h('span.grow', h('b', `${name(q.s)} ${q.s}:${q.v}`), h('small', `${t('mq.pg', { n: q.p })} · ${new Date(q.t).toLocaleString(loc, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`)), icon('chev', 'mq-go')))) : h('p.small.muted', t('mq.noHistory')),
        h('p.small.muted.mq-credit', t('mq.credit'), ' ', h('a', { href: '/data/quran/mushaf/LICENSE.txt', target: '_blank' }, t('mq.licence'))));
    });
  }
  async function sharePage() { const p = pagesOf(at.p)[0], url = `${location.origin}/quran?p=${p}`; try { if (navigator.share) await navigator.share({ title: `${t('qr.title')} · ${t('mq.page', { a: p, n: PAGES })}`, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch (e) { if (e?.name !== 'AbortError') toast(t('hd.copyNo'), true); } }

  // ---- sound: the recited ayah is marked and the book follows it ----
  let lastSung = '';
  const onSound = a => {
    const on = !!a?.playing, fb = fullBar.querySelector('[data-fb="play"]'); playIc.replaceChildren(icon(on ? 'pause' : 'play')); playT.textContent = t(on ? 'qa.pause' : 'mq.audio'); playB.classList.toggle('on', on); fb.replaceChildren(icon(on ? 'pause' : 'play'));
    if (!ready) return; const key = a?.v ? `${a.s}:${a.v}` : '';
    for (const e of [slotL.firstChild, slotR.firstChild]) if (e) mark_(e);
    if (key && key !== lastSung) { if (pagesOf(at.p).includes(pageOf(mu.starts, a.s, a.v))) follow = true; if (follow && !drag?.on) goAya(a.s, a.v); }
    lastSung = key;
  };

  // ---- start ----
  const keys = e => {
    if (!ready || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('.overlay') || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    if (e.key === 'Escape' && full) return setFull(false);
    const r = stage.getBoundingClientRect(); if (r.bottom < 80 || r.top > innerHeight - 80) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(-1); }
  };
  let sized = 0; const onSize = () => { clearTimeout(sized); sized = setTimeout(() => { if (!alive) return; const n = measureBook(); if (!G || n.key !== G.key || n.tilt !== G.tilt || n.height !== G.height) layout(); if (ready) paintHead(); }, 120); };
  const onFs = () => { if (!document.fullscreenElement && full) setFull(false); };
  addEventListener('resize', onSize); document.addEventListener('keydown', keys); document.addEventListener('fullscreenchange', onFs);
  const offSound = onAudio(onSound);
  ctx.cleanup(() => {
    alive = false; clearTimeout(dwell); clearTimeout(idleT); clearTimeout(sized); cancelAnimationFrame(raf); offSound();
    removeEventListener('resize', onSize); document.removeEventListener('keydown', keys); document.removeEventListener('fullscreenchange', onFs); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (full) { root.remove(); document.documentElement.classList.remove('mq-lock'); if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {}); }
  });
  async function start() {
    wait.className = 'mq-wait'; wait.replaceChildren(h('div.mq-spin'), h('span', t('mq.loading')));
    try {
      const q = new URLSearchParams(location.search), wanted = /^(\d{1,3}):(\d{1,3})$/.exec(q.get('v') || ''), pq = +(q.get('p') || 0);
      [index, mu] = await Promise.all([dep.loadIndex(), loadMushaf()]); if (!alive) return;
      const last = dep.lastRead(), ok = x => x && int(x.s, 1, 114) && int(x.v, 1, surah(x.s).ayas), a = now();
      let to = wanted && { s: +wanted[1], v: +wanted[2] }; if (!ok(to)) to = int(pq, 1, PAGES) ? (ok(last) && pageOf(mu.starts, last.s, last.v) === pq ? last : { s: mu.starts[pq - 1][0], v: mu.starts[pq - 1][1], p: pq }) : a?.playing && a.v ? a : ok(last) ? last : { s: 1, v: 1 };
      at.s = to.s; at.v = to.v; at.p = to.p || pageOf(mu.starts, to.s, to.v);
      await Promise.all([loadFont(), ensure(pagesOf(at.p))]); if (!alive) return;
      space = measure('ب ب') - 2 * measure('ب'); ready = true; root.classList.add('ready'); wait.hidden = true; if (G.two) at.p = right(at.p); layout(); paintHead(); onSound(now()); stay();
      paintTr(); dep.loadTrIndex().then(l => { if (alive) { trs = l; paintTr(); } }).catch(() => {});
      let seen = true; try { seen = sessionStorage.getItem('mq.hint') === '1'; sessionStorage.setItem('mq.hint', '1'); } catch { /* private mode */ }
      if (!seen) setTimeout(() => { if (alive && scrollY < 200) { hint(true, 1, 1); setTimeout(() => hint(false), 900); } }, 1600);
    } catch (e) {
      console.warn('mushaf', e?.message); if (!alive) return; wait.hidden = false; wait.className = 'mq-wait bad';
      wait.replaceChildren(icon('alert'), h('p', t('mq.failed')), h('button.btn.gold.sm', { type: 'button', onclick: start }, t('retry')));
    }
  }
  dress();
  return { el: root, start: () => { layout(); start(); }, go: goAya, at };
}
