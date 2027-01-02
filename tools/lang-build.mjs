// The texts of the app in all its languages but Hindi and English (data/lang/<language>.json: { key: text }), packed for
// the pages: one file per language, loaded only by people who use that language (public/js/i18n.js, loadLang).
//   node tools/lang-build.mjs          writes public/data/lang/<language>.json.gz and their versions into public/js/i18n.js
//   node tools/lang-build.mjs --check  only tells whether they are up to date
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = p => path.join(ROOT, p);
export const PACKED = ['ur', 'ar', 'bn', 'gu', 'mr', 'ta', 'te', 'ml', 'kn', 'or'];
export const words = l => JSON.parse(fs.readFileSync(at(`data/lang/${l}.json`), 'utf8'));
export const pack = l => { const body = JSON.stringify(words(l)); return { version: crypto.createHash('sha256').update(body).digest('hex').slice(0, 10), gz: zlib.gzipSync(body, { level: 9, mtime: 0 }) }; };
export const versionLine = () => `const MORE = { ${PACKED.map(l => `${l}: '${pack(l).version}'`).join(', ')} },`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), js = at('public/js/i18n.js'), was = fs.readFileSync(js, 'utf8'), now = was.replace(/^const MORE = \{[^}]*\},/m, versionLine());
  const old = [...(was === now ? [] : ['public/js/i18n.js']), ...PACKED.filter(l => { const p = at(`public/data/lang/${l}.json.gz`); return !fs.existsSync(p) || zlib.gunzipSync(fs.readFileSync(p)).toString() !== JSON.stringify(words(l)); })];
  if (check) { console.log(old.length ? `not up to date: ${old.join(', ')}` : 'texts: ok'); process.exit(old.length ? 1 : 0); }
  fs.mkdirSync(at('public/data/lang'), { recursive: true });
  for (const l of PACKED) fs.writeFileSync(at(`public/data/lang/${l}.json.gz`), pack(l).gz);
  if (was !== now) fs.writeFileSync(js, now);
  console.log(PACKED.map(l => `${l}: ${Object.keys(words(l)).length} texts, ${pack(l).gz.length} bytes`).join('\n'));
}
