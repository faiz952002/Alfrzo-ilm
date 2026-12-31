// The packs of the Quran download (js/quranoffline.js): the many small files of public/data/quran (one per surah, one per
// juz) put together, so that the phone asks for a few files instead of 270, each a trip to the server of its own. A pack is
// one JSON object with one file per line: {\n"<address>":<its content>,\n…\n}. index.json says what is in them, and how big
// everything of the download is: [bytes as they travel, bytes unpacked]. Run after any change of the Quran files:
//   node tools/quran-pack.mjs        (tests/tafsir.test.mjs compares the packs with the files)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ARABIC, jobsFor, range, tfFiles, trFiles } from '../public/js/quranfiles.js';

const PUB = fileURLToPath(new URL('../public/', import.meta.url));
const MOST = 420_000;   // about how much travels in one pack: a download that was interrupted goes on with the pack it was at
const no = f => Number(/(\d+)\.json\.gz$/.exec(f)[1]);
const raw = f => zlib.gunzipSync(fs.readFileSync(path.join(PUB, f))).toString('utf8');

export function packs() {
  const out = {}, files = new Map();
  const make = (key, name, list) => {
    let part = [], size = 0; out[key] = [];
    const close = () => {
      if (!part.length) return; const body = `{\n${part.map(f => `${JSON.stringify(f)}:${raw(f)}`).join(',\n')}\n}\n`, gz = zlib.gzipSync(body, { level: 9 }), u = `/data/quran/pack/${name}-${out[key].length + 1}.json.gz`;
      files.set(u, gz); out[key].push({ u, from: no(part[0]), to: no(part.at(-1)), size: [gz.length, Buffer.byteLength(body)] }); part = []; size = 0;
    };
    for (const f of list) { const s = raw(f); if (s.includes('\n')) throw new Error(`${f}: more than one line`); const n = fs.statSync(path.join(PUB, f)).size; if (part.length && size + n > MOST) close(); part.push(f); size += n; }
    close();
  };
  const ids = d => JSON.parse(fs.readFileSync(path.join(PUB, `data/quran/${d}/index.json`), 'utf8')).map(x => x.id);
  make('mushaf', 'mushaf', range(31, n => `/data/quran/mushaf/${n}.json.gz`));
  for (const d of ['tr', 'tafsir']) for (const id of ids(d)) make(`${d}/${id}`, `${d}-${id}`, range(114, n => `/data/quran/${d}/${id}/${n}.json.gz`));
  // the files that travel on their own: as the server sends them (.json.gz as they are, the font with brotli: server/server.js)
  const alone = {}, all = [...ARABIC, ...ids('tr').flatMap(trFiles), ...ids('tafsir').flatMap(tfFiles)];
  for (const j of jobsFor(all, { packs: out, files: {} })) if (!j.pack) { const b = fs.readFileSync(path.join(PUB, j.u)); alone[j.u] = j.u.endsWith('.gz') ? [b.length, zlib.gunzipSync(b).length] : [j.u.endsWith('.ttf') ? zlib.brotliCompressSync(b).length : b.length, b.length]; }
  const index = `{\n"packs": {\n${Object.entries(out).map(([k, l]) => `${JSON.stringify(k)}: ${JSON.stringify(l)}`).join(',\n')}\n},\n"files": {\n${Object.entries(alone).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n}\n`;
  files.set('/data/quran/pack/index.json', Buffer.from(index)); return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = packs(), dir = path.join(PUB, 'data/quran/pack'); fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (!files.has('/data/quran/pack/' + f)) fs.unlinkSync(path.join(dir, f));
  for (const [u, b] of files) fs.writeFileSync(path.join(PUB, u), b);
  console.log(`${files.size} files, ${Math.round([...files.values()].reduce((n, b) => n + b.length, 0) / 1024)} KB`);
}
