// Faster first load: the browser learns every JavaScript file a page needs from the HTML itself, instead of finding
// them one import level at a time (each level is a round trip to the server). For the requested path we list the
// app's static import graph plus the page's own module and its static imports as <link rel="modulepreload">.
// Only files under public/js that really exist are listed; dynamic import() calls are not followed (loaded on demand).
import fs from 'node:fs';
import path from 'node:path';

const IMPORT_RE = /(?:^|[;\n])\s*(?:import|export)\s+(?:[\w*{}\s,$]+\s+from\s+)?['"](\.{1,2}\/[^'"]+\.js)['"]/g;

export function modulePreloader(publicDir) {
  const jsDir = path.join(publicDir, 'js');
  const deps = new Map();   // file (relative to public/js, posix) -> direct static imports
  const read = rel => { try { return fs.readFileSync(path.join(jsDir, rel), 'utf8'); } catch { return null; } };
  const direct = rel => {
    if (deps.has(rel)) return deps.get(rel);
    const src = read(rel); const out = [];
    if (src !== null) {
      for (const m of src.matchAll(IMPORT_RE)) {
        const r = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
        if (!r.startsWith('..') && read(r) !== null && !out.includes(r)) out.push(r);
      }
    }
    deps.set(rel, src === null ? null : out);
    return deps.get(rel);
  };
  // depth-first, dependencies before the module that imports them (the order the browser evaluates them)
  const closure = (rel, seen = new Set(), list = []) => {
    if (seen.has(rel)) return list;
    seen.add(rel);
    const d = direct(rel); if (d === null) return list;
    for (const x of d) closure(x, seen, list);
    list.push(rel);
    return list;
  };

  // the routes the app knows (public/js/app.js: ['/path', 'module'] pairs)
  const routes = [...(read('app.js') || '').matchAll(/\['(\/[^']*)',\s*'(\w+)'\]/g)]
    .map(([, p, mod]) => ({ re: new RegExp('^' + p.replace(/:\w+/g, '[^/]+') + '/?$'), mod }));
  const cache = new Map();

  return function linksFor(pathname) {
    const r = routes.find(x => x.re.test(pathname));
    const mod = r ? r.mod : 'notfound';
    if (cache.has(mod)) return cache.get(mod);
    const seen = new Set(), list = [];
    closure('app.js', seen, list);
    closure(`pages/${mod}.js`, seen, list);
    const html = list.map(f => `<link rel="modulepreload" href="/js/${f}">`).join('');
    cache.set(mod, html);
    return html;
  };
}
