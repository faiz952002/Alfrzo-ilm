import { h } from './ui.js';

// Small, dependency-free figures for the dashboards (Phase 7). Colours come from the theme (CSS variables).
const SVG = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.append(...kids); return el; };

// The migration that adds the dashboard functions (020) may not be on the database yet: such an error means "hide it".
export const missingFn = e => /does not exist|schema cache|PGRST202|404/.test(`${e?.message || ''} ${e?.code || ''}`);

// figure tiles; each item: { n, label, href?, sub?, tone? }
export function tiles(items, cls = '', itemCls = '') {
  return h('div.dash-tiles' + cls, items.map(x => h((x.href ? 'a.dash-tile' : 'div.dash-tile') + itemCls, { ...(x.href ? { href: x.href } : {}), ...(x.tone ? { 'data-tone': x.tone } : {}), ...(x.key ? { 'data-k': x.key } : {}) },
    h('b', String(x.n ?? 0)), h('span.small', x.label), x.sub ? h('span.small.muted', x.sub) : null)));
}

// period chips: 7 / 30 / 90 (/ 365) days
export function rangeChips(cur, options, label, onPick) {
  const box = h('div.chips.dash-range', { role: 'group', 'aria-label': label });
  const paint = v => box.replaceChildren(...options.map(([d, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(d === v), 'data-days': d, onclick: () => { paint(d); onPick(d); } }, l)));
  paint(cur);
  return box;
}

// Bar chart of one day-by-day series. Long periods are summed per week so the bars stay readable.
// The figure carries a text summary for screen readers (total, highest day).
export function barChart(series, key, { title, fmt = n => String(n), weekly = series.length > 92 } = {}) {
  let pts = series.map(d => ({ day: d.day, v: Number(d[key]) || 0 }));
  if (weekly) {
    const w = [];
    pts.forEach((p, i) => { if (i % 7 === 0) w.push({ day: p.day, v: 0 }); w[w.length - 1].v += p.v; });
    pts = w;
  }
  const total = pts.reduce((n, p) => n + p.v, 0), max = Math.max(1, ...pts.map(p => p.v));
  const W = 300, H = 90, gap = pts.length > 60 ? 0.5 : 1.5, bw = Math.max(0.8, W / pts.length - gap);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H + 2}`, preserveAspectRatio: 'none', class: 'dash-bars', 'aria-hidden': 'true', focusable: 'false' },
    s('line', { x1: 0, x2: W, y1: H + 0.5, y2: H + 0.5, class: 'axis' }),
    ...pts.map((p, i) => {
      const bh = p.v ? Math.max(2, (p.v / max) * (H - 4)) : 0;
      return s('rect', { x: (i * W) / pts.length + gap / 2, y: H - bh, width: bw, height: bh, rx: Math.min(2, bw / 2) }, s('title', {}, `${p.day}: ${fmt(p.v)}`));
    }));
  const best = pts.reduce((a, p) => (p.v > a.v ? p : a), pts[0] || { v: 0, day: '' });
  const first = pts[0]?.day || '', last = pts[pts.length - 1]?.day || '';
  return h('figure.card.dash-chart', { 'data-series': key, role: 'img', 'aria-label': `${title}: ${fmt(total)} (${first} – ${last})${best.v ? `; highest ${fmt(best.v)} on ${best.day}` : ''}` },
    h('figcaption', h('span', title), h('b', fmt(total))),
    svg,
    h('div.dash-axis.small.muted', { 'aria-hidden': 'true' }, h('span', first), h('span', last)));
}

// horizontal bars: [{ label, n }]
export function hbars(rows, { fmt = n => String(n) } = {}) {
  const max = Math.max(1, ...rows.map(r => r.n));
  return h('div.dash-hbars', rows.map(r => h('div.dash-hbar',
    h('span.small', { dir: 'auto' }, r.label),
    h('span.dash-hbar-track', { 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((r.n / max) * 100)}%` })),
    h('b.small', fmt(r.n)))));
}

// download rows as a CSV file (figures only; text cells are quoted, and a leading = + - @ is neutralised for spreadsheets)
export function downloadCsv(filename, header, rows) {
  const cell = v => {
    let x = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(x) && typeof v !== 'number') x = `'${x}`;
    return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
  };
  const text = [header, ...rows].map(r => r.map(cell).join(',')).join('\n') + '\n';
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: filename, style: 'display:none' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return text;
}
