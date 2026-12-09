// Faster first visit on a slow server: all of the app's JavaScript (public/js, ~70 small ES modules) is joined into ONE
// file when the server starts, so the browser makes one request instead of ~45. The file's URL carries a hash of its
// content (/js/app.bundle.js?v=<hash>), so browsers may keep it for a year: a new deploy gives a new hash and a new URL.
//
// No build tool and no npm package: the app's modules use only a few simple forms of import/export (one per line),
// and each is turned into plain JavaScript inside a function per module. Anything else (a form this file does not
// know) stops the bundle from being made, and the server simply keeps serving the separate files as before.
// The source files in public/js are never changed, and stay available at their usual URLs.
// Kill switch: JS_BUNDLE=0 (environment variable) serves the separate files as before.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const IMPORT_FROM = /^import\s+\{([^}]*)\}\s+from\s+(['"])(\.{1,2}\/[^'"]+\.js)\2\s*;?\s*(\/\/.*)?$/;
const IMPORT_BARE = /^import\s+(['"])(\.{1,2}\/[^'"]+\.js)\1\s*;?\s*(\/\/.*)?$/;
const EXPORT_DECL = /^export\s+((?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|const\s+([A-Za-z_$][\w$]*))/;
const EXPORT_DEFAULT = /^export\s+default\s+((?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*))/;
const ID_RE = /^[A-Za-z_$][\w$]*$/;

const idOf = rel => rel.replace(/\.js$/, '');
const resolve = (fromRel, spec) => path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));

// one module -> the body of its factory function. Throws on anything not understood.
function transform(rel, src, exists) {
  const lines = src.split('\n');
  const head = [], body = [], names = [];
  let def = null;
  // import('./x.js') / import(`./pages/${m}.js`) -> loaded from the bundle
  const dyn = line => line.replace(/\bimport\(\s*(?=['"`]\.{1,2}\/)/g, `__azI(${JSON.stringify(path.posix.dirname(rel))}, `);
  const fail = (i, why) => { throw new Error(`${rel}:${i + 1}: ${why}`); };
  const dep = (i, spec) => { const r = resolve(rel, spec); if (!exists(r)) fail(i, 'imports a missing file ' + spec); return idOf(r); };
  lines.forEach((line, i) => {
    let m;
    if (/^\s*import\s*\.\s*meta/.test(line) || /\bimport\.meta\b/.test(line)) fail(i, 'import.meta is not supported');
    if ((m = line.match(IMPORT_FROM))) {
      const parts = m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => {
        const [a, b, ...rest] = s.split(/\s+as\s+/);
        if (rest.length || !ID_RE.test(a) || (b !== undefined && !ID_RE.test(b))) fail(i, 'unsupported import list');
        return b === undefined ? a : `${a}: ${b}`;
      });
      head.push(`const { ${parts.join(', ')} } = __azR(${JSON.stringify(dep(i, m[3]))});`);
      body.push('');
      return;
    }
    if ((m = line.match(IMPORT_BARE))) { head.push(`__azR(${JSON.stringify(dep(i, m[2]))});`); body.push(''); return; }
    if (/^\s*import[\s{'"*]/.test(line)) fail(i, 'unsupported import');
    if ((m = line.match(EXPORT_DEFAULT))) {
      if (def) fail(i, 'two default exports');
      def = m[2]; body.push(dyn(line.replace(/^export\s+default\s+/, ''))); return;
    }
    if ((m = line.match(EXPORT_DECL))) {
      // (tests/bundle.test.mjs checks in a real browser that every module exports exactly the same names as its file)
      const name = m[2] || m[3];
      // `export const A = 1, B = 2` would export only A here: refuse it (write one export per line)
      if (m[3] && /^export\s+const\s+[\w$]+\s*=\s*[^,([{'"`]*,\s*[A-Za-z_$][\w$]*\s*=/.test(line)) fail(i, 'one export const per line');
      names.push(name); body.push(dyn(line.replace(/^export\s+/, ''))); return;
    }
    if (/^\s*export\b/.test(line)) fail(i, 'unsupported export');
    body.push(dyn(line));
  });
  if (/\bimport\(/.test(body.join('\n').replace(/__azI\(/g, ''))) throw new Error(`${rel}: import() with a computed path is not supported`);
  if (new Set(names).size !== names.length) throw new Error(`${rel}: an export name is used twice`);
  const exp = names.map(n => n).concat(def ? [`default: ${def}`] : []);
  return `${head.join('\n')}\n${body.join('\n')}\nreturn { ${exp.join(', ')} };`;
}

const RUNTIME = `const __azD = new Map(), __azM = new Map();
const __azR = id => {
  if (__azM.has(id)) return __azM.get(id);
  const f = __azD.get(id); if (!f) throw new Error('Module not found: ' + id);
  const x = f(); __azM.set(id, x); return x;
};
// like a real import(), the module arrives in a LATER task, never straight away: code that waits for import() lets the
// browser do other work first (network replies, events). The app relies on that, e.g. the page router.
const __azI = (dir, spec) => new Promise((ok, no) => setTimeout(() => {
  const out = [];
  for (const p of (dir + '/' + String(spec).split('?')[0]).split('/')) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
  try { ok(__azR(out.join('/').replace(/\\.js$/, ''))); } catch (e) { no(e); }
}, 0));
`;

// all modules reachable from the entry (static imports, and every file an import() could name)
export function buildBundle(publicDir, entry = 'app.js') {
  const jsDir = path.join(publicDir, 'js');
  const all = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'vendor') walk(p); } else if (f.name.endsWith('.js')) all.push(path.relative(jsDir, p).split(path.sep).join('/'));
    }
  })(jsDir);
  const set = new Set(all);
  const read = rel => fs.readFileSync(path.join(jsDir, rel), 'utf8');
  const out = new Map(); const todo = [entry];
  while (todo.length) {
    const rel = todo.shift(); if (out.has(rel)) continue;
    if (rel === 'config.js') throw new Error('config.js is generated by the server and must not be imported');
    const src = read(rel);
    out.set(rel, transform(rel, src, r => set.has(r)));
    for (const m of src.matchAll(/^import\s+(?:\{[^}]*\}\s+from\s+)?['"](\.{1,2}\/[^'"]+\.js)['"]/gm)) todo.push(resolve(rel, m[1]));
    for (const m of src.matchAll(/\bimport\(\s*(?:'(\.{1,2}\/[^']*)'|"(\.{1,2}\/[^"]*)"|`(\.{1,2}\/[^`]*)`)/g)) {
      // a template like ./pages/${name}.js stands for every file it can match
      const re = new RegExp('^' + resolve(rel, m[1] || m[2] || m[3]).split(/\$\{[^}]*\}/).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+') + '$');
      for (const f of all) if (re.test(f)) todo.push(f);
    }
  }
  const parts = [`// Alfrzo Ilm: all app modules in one file (made by server/bundle.js from public/js; do not edit).\n${RUNTIME}`];
  for (const [rel, code] of out) parts.push(`__azD.set(${JSON.stringify(idOf(rel))}, () => {\n${code}\n});\n`);
  parts.push(`__azR(${JSON.stringify(idOf(entry))});\n`);
  const code = parts.join('');
  const hash = crypto.createHash('sha256').update(code).digest('base64url').slice(0, 12);
  return { code, hash, modules: [...out.keys()] };
}

// the server's view: the bundle (or null when it cannot be made), with ready-made compressed copies
export function jsBundle(publicDir, log = console) {
  try {
    const b = buildBundle(publicDir);
    const raw = Buffer.from(b.code);
    return {
      hash: b.hash, url: `/js/app.bundle.js?v=${b.hash}`, modules: b.modules,
      raw, br: zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }), gzip: zlib.gzipSync(raw, { level: 9 }),
      etag: `W/"b-${b.hash}"`,
    };
  } catch (e) {
    log.warn?.('JS bundle is OFF (the separate files are served instead): ' + e.message);
    return null;
  }
}
