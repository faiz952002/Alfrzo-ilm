// Turning a page of the open Mushaf (js/mushaf.js): the leaf follows the finger like paper. It rolls round a cylinder
// whose axis lies half way between the corner and the finger, and may not tear at the spine.
// A leaf has its own axes: u from the spine (0) to the outer edge (W), y from the top (0) to the bottom (H). Turned over,
// it lies on the other side of the spine (u from 0 to -W). No library, no picture: the two sides are drawn from the
// same words as the pages (a canvas each).
const PI = Math.PI;

// the leaf held at the outer edge at height yc and pulled to (px, py): the line where the paper leaves the page
// (n·x = t, n pointing to the held corner) and the radius of the roll. null: it lies flat.
export function fold(W, H, yc, px, py, r0) {
  // the held point cannot be further from the two ends of the spine than the paper allows
  for (const s of [0, H, yc]) { const m = Math.hypot(W, yc - s), l = Math.hypot(px, py - s); if (l > m) { px *= m / l; py = s + ((py - s) * m) / l; } }
  const vx = W - px, vy = yc - py, dist = Math.hypot(vx, vy);
  if (dist < 0.5) return null;
  const nx = vx / dist, ny = vy / dist, c = nx * W + ny * yc;
  const slack = Math.min(c, c - ny * H) * 2 - dist;           // how far the line is from the nearer end of the spine
  const r = Math.max(0, Math.min(r0, dist / PI, slack / PI));
  return { nx, ny, r, t: c - (dist + PI * r) / 2, px, py, dist };
}
// where a point at distance d behind the line goes: [along n, height]
export const roll = (d, r) => (d <= 0 ? [d, 0] : d >= PI * r ? [PI * r - d, 2 * r] : [r * Math.sin(d / r), r * (1 - Math.cos(d / r))]);

// the part of a polygon with a <= n·x <= b
export function cut(poly, nx, ny, a, b) {
  for (const [k, sign] of [[a, 1], [b, -1]]) {
    if (!Number.isFinite(k)) continue;
    const out = [], side = p => (nx * p[0] + ny * p[1] - k) * sign;
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const f = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]); }
    });
    poly = out; if (poly.length < 3) return [];
  }
  return poly;
}

const trace = (ctx, poly) => { ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };

// draws the leaf on ctx, whose axes are the leaf's (u, y). front / back: canvases of the two sides; fm / bm put a canvas
// (its own pixels) on the leaf: [a, b, c, d, e, f]. outline: the shape of the paper.
export function drawLeaf(ctx, { W, H, outline, front, back, fm, bm }, f, dark = 0.34) {
  const face = (img, m) => { ctx.save(); ctx.transform(...m); ctx.drawImage(img, 0, 0); ctx.restore(); };
  if (!f) { ctx.save(); trace(ctx, outline); ctx.clip(); face(front, fm); ctx.restore(); return; }
  const { nx, ny, r, t } = f, reach = Math.hypot(W, H) * 2;
  const grad = (a, b, stops) => { const g = ctx.createLinearGradient(nx * a, ny * a, nx * b, ny * b); for (const [k, c] of stops) g.addColorStop(k, c); return g; };
  // the shadow on the page that comes to light
  const far = t + r, sh = Math.max(6, r * 1.5);
  ctx.save(); trace(ctx, cut([[-W, 0], [W, 0], [W, H], [-W, H]], nx, ny, t, far + sh)); ctx.clip();
  ctx.fillStyle = grad(far - r * 0.3, far + sh, [[0, `rgba(20,12,4,${dark})`], [0.4, `rgba(20,12,4,${dark * 0.4})`], [1, 'rgba(20,12,4,0)']]); ctx.fillRect(-W, -H, 2 * W, 3 * H); ctx.restore();
  // the part that still lies on the page
  const lying = cut(outline, nx, ny, -reach, t);
  if (lying.length) {
    ctx.save(); trace(ctx, lying); ctx.clip(); face(front, fm); ctx.restore();
  }
  // one strip: the paper between d0 and d1 behind the line, moved to where the roll takes it
  const strip = (d0, d1, img, m, paint) => {
    const poly = cut(outline, nx, ny, t + d0 - 0.6, t + d1); if (!poly.length) return;
    const flat = d0 >= PI * r, [a0, z0] = roll(d0, r), [a1] = roll(d1, r), s = flat ? -1 : (a1 - a0) / (d1 - d0), k = s - 1;
    const b = a0 - d0 - k * (t + d0), lift = -z0 * 0.22;
    ctx.save();
    ctx.transform(1 + k * nx * nx, k * nx * ny, k * nx * ny, 1 + k * ny * ny, nx * b, ny * b + lift);
    if (flat) {   // its shadow falls on what lies below
      ctx.save(); ctx.shadowColor = `rgba(20,12,4,${dark + 0.1})`; ctx.shadowBlur = Math.max(8, W * 0.09) * (f.k || 1); ctx.fillStyle = '#806a48'; trace(ctx, poly); ctx.fill(); ctx.restore();
    }
    trace(ctx, poly); ctx.clip(); face(img, m); if (paint) { ctx.fillStyle = paint; ctx.fillRect(-W, -H, 3 * W, 3 * H); }
    ctx.restore();
  };
  const N = r > 1 ? 12 : 0, tone = q => {            // q: 0..1 through the half turn
    const l = Math.sin(q * PI); return q < 0.62 ? `rgba(30,18,6,${(dark * l * (q < 0.5 ? 0.75 : 1)).toFixed(3)})` : `rgba(255,250,238,${(0.28 * Math.sin(((q - 0.62) / 0.38) * PI)).toFixed(3)})`;
  };
  for (let i = 0; i < N; i++) {
    const d0 = (PI * r * i) / N, d1 = (PI * r * (i + 1)) / N, up = i < N / 2;
    strip(d0, d1, up ? front : back, up ? fm : bm, grad(t + d0, t + d1, [[0, tone(i / N)], [1, tone((i + 1) / N)]]));
  }
  const s0 = t + PI * r;
  strip(PI * r, reach, back, bm, grad(s0, s0 + W * 0.3, [[0, `rgba(30,18,6,${dark * 0.42})`], [0.25, 'rgba(30,18,6,.05)'], [1, 'rgba(30,18,6,0)']]));
}
// the way of the held corner when a button turns the page: q 0..1 -> [u, y]
export const path = (W, H, yc, q) => [W * Math.cos(PI * q), yc + (yc > H / 2 ? -1 : 1) * H * 0.16 * Math.sin(PI * q)];
