// The hadith collections as an open book (/hadith/<collection>/<book>), made like the Quran reader: js/openbook.js turns
// the pages (finger, corners, buttons, keys, with the sound of paper), ten colours, seven sizes, one or two pages, full
// screen. js/hadithpages.js lays the hadith on pages for the chosen size. After the last page of a chapter the next
// chapter follows, before the first page the one before, so a whole collection can be read page after page.
// The Arabic is shown exactly as in the data. "Arabic only", or a translation under each hadith: only translations listed
// in /data/hadith/tr.json are offered, and only ones whose licence allows it are put there (docs/HADITH_DATA.md).
// HadeethEnc.com (the ninth collection, and its translations under some hadith of al-Bukhari and Muslim): under the book
// each text links to its HadeethEnc page; in the ninth collection the explanation and the lessons follow, in the language
// of the translation chosen (Arabic with "Arabic only").
// Kept on this device: colours, size, translation, and the last hadith read of each collection.
import { t, getLang } from './i18n.js';
import './i18n.mushaf.js';
import './i18n.hadithbook.js';
import { h, icon, toast, debounce } from './ui.js';
import { arNum, firstOn, hadithPages, numWidth, pageOfHadith } from './hadithpages.js';
import { STEPS, get, openBook, px, roundBtn, seg, set, smallBtn, soundBtn, toolBtn } from './openbook.js';
import { art } from './mushaflook.js';
import { COLLECTIONS, bookMatches, bookTitle, findBook, heLink, loadAll, loadBook, loadHeMap, loadSharh, loadTr, loadTrList, searchHadith, sourceOf } from './hadith.js';
import { foldTr } from './quransearch.js';
import { pills } from './night.js';

const SET = 'alfrzo.hadith.book', LAST = 'alfrzo.hadith.last', FONT = 'AmiriBook', EM = 15;   // EM: the width of the text at the smallest size, in em
export const lastHadith = c => { const x = (get(LAST, {}) || {})[c]; return Array.isArray(x) && Number.isInteger(x[0]) && Number.isFinite(x[1]) ? x : null; };   // [book, number]
const TR_NAME = { hi: 'हिन्दी', ur: 'اردو', en: 'English' };

let font = null;
function loadFont() {   // Amiri (SIL Open Font License, public/fonts/Amiri-OFL.txt), kept with the site so that it is there offline too
  const face = (f, range) => new FontFace(FONT, `url(/fonts/Amiri-6.0-${f}.woff2) format("woff2")`, { unicodeRange: range }).load().then(x => { document.fonts.add(x); });
  font ||= Promise.all([face('arabic', 'U+600-6FF, U+750-77F, U+8A0-8FF, U+200C-200E, U+FB50-FDFF, U+FE70-FEFC'), face('latin', 'U+20-7E, U+A0-FF, U+2013-2014, U+2018-201E, U+2026')]).catch(e => { font = null; throw e; });
  return font;
}
const ruler = document.createElement?.('canvas').getContext?.('2d'), widths = new Map();
const em = (family, x, weight = '') => { const k = weight + family + '|' + x; let w = widths.get(k); if (w === undefined) { ruler.font = `${weight}100px ${family}`; widths.set(k, w = ruler.measureText(x).width / 100); } return w; };
// "(1)", "." or "}" alone: a page gives such signs their wider Arabic form, a canvas does not, so they are measured on the page
function sign(x) {
  let w = widths.get('|' + x); if (w !== undefined) return w;
  const e = h('span', { style: `position:absolute;visibility:hidden;white-space:pre;font:100px ${FONT}`, lang: 'ar', dir: 'rtl' }, x); document.body.append(e); w = e.getBoundingClientRect().width / 100; e.remove(); widths.set('|' + x, w); return w;
}
const measure = x => (x !== ' ' && !/[\u0620-\u064a]/.test(x) ? sign(x) : em(FONT, x));

// dep: { sheet(close), card(c, b, n, text) -> the hadith with its buttons, isMarked(c, n), toggleMark(c, b, n), marks(), go(path), title(text), list() }
export function hadithReader(ctx, dep, c, index) {
  const root = h('section.mq.hb', { 'aria-label': t('hb.title'), 'data-c': c });
  const arName = COLLECTIONS.find(([k]) => k === c)[1], name = t('hd.c.' + c), books = index.books, single = books.length === 1;
  const before = []; let total = 0; for (const b of books) { before.push(total); total += b.count; }
  const saved = get(SET, {}) || {}, font_ = { family: FONT, asc: 1.1, desc: 0.6 };
  let segs = [], space = 0.25, trs = [], heMap = null, trId = typeof saved.tr === 'string' ? saved.tr : 'none', builtFor = '';
  const at = { p: 1, pos: 0, n: 0 }, rowsOf = new Map(), trOf = new Map();
  const trNow = () => trs.find(x => x.id === trId && x.c.includes(c)) || null;
  const latin = () => getComputedStyle(root).fontFamily || 'sans-serif';
  const titleOf = b => (single ? '' : bookTitle(b, getLang())) || name, tFam = /^(ur|ar)$/.test(getLang()) ? FONT : '', tDir = tFam ? 'rtl' : 'ltr';   // tFam: the letters of the chapter's name on a page

  // ---- the parts ----
  const cartA = h('b.mq-sname', /^(ur|ar)$/.test(getLang()) ? arName : name), cartB = h('span.mq-ayaof');
  const cart = roundBtn('.mq-cart', t('hb.index'), () => indexSheet(), h('span.mq-cartin', cartA, cartB));
  const head = h('div.mq-head', roundBtn('.mq-round.mq-ayap', t('hb.hPrev'), () => step(-1), icon('chev', 'flipx')), cart, roundBtn('.mq-round.mq-ayan', t('hb.hNext'), () => step(1), icon('chev')));
  const where = h('p.mq-where', { 'aria-live': 'polite' }), under = h('div.mq-line', where, soundBtn(f => dep.sheet(f)));
  const prevB = h('button.mq-turn.prev', { type: 'button', onclick: () => go(-1) }, art('back2'), h('span', t('mq.prev'))), nextB = h('button.mq-turn.next', { type: 'button', onclick: () => go(1) }, h('span', t('mq.next')), art('next2'));
  const bar = h('div.mq-bar', prevB, h('button.mq-play', { type: 'button', onclick: () => B.ready && indexSheet('number') }, h('span.mq-playic', icon('search')), h('span', t('hb.number'))), nextB);
  const tool = (key, ic, f, more = '') => toolBtn(key, ic, () => { if (B.ready || key === 'mode') f(); }, more);
  const modeB = tool('mode', 'moon', () => B.dark());
  const tools = h('div.mq-tools', { role: 'toolbar', 'aria-label': t('mq.tools') },
    tool('bookmark', 'bookmark', () => savedSheet()), tool('search', 'search', () => searchSheet()), tool('translation', 'translate', () => trSheet(), '1'), tool('size', 'size', () => B.sizeSheet(), '1'), modeB,
    tool('chapters', 'index', () => indexSheet()), tool('books', 'books', () => booksSheet()), tool('colours', 'palette', () => B.colourSheet()), tool('full', 'full', () => B.setFull(!B.full)), tool('more', 'more', () => moreSheet()));
  const pill = h('button.mq-trpill', { type: 'button', onclick: () => B.ready && trSheet() }, icon('globe'), h('span', t('mq.arabicOnly'))), body = h('div.mq-trbody');
  const box_ = h('div.mq-tr.hb-one', pill, body);
  const fullBar = h('div.mq-fullbar', smallBtn('prev', t('mq.prev'), () => go(-1), art('back2')), smallBtn('minus', t('mq.smaller'), () => B.setStep(-1), 'A−'), smallBtn('translation', t('mq.t.translation'), () => trSheet(), art('translate')),
    smallBtn('plus', t('mq.larger'), () => B.setStep(1), 'A+'), smallBtn('colours', t('mq.t.colours'), () => B.colourSheet(), art('palette')), smallBtn('exit', t('mq.exitFull'), () => B.setFull(false), icon('x')), smallBtn('next', t('mq.next'), () => go(1), art('next2')));

  // ---- chapters on pages: segs = the chapters laid out so far, side by side; a page number runs through them ----
  const segOf = p => segs.find(s => p >= s.from && p < s.from + s.size) || null;
  const pageAt = p => { const s = segOf(p); return s ? s.pages[p - s.from] || null : null; };
  const has = p => { if (!segs.length) return false; const a = segs[0], z = segs[segs.length - 1]; return p < a.from ? a.pos > 0 : p < z.from + z.size || z.pos < books.length - 1; };
  async function rows(pos) {
    const b = books[pos].n, tr = trNow(), k = tr && `${tr.id}|${b}`;
    const [r, x] = await Promise.all([rowsOf.get(pos) || loadBook(c, b), tr ? trOf.get(k) || loadTr(tr.id, c, b) : null]);
    rowsOf.set(pos, r); if (tr) trOf.set(k, x); return r;
  }
  const have = pos => { const tr = trNow(); return rowsOf.has(pos) && (!tr || trOf.has(`${tr.id}|${books[pos].n}`)); };
  function build(pos, from) {
    const g = B.places('L'), fs = (g.w / EM) * STEPS[B.step], tr = trNow(), fam = latin(), uf = tr?.lang === 'ur' ? '"Noto Nastaliq Urdu",serif' : fam, b = books[pos];
    const pages = hadithPages({ rows: rowsOf.get(pos), title: single ? '' : titleOf(b), width: g.w, height: g.th, fs, space, measure, small: { fs: Math.min(fs * 0.86, g.w / 11), measure: x => em(tFam || fam, x, '700 '), space: 0.28 },
      tr: tr ? { rows: trOf.get(`${tr.id}|${b.n}`) || {}, fs: fs * (tr.lang === 'ur' ? 0.72 : 0.74), line: tr.lang === 'ur' ? 2.1 : 1.5, measure: x => em(uf, x), space: em(uf, ' ') || 0.25 } : null });
    return { pos, b: b.n, from, pages, size: B.two && pages.length % 2 ? pages.length + 1 : pages.length, fs, small: Math.min(fs * 0.86, g.w / 11), fam: tFam || fam, tr: tr && { lang: tr.lang, dir: tr.dir, fs: fs * (tr.lang === 'ur' ? 0.72 : 0.74), line: tr.lang === 'ur' ? 2.1 : 1.5, fam: uf } };
  }
  // the chapters that hold these pages are fetched and laid out
  async function ensure(ps) {
    for (const p of ps) for (let i = 0; i < 9 && has(p) && !segOf(p); i++) {
      const back = p < segs[0].from, was = segs, pos = back ? segs[0].pos - 1 : segs[segs.length - 1].pos + 1;
      if (!have(pos)) { await rows(pos); if (segs !== was) continue; }      // meanwhile the book was laid out anew, or grew
      if (back) { const s = build(pos, 0); s.from = segs[0].from - s.size; segs = [s, ...segs]; } else { const z = segs[segs.length - 1]; segs = [...segs, build(pos, z.from + z.size)]; }
    }
  }
  function relaid() {   // another size, view or translation: the same hadith, on its new page
    const k = `${B.G.key}|${B.step}|${trNow()?.id || ''}`; if (k === builtFor && segs.length) return;
    builtFor = k; const s = build(at.pos, 1); segs = [s]; at.p = 1 + pageOfHadith(s.pages, at.n);
  }

  // ---- the words of a page ----
  const names = p => { const s = segOf(p); return pageAt(p) ? [arName, single ? '' : `الكتاب ${arNum(s.b)}`] : ['', '']; };
  const no = p => { const s = segOf(p); return pageAt(p) ? String(p - s.from + 1) : ''; };
  const top0 = (pg, s, g, p) => (p - s.from < s.pages.length - 1 ? Math.max(0, (g.th - pg.used) / 2) : 0);   // a full page stands in the middle
  function text(p, side, g) {
    const s = segOf(p), pg = pageAt(p), el = h('div.mq-text', { style: `left:${px(g.x)};top:${px(g.ty)};width:${px(g.w)};height:${px(g.th)};font-size:${px(s.fs)}` }); if (!pg) return el;
    const y0 = top0(pg, s, g, p), line = (cls, l, extra, attrs, ...kids) => h('div.hb-l' + cls, { style: `top:${px(y0 + l.y)};height:${px(l.h)};line-height:${px(l.h)};${extra}`, ...attrs }, ...kids);
    el.append(...pg.map(l => {
      if (l.k === 'head') return line('.mq-sh', l, '', { lang: 'ar', dir: 'rtl' }, h('span', single ? arName : `الكتاب ${arNum(s.b)}`));
      if (l.k === 'title') return line('.hb-t', l, `font-size:${px(s.small)};font-family:${s.fam}`, { lang: getLang(), dir: tDir }, l.text);
      const id = { 'data-h': `${s.pos}:${l.n}` };
      if (l.k === 'tr') return line('.hb-tr', l, `font-size:${px(s.tr.fs)};font-family:${s.tr.fam}`, { ...id, lang: s.tr.lang, dir: s.tr.dir }, l.text);
      return line('.hb-ar', l, '', { ...id, lang: 'ar', dir: 'rtl' }, l.first ? h('b.hb-n', { style: `width:${numWidth(l.n, measure).toFixed(3)}em` }, h('i', arNum(l.n))) : null,
        h('span.mq-in', { style: `word-spacing:${l.gap.toFixed(4)}em;transform:scaleX(${l.sx.toFixed(4)});${l.lead ? `margin-right:${l.lead.toFixed(3)}em` : ''}` }, ...l.words.flatMap((w, i) => (i ? [' ', h('span', w)] : [h('span', w)]))));
    }));
    return el;
  }
  const mark = el => { for (const l of el.querySelectorAll('[data-h]')) l.classList.toggle('on', l.dataset.h === `${at.pos}:${at.n}`); };
  const key = p => { const s = segOf(p); return s.pos === at.pos && pageAt(p)?.some(l => l.n === at.n) ? `${at.pos}:${at.n}` : ''; };
  function draw(x, p, side, { g, base, font: setFont, theme, head: pic }) {
    const s = segOf(p), pg = pageAt(p); if (!pg) return; const y0 = g.ty + top0(pg, s, g, p), fs = s.fs, right = g.x + g.w;
    const other = (fam, size, l, tx, align, xx, weight = '') => { x.font = `${weight}${size}px ${fam}`; const m = x.measureText(tx), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent; x.textAlign = align; x.fillText(tx, xx, y0 + l.y + (l.h - a - d) / 2 + a); };
    for (const l of pg) {
      const y = y0 + l.y;
      if (l.n !== undefined && s.pos === at.pos && l.n === at.n) { x.fillStyle = theme.pick; x.fillRect(g.x - 2, y, g.w + 4, l.h + 0.5); }
      x.fillStyle = theme.ink; x.direction = 'rtl';
      if (l.k === 'head') { const hh = Math.min(l.h * 0.86, fs * 1.9); if (pic) x.drawImage(pic, g.x, y + (l.h - hh) / 2, g.w, hh); setFont(fs * 0.86); x.textAlign = 'center'; x.fillText(single ? arName : `الكتاب ${arNum(s.b)}`, g.x + g.w / 2, base(y, fs * 0.86, l.h)); continue; }
      if (l.k === 'title') { x.direction = tDir; other(s.fam, s.small, l, l.text, 'center', g.x + g.w / 2, '700 '); continue; }
      if (l.k === 'tr') { const rtl = s.tr.dir === 'rtl'; x.direction = s.tr.dir; x.globalAlpha = 0.86; other(s.tr.fam, s.tr.fs, l, l.text, rtl ? 'right' : 'left', rtl ? right : g.x); x.globalAlpha = 1; continue; }
      if (l.first) { const w = numWidth(l.n, measure) * fs, hh = fs * 1.2, yy = y + (l.h - hh) / 2; x.fillStyle = theme.band; x.beginPath(); x.roundRect(right - w, yy, w, hh, hh / 2); x.fill(); x.fillStyle = '#fff8e1'; setFont(fs * 0.72); x.textAlign = 'center'; x.fillText(arNum(l.n), right - w / 2, base(yy, fs * 0.72, hh)); x.fillStyle = theme.ink; }
      setFont(fs); x.textAlign = 'right'; x.save(); x.translate(right - l.lead * fs, base(y, fs, l.h)); x.scale(l.sx, 1);
      let pos = 0; l.words.forEach((w, i) => { x.fillText(w, -pos * fs, 0); pos += l.w[i] + space + l.gap; }); x.restore();
    }
  }

  const B = openBook(ctx, {
    root, at, store: SET, label: t('hb.bookLabel'), loading: t('hb.loading'), font: font_, where: under, fullBar, sheet: f => dep.sheet(f),
    has, got: p => !!segOf(p), ensure, names, no, text, mark, draw, key, headH: g => Math.min(Math.min(g.th * 0.3, (g.w / EM) * STEPS[B.step] * 2.5) * 0.86, (g.w / EM) * STEPS[B.step] * 1.9),
    part: p => { const s = segOf(p); return s ? (before[s.pos] + ((p - s.from + 1) / s.size) * books[s.pos].count) / total : 0; }, scrolls: () => false, relaid,
    turned: () => turned(), shown: () => paintHead(), noPage: t('hb.noPage'), ends: [t('hb.first'), t('hb.last')], quiet: () => false,
    dressed: dark => { modeB.querySelector('.mq-art').replaceWith(art(dark ? 'sun' : 'moon')); modeB.setAttribute('aria-pressed', String(dark)); },
    tap: el => { const a = el.closest('[data-h]'); if (a) { const [pos, n] = a.dataset.h.split(':').map(Number); choose(pos, n); } return !!a; },
    sample: () => arName, sizeNote: () => t('hb.sizeNote'),
  });
  const { box, go, turnTo, pagesOf } = B;
  root.append(h('h1.sr-only', name), pills('.in-page'), head, B.stage, under, bar, tools, box_, fullBar);

  // ---- the current hadith ----
  function turned() { const ps = pagesOf(at.p); for (const p of ps) { const n = firstOn(pageAt(p)); if (n !== null) return choose(segOf(p).pos, n); } }
  function choose(pos, n) {
    at.pos = pos; at.n = n; B.marks(); paintHead(); paintBox();
    const b = books[pos]; set(LAST, { ...(get(LAST, {}) || {}), [c]: [b.n, n] });
    if (new RegExp(`^/hadith/${c}/\\d+$`).test(location.pathname)) { history.replaceState(history.state, '', `/hadith/${c}/${b.n}#h-${n}`); dep.title(`${titleOf(b)} · ${name}`); }
  }
  // to a hadith anywhere in the collection: one leaf turns, whatever lies between
  async function goHadith(pos, n) {
    let s = segs.find(x => x.pos === pos);
    if (!s) {
      const was = segs; try { await rows(pos); } catch { return toast(t('hb.noPage'), true); } if (!B.alive || segs !== was) return;
      const cur = segOf(at.p); if (pos > cur.pos) { s = build(pos, cur.from + cur.size); segs = [cur, s]; } else { s = build(pos, 0); s.from = cur.from - s.size; segs = [s, cur]; }
      B.forget();                                                             // only these two are side by side while the leaf turns
      const only = s; return turnTo(s.from + pageOfHadith(s.pages, n), () => { segs = [only]; B.forget(); choose(pos, n); });
    }
    const p = s.from + pageOfHadith(s.pages, n);
    if (pagesOf(p)[0] === pagesOf(at.p)[0]) { B.settle(); choose(pos, n); } else turnTo(p, () => choose(pos, n));
  }
  async function step(d) {
    if (!B.ready) return; const l = rowsOf.get(at.pos), i = l.findIndex(([n]) => n === at.n) + d; if (l[i]) return goHadith(at.pos, l[i][0]);
    const pos = at.pos + d; if (!books[pos]) return toast(t(d > 0 ? 'hb.last' : 'hb.first')); const was = at.n; let r; try { r = await rows(pos); } catch { return toast(t('hb.noPage'), true); }
    if (B.alive && at.n === was) goHadith(pos, r[d > 0 ? 0 : r.length - 1][0]);
  }
  async function toNumber(n) {   // a number typed by the reader
    let b = null; try { b = Number.isFinite(n) && n > 0 ? await findBook(c, index, n) : null; } catch { toast(t('hd.error'), true); return false; }
    const pos = b ? books.indexOf(b) : -1; if (pos < 0) { toast(t('hd.noNum')); return false; }
    const r = await rows(pos).catch(() => null); if (!r?.some(([x]) => x === n)) { toast(t('hd.noNum')); return false; } goHadith(pos, n); return true;
  }
  function paintHead() {
    const s = segOf(at.p); if (!s) return; const b = books[at.pos], ps = pagesOf(at.p).filter(p => pageAt(p)).map(p => p - s.from + 1);
    cartB.textContent = t('hb.hadithN', { n: at.n }); const pages = s.pages.length;
    where.textContent = `${B.full ? `${cartA.textContent} ${at.n} · ` : ''}${single ? '' : `${titleOf(b)} · ${t('hb.chapterOf', { b: at.pos + 1, n: books.length })} · `}${ps.length > 1 ? t('mq.pages', { a: ps[0], b: ps[1], n: pages }) : t('mq.page', { a: ps[0] || 1, n: pages })}`;
    prevB.disabled = B.target(-1) == null; nextB.disabled = B.target(1) == null;
  }
  // under the book: the chosen hadith once more, in the site's own letter size, with its buttons
  let boxJob = 0;
  function paintBox() {
    const tr = trNow(), b = books[at.pos], row = rowsOf.get(at.pos).find(([n]) => n === at.n); if (!row) return; const x = tr && (trOf.get(`${tr.id}|${b.n}`) || {})[at.n];
    pill.lastChild.textContent = tr ? t('hb.with', { l: TR_NAME[tr.lang] || tr.lang }) : t('mq.arabicOnly');
    const he = c === 'hadeethenc' ? at.n : heMap?.[c]?.[at.n] ?? null, lang = tr?.lang || 'ar';
    const src = x ? h('p.mq-trsrc', h('a', { href: he ? heLink(he, tr.lang) : tr.url, target: '_blank', rel: 'noopener' }, tr.title), ` · ${tr.licence}${tr.version ? ` · ${tr.version}` : ''}`) : '';
    const note = x && c !== 'hadeethenc' && he ? h('p.small.muted.hb-henote', t('hb.heMatch', { id: he })) : '';
    // a translation is chosen, but its source has none for this hadith: say so, and where translated hadith are
    const none = tr && !x ? h('p.small.muted.hb-notr', t('hb.noTr', { l: TR_NAME[tr.lang] || tr.lang }), ' ', c !== 'hadeethenc' && tr.c.includes('hadeethenc') ? h('a', { href: '/hadith/hadeethenc' }, t('hb.trMore')) : '') : '';
    const more = h('div.hb-sharh');
    body.replaceChildren(dep.card(c, b.n, at.n, row[1]), x ? h('p.mq-trtext', { lang: tr.lang, dir: tr.dir }, x) : none, src, note, more);
    if (c !== 'hadeethenc') return;
    const my = ++boxJob, dir = lang === 'ar' || lang === 'ur' ? 'rtl' : 'ltr';
    loadSharh(lang, b.n).then(all => {
      const y = all[at.n]; if (my !== boxJob || !B.alive || !y) return;
      more.replaceChildren(
        y.a || y.g ? h('p.small.muted', { lang, dir }, [y.a, y.g].filter(Boolean).join(' · ')) : '',
        y.e ? h('details.hb-sh', { open: '' }, h('summary', t('hb.sharh')), ...y.e.split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => h('p', { lang, dir }, p))) : '',
        y.h?.length ? h('details.hb-sh', h('summary', t('hb.benefits')), h('ul', { lang, dir }, ...y.h.map(z => h('li', String(z).trim())))) : '',
        h('p.mq-trsrc', h('a', { href: heLink(at.n, lang), target: '_blank', rel: 'noopener' }, t('hb.heOpen')), ` · ${sourceOf(c).licence}`));
    }).catch(() => {});
  }

  // ---- sheets ----
  function indexSheet(first = 'chapters') {
    if (!B.ready) return;
    box('chapters', t('mq.t.chapters'), 'index', (el, close) => {
      const list = books.map((b, i) => h('button.mq-row', { type: 'button', 'data-b': b.n, onclick: async () => { close(); const r = await rows(i).catch(() => null); if (r) goHadith(i, r[0][0]); else toast(t('hb.noPage'), true); } }, h('b.mq-rn', String(b.n)), h('span.grow', h('b', { dir: 'auto' }, titleOf(b)), h('small', t('hd.countB', { n: b.count }), ' · ', h('bdi', { dir: 'ltr' }, `${b.first}–${b.last}`)))));
      const find = h('input', { type: 'search', placeholder: t('hb.findCh'), 'aria-label': t('hb.findCh'), oninput: () => { list.forEach((r, i) => { r.hidden = !bookMatches(books[i], find.value); }); } });
      const num = h('input', { type: 'number', min: 1, inputmode: 'decimal', step: 'any', placeholder: t('hd.numPh'), 'aria-label': t('hd.numPh') });
      const go_ = h('form.mq-pagego', { onsubmit: async e => { e.preventDefault(); if (await toNumber(parseFloat(num.value))) close(); } }, h('label', t('hd.numPh'), num), h('p.small.muted', t('hb.range', { a: books[0].first, b: Math.max(...books.map(b => b.last)) })), h('button.btn.gold', { type: 'submit' }, t('hd.go')));
      const parts = { chapters: h('div', find, h('div.mq-list', ...list)), number: go_ }, show = k => { for (const [q, e] of Object.entries(parts)) e.hidden = q !== k; if (k === 'number') num.focus(); };
      el.append(seg(t('mq.t.chapters'), [['chapters', t('mq.t.chapters')], ['number', t('hb.number')]], first, show), ...Object.values(parts)); show(first);
      requestAnimationFrame(() => { const r = list[at.pos]; r.classList.add('cur'); if (first === 'chapters') r.scrollIntoView({ block: 'center' }); else num.focus(); });
    });
  }
  function searchSheet() {
    box('search', t('mq.t.search'), 'search', (el, close) => {
      const out = h('div.mq-list', { 'aria-live': 'polite' }), q = h('input', { type: 'search', lang: 'ar', dir: 'auto', placeholder: t('hd.sPh'), 'aria-label': t('hd.search') }); let job = 0;
      const run = async () => {
        const my = ++job, x = q.value.trim(); if (/^\d+(\.\d+)?$/.test(x)) return out.replaceChildren(h('button.mq-row', { type: 'button', onclick: async () => { if (await toNumber(parseFloat(x))) close(); } }, h('b.mq-rn', '#'), h('span.grow', h('b', t('hb.hadithN', { n: x })))));
        if (foldTr(x).replace(/ /g, '').length < 2) return out.replaceChildren(h('p.muted.center', x ? t('hd.sShort') : t('hd.sHelp')));
        out.replaceChildren(h('p.small.muted.center', { role: 'status' }, t('hd.sLoading')), h('div.skeleton'));
        let all; try { all = await loadAll(c); } catch { if (my === job) out.replaceChildren(h('p.muted.center', t('hd.error'))); return; } if (my !== job || !B.alive) return;
        const { hits, more } = searchHadith(x, index, all), show = hits.slice(0, 60);
        out.replaceChildren(h('p.small.muted', hits.length ? t(more ? 'hd.sMore' : hits.length === 1 ? 'hd.sFound1' : 'hd.sFound', { n: hits.length }) : t('hd.sNone')),
          ...show.map(k => h('button.mq-hit', { type: 'button', 'data-hit': k.n, onclick: () => { close(); const pos = books.findIndex(b => b.n === k.b); rows(pos).then(() => goHadith(pos, k.n)).catch(() => toast(t('hb.noPage'), true)); } }, h('small', `${name} ${k.n}`), h('span.mq-hitar', { lang: 'ar', dir: 'rtl' }, k.text.length > 260 ? k.text.slice(0, 260).replace(/\s+\S*$/, '') + ' …' : k.text))),
          hits.length > 60 ? h('button.btn.ghost', { type: 'button', onclick: () => { close(); dep.go(`/hadith/${c}?q=${encodeURIComponent(x)}`); } }, t('hd.sSeeAll', { n: more ? `${hits.length}+` : hits.length })) : '');
      };
      q.addEventListener('input', debounce(run, 500));
      el.append(h('form.mq-find', { role: 'search', onsubmit: e => { e.preventDefault(); run(); } }, q, h('button.btn.gold.sm', { type: 'submit' }, t('hd.sGo'))), out); run();
    });
  }
  function savedSheet() {
    box('saved', t('mq.saved'), 'bookmark', (el, close) => {
      const inner = h('div'), paint = () => {
        const b = books[at.pos], on = dep.isMarked(c, at.n), l = dep.marks();
        inner.replaceChildren(h('button.mq-big.hb-big', { type: 'button', 'data-k': 'hadith', 'aria-pressed': String(on), onclick: () => { dep.toggleMark(c, b.n, at.n); paint(); paintBox(); } }, art('bookmark'), h('span', t(on ? 'hb.unmark' : 'hb.mark', { a: `${name} ${at.n}` }))),
          h('h3', t('hd.marks')), l.length ? h('div.mq-list', ...l.map(([k, b2, n]) => h('div.mq-row', { 'data-id': `${k}:${n}` }, h('button.grow', { type: 'button', onclick: () => { close(); const pos = k === c ? books.findIndex(x => x.n === b2) : -1; if (pos >= 0) rows(pos).then(() => goHadith(pos, n)).catch(() => toast(t('hb.noPage'), true)); else dep.go(`/hadith/${k}/${b2}#h-${n}`); } }, h('b', `${t('hd.c.' + k)} ${n}`)), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('mq.remove'), title: t('mq.remove'), onclick: () => { dep.toggleMark(k, b2, n); paint(); paintBox(); } }, icon('x'))))) : h('p.small.muted', t('hb.noMarks')));
      };
      paint(); el.append(inner);
    });
  }
  // Arabic only, or a translation under each hadith
  function trSheet() {
    if (!B.ready) return;
    box('translation', t('mq.t.translation'), 'translate', el => {
      const mine = trs.filter(x => x.c.includes(c)), cur = trNow()?.id || 'none', list = h('div.mq-list');
      const opt = (id, title, sub, lang) => h('button.mq-row', { type: 'button', 'data-tr': id, 'aria-pressed': String(id === cur), onclick: async e => { for (const b of list.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); await setTr(id); } }, h('span.grow', h('b', { lang }, title), sub ? h('small', sub) : null), icon('check', 'mq-ok'));
      list.append(opt('none', t('mq.arabicOnly'), t('hb.arabicOnlySub')), ...mine.map(x => opt(x.id, t('hb.with', { l: TR_NAME[x.lang] || x.lang }), `${x.title} · ${x.licence}`, x.lang)));
      const lacking = ['hi', 'en'].filter(l => !mine.some(x => x.lang === l)); el.append(list, lacking.length ? h('p.small.muted', { 'data-lacking': lacking.join() }, t('hb.trNote', { l: lacking.map(l => TR_NAME[l]).join(' / ') })) : h('p.small.muted', t(c === 'hadeethenc' ? 'hb.trUnder' : 'hd.trSome')));
    });
  }
  async function setTr(id) {
    const was = trId; trId = id; try { await rows(at.pos); } catch { trId = was; return toast(t('qr.trError'), true); } if (!B.alive) return;
    set(SET, { ...(get(SET, {}) || {}), tr: id, trBack: undefined }); B.layout(); paintHead(); paintBox();
  }
  function booksSheet() {
    box('books', t('mq.t.books'), 'books', (el, close) => {
      el.append(h('div.mq-list', ...COLLECTIONS.map(([k, a]) => h('button.mq-row' + (k === c ? '.cur' : ''), { type: 'button', 'data-c': k, onclick: () => { close(); if (k !== c) { const l = lastHadith(k); dep.go(l ? `/hadith/${k}/${l[0]}#h-${l[1]}` : `/hadith/${k}/1`); } } }, h('span.grow', h('b', t('hd.c.' + k)), h('small', t('hd.d.' + k))), h('span.mq-rar', { lang: 'ar' }, a)))));
    });
  }
  function moreSheet() {
    box('more', t('mq.t.more'), 'more', (el, close) => {
      const link = (k, ic, label, f) => h('button.mq-row', { type: 'button', 'data-m': k, onclick: () => { close(); f(); } }, icon(ic), h('span.grow', h('b', label)), icon('chev', 'mq-go'));
      el.append(h('div.mq-list', link('list', 'book', t('hb.asList'), () => dep.list()), link('all', 'search', t('hb.toColl', { c: name }), () => dep.go(`/hadith/${c}`)), link('share', 'share', t('mq.sharePage'), sharePage)),
        h('p.small.muted.mq-credit', t('hd.source'), ' ', h('a', { href: sourceOf(c).url, target: '_blank', rel: 'noopener' }, sourceOf(c).name), ` · ${sourceOf(c).licence}`), h('p.small.muted.mq-credit', t('hb.fontBy'), ' ', h('a', { href: '/fonts/Amiri-OFL.txt', target: '_blank' }, 'Amiri · SIL Open Font License')));
    });
  }
  async function sharePage() { const url = `${location.origin}/hadith/${c}/${books[at.pos].n}#h-${at.n}`; try { if (navigator.share) await navigator.share({ title: `${name} ${at.n}`, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch (e) { if (e?.name !== 'AbortError') toast(t('hd.copyNo'), true); } }

  // ---- start ----
  async function start(pos, want) {
    B.waiting();
    try {
      const l = loadTrList().catch(() => []), hm = loadHeMap().catch(() => null); await loadFont(); trs = await l; heMap = await hm; const r = await rows(pos); if (!B.alive) return;
      ruler.font = `100px ${FONT}`; const m = ruler.measureText('ب'); font_.asc = m.fontBoundingBoxAscent / 100; font_.desc = m.fontBoundingBoxDescent / 100; space = measure(' ');
      const last = lastHadith(c), ok = n => r.some(([x]) => x === n), n = ok(want) ? want : last && last[0] === books[pos].n && ok(last[1]) ? last[1] : r[0][0];
      at.pos = pos; at.n = n; B.opened(); choose(pos, n);
    } catch (e) { console.warn('hadith book', e?.message); if (B.alive) B.failed(t('hd.error'), () => start(pos, want)); }
  }
  return { el: root, start: (pos, want) => { B.layout(); start(pos, want); } };
}
