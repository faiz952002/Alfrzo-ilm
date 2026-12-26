// The Madani Mushaf of the reader (js/mushaf.js): 604 pages of 15 lines, as printed by the King Fahd Complex (1441 AH
// layout), built and checked by tools/mushaf-import.mjs into public/data/quran/mushaf. The text is never changed here:
// this file only finds pages and verses, and works out where the words of a line stand.
export const PAGES = 604;
export const LINES = 15;
export const FONT = 'UthmanicHafs-v3';
export const FONT_URL = '/fonts/UthmanicHafs-v3.ttf';
const DIR = '/data/quran/mushaf/';
const memo = new Map();
const get = url => {
  if (!memo.has(url)) memo.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { memo.delete(url); throw e; }));
  return memo.get(url);
};
export const loadMushaf = () => get(DIR + 'index.json');   // { edition, pages, chunk, bismillah, starts: [[s, v], ...604] }
export const chunkOf = p => Math.floor((p - 1) / 20) + 1;
// one page: [line, ...]; a line is the number of the surah whose heading it is, 0 for the Bismillah, or
// [[surah, ayah, words, 1 if the ayah ends here], ...]
export const loadPage = p => get(`${DIR}${chunkOf(p)}.json.gz`).then(c => c[(p - 1) % 20]);
let font = null;
export function loadFont() {
  font ||= new FontFace(FONT, `url(${FONT_URL})`).load().then(f => { document.fonts.add(f); return f; }).catch(e => { font = null; throw e; });
  return font;
}

const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
// the page on which an ayah begins (starts[i] = the first ayah that begins... or goes on, on page i + 1)
export function pageOf(starts, s, v) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (before(starts[m], [s, v])) lo = m; else hi = m - 1; }
  return lo + 1;
}
// the ayat of a page, in order: [[s, v], ...]
export function ayatOf(page) {
  const out = [];
  for (const l of page) if (Array.isArray(l)) for (const [s, v] of l) { const x = out[out.length - 1]; if (!x || x[0] !== s || x[1] !== v) out.push([s, v]); }
  return out;
}
export const juzOf = (juz, s, v) => { let j = 1; juz.forEach((x, i) => { if (before(x, [s, v])) j = i + 1; }); return j; };

const AR = '٠١٢٣٤٥٦٧٨٩';
export const arNum = n => String(n).replace(/\d/g, d => AR[d]);
export const mark = v => '۝' + arNum(v);   // the end-of-ayah sign with its number inside (drawn so by the Mushaf's font)

// ---- where the words stand ----
// All widths are in em of the Quran text. A line keeps its words and their order; to fill the width of the page the
// gaps between the words change first, then the letters are drawn a little wider or narrower.
const GAP_MIN = -0.077;      // a gap (0.22 em) may lose this much
const WIDE = 1.1;            // letters at most 10 % wider
const LOOSE = 1;             // gaps that would grow by more than 1 em: a short last line, centred instead
export function fit(natural, gaps, width, centre = false) {
  const room = width - natural;
  if (centre) return room >= 0 ? { gap: 0, sx: 1, w: natural } : { gap: 0, sx: width / natural, w: width };
  if (room >= 0) {
    const sx = Math.min(WIDE, 1 + (room / natural) / 2), gap = gaps ? (width / sx - natural) / gaps : 0;
    return !gaps || gap > LOOSE ? { gap: 0, sx: 1, w: natural } : { gap, sx, w: width };
  }
  const gap = gaps ? Math.max(GAP_MIN, room / gaps) : 0;
  return { gap, sx: width / (natural + gap * gaps), w: width };
}
// measure(text) = width in em. Returns lines: { head: s } | { bism: true } | { segs: [{ s, v, words: [text], w: [em] }], gap, sx, w }
const line = (segs, space, width, centre) => {
  const words = segs.flatMap(x => x.w), n = words.reduce((a, b) => a + b, 0) + space * (words.length - 1);
  return { segs, ...fit(n, words.length - 1, width, centre) };
};
const seg = (measure, [s, v, text, end]) => { const words = text.split(' '); if (end) words.push(mark(v)); return { s, v, words, w: words.map(measure) }; };
// the page as printed: 15 lines (pages 1 and 2: fewer, centred)
export function printed(page, measure, space, width, centre = false) {
  return page.map(l => (Array.isArray(l) ? line(l.map(x => seg(measure, x)), space, width, centre) : l ? { head: l } : { bism: true }));
}
// larger text: the same words, broken into as many lines as they need (a number stays with the last word of its ayah)
export function flowing(page, measure, space, width) {
  const out = []; let run = [];
  const flush = () => {
    let cur = [], n = 0;
    const push = last => { if (cur.length) out.push(line(cur, space, width, last)); cur = []; n = 0; };
    for (const x of run) {
      for (let i = 0; i < x.words.length; i++) {
        const glue = x.words[i + 1]?.[0] === '۝' ? 1 : 0;
        const w = x.w[i] + (glue ? space + x.w[i + 1] : 0);
        if (n && n + space + w > width) push(false);
        n += (n ? space : 0) + w;
        let y = cur[cur.length - 1]; if (!y || y.s !== x.s || y.v !== x.v) cur.push(y = { s: x.s, v: x.v, words: [], w: [] });
        for (let k = 0; k <= glue; k++) { y.words.push(x.words[i + k]); y.w.push(x.w[i + k]); }
        i += glue;
      }
    }
    push(true); run = [];
  };
  for (const l of page) { if (Array.isArray(l)) { for (const x of l) run.push(seg(measure, x)); } else { flush(); out.push(l ? { head: l } : { bism: true }); } }
  flush(); return out;
}
