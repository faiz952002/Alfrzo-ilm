// Where to go after signing in (/login?next=…): only a page of this site. The browser's own URL rules decide, because
// they read "/\evil.example", "/<tab>/evil.example" and "/.//evil.example" as another site.
export function safeNext(next, origin = location.origin) {
  if (typeof next !== 'string' || !next.startsWith('/')) return '/';
  try {
    const u = new URL(next, origin);
    if (u.origin !== origin || u.pathname.startsWith('//') || /^\/(login|signup)/.test(u.pathname)) return '/';
    return u.pathname + u.search + u.hash;
  } catch { return '/'; }
}
