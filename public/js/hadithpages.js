// The pages of the hadith books (js/hadithbook.js): the hadith of a chapter one after the other, broken into lines and
// pages that fit the size of the letters. The words are the ones of the data, in their order; only invisible direction
// marks are left out and a "<br>" of the data becomes a new line. No page is remembered anywhere: another size gives other pages.
// All lengths are in px; measure(word) gives a width in em.
export const LINE = 1.88;      // the height of a line of Arabic, in em
const GAP = 0.45;              // between two hadith, in lines
const TIGHT = 1.06, LOOSE = 0.95;   // letters at most 6 % wider; a line whose gaps would grow by more than 0.95 em stays short
const AR = '٠١٢٣٤٥٦٧٨٩';
export const arNum = n => String(n).replace(/\d/g, d => AR[d]).replace('.', '٫');
const MARKS = /[\u200e\u200f\u202a-\u202e]/g;
export const paragraphs = text => text.replace(MARKS, '').split(/<br\s*\/?>|\n/i).map(p => p.split(/\s+/).filter(Boolean)).filter(p => p.length);
export const numWidth = (n, measure) => measure(arNum(n)) * 0.72 + 0.66;   // the number in front of a hadith, in em

// words -> lines: [{ words, w, gap, sx, len }], len = the width the line takes; first = room taken by the number
export function breakLines(words, w, space, width, first = 0) {
  const out = []; let from = 0, n = first ? first + space : 0;
  const push = (to, last) => {
    const lead = out.length ? 0 : first ? first + space : 0, ws = w.slice(from, to), gaps = ws.length - 1, natural = ws.reduce((a, b) => a + b, 0) + space * gaps, room = width - lead - natural;
    let gap = 0, sx = 1;
    if (room < 0) sx = (width - lead) / natural; else if (!last && gaps) { sx = Math.min(TIGHT, 1 + room / natural / 2); gap = ((width - lead) / sx - natural) / gaps; if (gap > LOOSE) { gap = 0; sx = 1; } }
    out.push({ words: words.slice(from, to), w: ws, gap, sx, lead, len: lead + (natural + gap * gaps) * sx }); from = to; n = 0;
  };
  words.forEach((_, i) => { const more = (i > from ? space : 0) + w[i]; if (i > from && n + more > width) { push(i, false); n = w[i]; } else n += more; });
  push(words.length, true); return out;
}

// o: { rows: [[n, text], ...], title, width, height, fs, space, measure, tr: { rows: { n: text }, fs, measure, space } | null, small: { fs, measure, space } }
// -> [[{ k: 'head' | 'title' | 'ar' | 'tr', y, h, ... }, ...] for each page]
export function hadithPages({ rows, title, width, height, fs, space, measure, tr = null, small }) {
  const pages = [[]], lh = fs * LINE; let y = 0;
  const page = () => pages[pages.length - 1], next = () => { page().used = y; pages.push([]); y = 0; };
  const need = h => { if (page().length && y + h > height + 0.01) next(); };
  const add = (h, x) => { need(h); page().push({ ...x, y, h }); y += h; };
  const flow = (text, f) => { const words = text.replace(MARKS, '').split(/\s+/).filter(Boolean), out = []; let cur = '', n = 0; for (const x of words) { const w = f.measure(x) * f.fs, s = f.space * f.fs; if (cur && n + s + w > width) { out.push(cur); cur = x; n = w; } else { n += (cur ? s : 0) + w; cur += (cur ? ' ' : '') + x; } } if (cur) out.push(cur); return out; };
  add(Math.min(height * 0.3, fs * 2.5), { k: 'head' });
  if (title) { y += fs * 0.15; for (const text of flow(title, small)) add(small.fs * 1.4, { k: 'title', text }); }
  y += fs * 0.35;
  rows.forEach(([n, text], i) => {
    const lines = paragraphs(text).flatMap((words, j) => breakLines(words, words.map(measure), space, width / fs, j ? 0 : numWidth(n, measure)));
    need(Math.min(2, lines.length) * lh);                                    // a hadith does not begin on the last line of a page
    lines.forEach((l, j) => add(lh, { k: 'ar', i, n, first: j === 0, ...l }));
    const x = tr?.rows[n];
    if (x) { const h = tr.fs * tr.line; y += fs * 0.12; x.split('\n').filter(Boolean).flatMap(p => flow(p, tr)).forEach((text2, j) => add(h, { k: 'tr', i, n, text: text2, top: j === 0 })); }
    if (i < rows.length - 1) y += lh * GAP;
  });
  page().used = y; return pages;
}
// the page (0, 1, ...) on which hadith n begins
export const pageOfHadith = (pages, n) => Math.max(0, pages.findIndex(p => p.some(l => l.n === n)));
// the hadith a page is about: the first that begins on it, else the one that goes on
export const firstOn = page => { const l = page?.find(x => x.k === 'ar' && x.first) || page?.find(x => x.n !== undefined); return l ? l.n : null; };
