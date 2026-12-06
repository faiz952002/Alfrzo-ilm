// Bounded fixed-window rate limiter for the calling endpoints only (D1: separate from the payment limiter).
// * IPv4-mapped IPv6 (::ffff:a.b.c.d) is treated as IPv4; IPv6 addresses are grouped by their /64 prefix.
// * At most maxEntries keys per window. When the table is full, a new key falls back to a COARSER shared bucket
//   (IPv6 /48, IPv4 /24, others: one overflow bucket) instead of growing memory or refusing everyone.
import net from 'node:net';

function expand6(ip) {
  const [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail !== undefined ? (tail ? tail.split(':') : []) : null;
  const parts = t === null ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return parts.length === 8 ? parts.map(p => p.padStart(4, '0').toLowerCase()) : null;
}

// the key used for an address, and the coarser key used when the table is full
export function ipKeys(raw) {
  let ip = String(raw || '').trim().replace(/^\[|\]$/g, '').split('%')[0];
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); if (m) ip = m[1];
  if (net.isIPv4(ip)) { const o = ip.split('.'); return { key: 'v4:' + ip, coarse: `v4n:${o[0]}.${o[1]}.${o[2]}` }; }
  if (net.isIPv6(ip)) { const p = expand6(ip); if (p) return { key: 'v6:' + p.slice(0, 4).join(':'), coarse: 'v6n:' + p.slice(0, 3).join(':') }; }
  return { key: 'other', coarse: 'other' };
}

export class BoundedLimiter {
  constructor(maxEntries) { this.max = maxEntries; this.hits = new Map(); this.timer = setInterval(() => this.sweep(), 30_000); this.timer.unref(); }
  sweep(now = Date.now()) { for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k); }
  get size() { return this.hits.size; }
  // returns true when ALLOWED. `key` is used while there is room; otherwise `coarse` (shared by many keys).
  take(key, coarse, limit, windowMs, now = Date.now()) {
    let k = key;
    if (!this.hits.has(k) && this.hits.size >= this.max) { this.sweep(now); if (this.hits.size >= this.max) k = 'overflow:' + coarse; }
    let e = this.hits.get(k);
    if (!e || e.reset <= now) { e = { n: 0, reset: now + windowMs }; this.hits.set(k, e); }
    e.n++;
    return e.n <= limit;
  }
  // current count of a key in its window (0 when absent or expired); does not count as a hit
  count(key, now = Date.now()) { const e = this.hits.get(key); return e && e.reset > now ? e.n : 0; }
  stop() { clearInterval(this.timer); }
}
