// The names of the chapters of the six major hadith books in Hindi, Urdu and Arabic (data/hadith-titles/<collection>.txt,
// one chapter a line: number|Hindi|Urdu|Arabic). The English names come with the source of the hadith; it has no others, so
// these were written for this site: headings only, no word of a hadith. The Arabic ones are the usual names of the chapters.
// The ninth collection (HadeethEnc) brings its own Hindi and Arabic names; only the Urdu ones are from here.
//   node tools/hadith-titles.mjs          writes them into public/data/hadith/<collection>/index.json
//   node tools/hadith-titles.mjs --check  only tells whether they are there
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TITLED = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah'];
export const readTitles = c => new Map(fs.readFileSync(path.join(ROOT, 'data/hadith-titles', `${c}.txt`), 'utf8').trim().split('\n').map(l => { const [n, hi, ur, ar] = l.split('|').map(x => x.trim()); return [Number(n), { hi, ur, ar }]; }));

// index with the names of its chapters added (a collection without a list stays as it is)
export function withTitles(c, index) {
  if (!TITLED.includes(c)) return index;
  const names = readTitles(c);
  if (names.size !== index.books.length) throw new Error(`${c}: ${index.books.length} chapters, ${names.size} names`);
  return { ...index, books: index.books.map(({ n, title, title_hi, title_ur, title_ar, ...b }) => {
    const x = names.get(n); if (!x?.hi || !x.ur || !x.ar) throw new Error(`${c} ${n}: a name is missing`);
    return { n, title, title_hi: x.hi, title_ur: x.ur, title_ar: x.ar, ...b };
  }) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'); let bad = 0;
  for (const c of TITLED) {
    const p = path.join(ROOT, 'public/data/hadith', c, 'index.json'), was = fs.readFileSync(p, 'utf8'), now = JSON.stringify(withTitles(c, JSON.parse(was)));
    if (was === now) continue;
    if (check) { bad++; console.log('differs:', c); } else { fs.writeFileSync(p, now); console.log('written:', c); }
  }
  if (bad) process.exit(1); else console.log('chapter names: ok');
}
