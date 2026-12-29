// The quiz (/quiz): questions made only from what the app already has and names the source of - the surahs and their verses
// (public/data/quran, Tanzil) and the 99 Names (public/data/names). Nothing is made up here. Pure functions; rnd = 0..1.
export const TOPICS = ['surah', 'verse', 'next', 'names'];
export const ROUND = 10;

export const shuffle = (a, rnd) => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];
// four answers: the right one and three others that are really different from it
function four(right, others, rnd, same = (a, b) => a === b) {
  const out = [right]; for (const x of shuffle(others, rnd)) { if (out.length === 4) break; if (!out.some(y => same(x, y))) out.push(x); }
  return shuffle(out, rnd);
}
// index: public/data/quran/index.json; verses: all surahs as arrays of verses (all.json.gz); names: the 99 Names
// a question: { ask: key of its text, p: values for it, ar: Arabic shown, options: [{ v, kind }], right: number, href, src }
const surahQ = {
  number: (x, all, rnd) => ({ ask: 'number', p: { s: x.n }, options: four(x.n, all.filter(y => Math.abs(y.n - x.n) < 25).map(y => y.n), rnd), kind: 'n', right: x.n }),
  verses: (x, all, rnd) => ({ ask: 'verses', p: { s: x.n }, options: four(x.ayas, all.map(y => y.ayas), rnd), kind: 'n', right: x.ayas }),
  which: (x, all, rnd) => ({ ask: 'which', p: { n: x.n }, options: four(x.n, all.filter(y => Math.abs(y.n - x.n) < 25).map(y => y.n), rnd), kind: 'surah', right: x.n }),
  where: x => ({ ask: 'where', p: { s: x.n }, options: ['makki', 'madani'], kind: 'rev', right: x.rev }),
};
const words = v => v.split(' ').length;
export function makeRound(topic, { index, verses, names }, rnd = Math.random, n = ROUND) {
  const out = [], used = new Set();
  for (let guard = 0; out.length < n && guard < 500; guard++) {
    let q = null;
    if (topic === 'surah') { const x = pick(index.surahs, rnd), k = pick(Object.keys(surahQ), rnd); if (used.has(x.n)) continue; used.add(x.n); q = { ...surahQ[k](x, index.surahs, rnd), href: `/quran/${x.n}` }; }
    if (topic === 'names') { const x = pick(names, rnd); if (used.has(x.n)) continue; used.add(x.n); const back = rnd() < 0.5;
      q = { ask: back ? 'nameOf' : 'meaning', p: { m: x.meaning }, ar: back ? null : x.arabic, latin: back ? null : x.latin, options: four(x.n, names.map(y => y.n), rnd, (a, b) => names[a - 1].meaning === names[b - 1].meaning), kind: back ? 'name' : 'mean', right: x.n, href: `/asma-ul-husna#n-${x.n}` }; }
    if (topic === 'verse' || topic === 'next') {
      // the short surahs people know (78 - 114) every second time, else the whole Quran; only verses of 4 to 25 words
      const s = rnd() < 0.5 ? 78 + Math.floor(rnd() * 37) : 1 + Math.floor(rnd() * 114), list = verses[s - 1], i = Math.floor(rnd() * list.length), v = list[i], id = `${s}:${i}`;
      if (!v || used.has(id) || words(v) < 4 || words(v) > 25) continue;
      if (topic === 'verse') {
        if (verses.some((l, k) => k !== s - 1 && l.includes(v))) continue;   // the same words also in another surah: no fair question
        q = { ask: 'whichSurah', p: {}, ar: v, options: four(s, index.surahs.filter(y => Math.abs(y.n - s) < 30).map(y => y.n), rnd), kind: 'surah', right: s, href: `/quran/${s}#v-${i + 1}` };
      } else {
        const nx = list[i + 1]; if (!nx || words(nx) > 25 || list.filter(y => y === v).length > 1 || list.length < 6) continue;
        const opts = four(nx, list.filter((y, k) => k !== i && words(y) <= 25), rnd); if (opts.length < 4) continue;
        q = { ask: 'whatNext', p: { s, v: i + 1 }, ar: v, options: opts, kind: 'ar', right: nx, href: `/quran/${s}#v-${i + 2}` };
      }
      used.add(id);
    }
    if (q) out.push({ ...q, right: q.options.indexOf(q.right) });
  }
  return out;
}

// ---- the results of this device: { topic: { best, played, right, of } }
const KEY = 'alfrzo.quiz';
export function scores() { try { const x = JSON.parse(localStorage.getItem(KEY)); return x && typeof x === 'object' ? x : {}; } catch { return {}; } }
export function saveScore(topic, right, of) {
  const all = scores(), x = all[topic] || { best: 0, played: 0, right: 0, of: 0 }, best = right > x.best;
  all[topic] = { best: Math.max(x.best, right), played: x.played + 1, right: x.right + right, of: x.of + of };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
  return best;
}
