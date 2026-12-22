// data/rulings/<kind>.json (readable, one act per line) -> public/data/rulings/<kind>.json.gz (what the site loads).
// Run after every change of the acts:  node data/rulings/pack.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { KINDS } from '../../public/js/rulingsdata.js';

const R = new URL('../../', import.meta.url).pathname, OUT = R + 'public/data/rulings/';
mkdirSync(OUT, { recursive: true });
for (const { k } of KINDS) {
  const acts = JSON.parse(readFileSync(`${R}data/rulings/${k}.json`, 'utf8')), text = JSON.stringify(acts), f = `${OUT}${k}.json.gz`;
  if (existsSync(f) && gunzipSync(readFileSync(f)).toString() === text) { console.log(k, acts.length, 'unchanged'); continue; }
  const gz = gzipSync(text, { level: 9 }); writeFileSync(f, gz); console.log(k, acts.length, 'acts,', gz.length, 'bytes');
}
