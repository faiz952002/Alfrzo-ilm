// Words that stand in a picture or in a small button have little room, and in some languages (Malayalam, Tamil, ...) they are
// much longer than in Hindi or English. There the letters are made smaller, step by step, until the words fit; what still
// does not fit then is broken into lines (app.css, html[data-long]). Only for the languages whose sizes are not set by
// hand in app.css: nothing changes in Hindi, English, Urdu and Arabic.
import { getLang } from './i18n.js';

const LONG = /^(bn|gu|mr|ta|te|ml|kn|or)$/;
// the box, the texts that must stay inside it, and how much of the box stays free: [at the sides, below] (px)
const RULES = [
  ['.topbar .brand', 'small'], ['.bottomnav a', 'span', [2, 0]], ['.h9-ht', 'h1 span,h1 em,p,.h9-ask'], ['.h9-lb', 'b'], ['.h9-rem>span', 'b,small'], ['.h9-h', 'h2'], ['.h8-tn', 'b,small'],
  ['.lk-hero p', 'b,span'], ['.zk-arch', 'h1,span', [2, 7]], ['.cat-tile', 'b'], ['.wpg-cat', 'b'], ['.mq-tool', '.mq-tl', [2, 0]], ['.mq-turn', 'span', [6, 0]], ['.mq-play', 'span', [9, 0]], ['.zk-duet', 'h2,p'], ['.qn-foot p', 'span'], ['.page-title', 'h1'],
];
const LEAST = 0.62, line = document.createRange(), done = new WeakMap();
const out = (e, b) => {
  line.selectNodeContents(e); const r = line.getBoundingClientRect(), own = e.getBoundingClientRect(), s = getComputedStyle(e);
  const n = e.nextElementSibling;      // (a word that does not fit pushes what is beside it out of the box)
  return r.right > b.right + 1 || r.left < b.left - 1 || (n && n.getBoundingClientRect().right > b.right + 1) || (s.display !== 'inline' && (r.width > own.width + 0.05 || e.scrollWidth > e.clientWidth + 1)) || (s.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 4);
};
function fit(root) {
  for (const [boxes, texts, [side, low] = [0, 0]] of RULES) for (const box of root.querySelectorAll(boxes)) {
    const q = box.getBoundingClientRect(), b = { left: q.left + side, right: q.right - side, top: q.top, bottom: q.bottom - low, width: q.width }; if (!b.width) continue;
    const all = [...box.querySelectorAll(texts)]; let changed = false;
    for (const e of all) {
      const key = `${e.textContent}|${Math.round(b.width)}|${document.documentElement.style.cssText}|${document.fonts?.status}`; if (done.get(e) === key) continue;
      e.style.fontSize = ''; e.style.overflowWrap = 'normal';
      const full = parseFloat(getComputedStyle(e).fontSize); let size = full;
      while (size > full * LEAST && out(e, b)) e.style.fontSize = (size *= 0.95).toFixed(2) + 'px';
      e.style.overflowWrap = ''; done.set(e, key); changed = true;
    }
    // still too high together (lines one below the other): all of them smaller
    const last = all.at(-1); let size = 1;
    while (changed && size > LEAST && last && (line.selectNodeContents(last), line.getBoundingClientRect().bottom > b.bottom + 2)) { size *= 0.95; for (const e of all) e.style.fontSize = (parseFloat(getComputedStyle(e).fontSize) * 0.95).toFixed(2) + 'px'; }
  }
}
let asked = 0, seen = null;
const ask = () => { if (!LONG.test(getLang())) return; cancelAnimationFrame(asked); asked = requestAnimationFrame(() => fit(document.body)); };
// called when the page frame is drawn (again): at the start and after a change of the language
export function watchFit(root) {
  document.documentElement.toggleAttribute('data-long', LONG.test(getLang())); seen?.disconnect();
  if (!LONG.test(getLang())) return;
  if (!seen) { addEventListener('resize', ask); document.fonts?.addEventListener?.('loadingdone', ask); }
  seen = new MutationObserver(ask); seen.observe(root, { childList: true, subtree: true }); ask();
}
