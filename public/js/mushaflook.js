// The look of the Mushaf reader (js/mushaf.js): the ten colours, the ornament round a page, the heading of a surah, the
// book under the pages, and the coloured icons. All drawn here as SVG, so everything stays sharp at any size; the same
// drawing is used for the page on the screen (CSS) and for the page in the hand (canvas).
// paper / ink: page and letters; edge: the shaded side of the paper; stage: the ground behind the book; band / leaf / bloom: the ornament;
// pick: behind the chosen ayah; dark: light letters
export const THEMES = [
  { id: 'white', paper: '#ffffff', edge: '#efe9dd', ink: '#111111', stage: '#ffffff', band: '#0f6b3c', leaf: '#8ccf9b', bloom: '#e98a2d', pick: '#dcf3e2' },
  { id: 'cream', paper: '#fdf5e4', edge: '#ead9b8', ink: '#1a1206', stage: '#ffffff', band: '#0f6b3c', leaf: '#8ccf9b', bloom: '#e98a2d', pick: '#dff0d4' },
  { id: 'softgreen', paper: '#e8f5e6', edge: '#c5dfc2', ink: '#0d2c18', stage: '#f7fcf6', band: '#2b8a4b', leaf: '#b5e3b0', bloom: '#f2b53a', pick: '#c8e9c5' },
  { id: 'emerald', paper: '#0b5f48', edge: '#06402f', ink: '#fdf8e4', stage: '#f1faf6', band: '#063a2b', leaf: '#4fb38d', bloom: '#e9b949', pick: '#177a5f', dark: true },
  { id: 'sky', paper: '#dcf0ff', edge: '#b4d8f2', ink: '#0a2947', stage: '#f5fbff', band: '#0d74c4', leaf: '#a7d9ff', bloom: '#f6b73c', pick: '#bfe1fb' },
  { id: 'lightblue', paper: '#edf3ff', edge: '#c8d6f5', ink: '#111f52', stage: '#f8faff', band: '#3457c8', leaf: '#b3c6ff', bloom: '#f2a93b', pick: '#d3e0ff' },
  { id: 'lavender', paper: '#f1e9ff', edge: '#d3c2f0', ink: '#291850', stage: '#fbf8ff', band: '#6b44b8', leaf: '#cdb6f5', bloom: '#f0a63c', pick: '#dfd0fb' },
  { id: 'pink', paper: '#ffe9ef', edge: '#f0c3d0', ink: '#471326', stage: '#fff9fb', band: '#b63a66', leaf: '#f5b3c8', bloom: '#eeb04a', pick: '#ffd0dd' },
  { id: 'beige', paper: '#f1e1c4', edge: '#d3b98c', ink: '#35220c', stage: '#fdf9f1', band: '#7d5120', leaf: '#d9b77c', bloom: '#d9762b', pick: '#e3cfa3' },
  { id: 'black', paper: '#0f1115', edge: '#000000', ink: '#f3ead2', stage: '#0a0e18', band: '#12352a', leaf: '#4c8f6d', bloom: '#d9a63c', pick: '#24402f', dark: true },
];
export const themeOf = id => THEMES.find(x => x.id === id) || THEMES[1];
const GOLD = '#d9a93f', CREAM = '#fbf0cf';
export const svgUrl = s => `data:image/svg+xml,${encodeURIComponent(s)}`;
const n = x => Math.round(x * 100) / 100;

// one length of the ornament (120 x 40): two winding stems, leaves on them, and a flower where they meet
const almond = (x, y, a, l, w, fill) => `<path transform="translate(${x} ${y}) rotate(${a})" d="M0 0C${l * 0.3} ${-w} ${l * 0.75} ${-w * 0.8} ${l} 0C${l * 0.75} ${w * 0.8} ${l * 0.3} ${w} 0 0Z" fill="${fill}" stroke="${CREAM}" stroke-width=".9"/>`;
const flower = (x, y, r, petals, a, b) => Array.from({ length: petals }, (_, i) => almond(x, y, (360 / petals) * i, r, r * 0.42, a)).join('') + `<circle cx="${x}" cy="${y}" r="${r * 0.3}" fill="${b}" stroke="${CREAM}" stroke-width=".8"/>`;
const tile = t => `<path d="M0 20C15 1 45 1 60 20S105 39 120 20" fill="none" stroke="${CREAM}" stroke-width="2.4"/><path d="M0 20C15 39 45 39 60 20S105 1 120 20" fill="none" stroke="${GOLD}" stroke-width="1.7"/>`
  + almond(19, 8, 40, 15, 5, t.leaf) + almond(43, 8, 150, 13, 4.4, t.bloom) + almond(19, 32, -40, 15, 5, t.bloom) + almond(43, 32, -150, 13, 4.4, t.leaf)
  + almond(79, 8, 40, 15, 5, t.bloom) + almond(103, 8, 150, 13, 4.4, t.leaf) + almond(79, 32, -40, 15, 5, t.leaf) + almond(103, 32, -150, 13, 4.4, t.bloom)
  + flower(60, 20, 12, 8, t.bloom, CREAM) + flower(0, 20, 12, 6, CREAM, t.bloom) + flower(120, 20, 12, 6, CREAM, t.bloom) + flower(30, 20, 7, 4, t.leaf, GOLD) + flower(90, 20, 7, 4, t.leaf, GOLD);

// the frame of a page: w x h, a band of width b; at the bottom the place of the page number
export function frameSvg(w, h, b, t) {
  const run = (id, len) => { const k = Math.max(1, Math.round(len / (b * 3))), s = len / k; return [`<pattern id="${id}" width="${n(s)}" height="${n(b)}" patternUnits="userSpaceOnUse"><g transform="scale(${s / 120} ${b / 40})">${tile(t)}</g></pattern>`, s]; };
  const iw = w - 2 * b, ih = h - 2 * b, [pa] = run('a', iw), [pb] = run('b', ih), l = b * 0.07;
  const corner = (x, y) => `<g transform="translate(${n(x)} ${n(y)}) scale(${b / 40})"><rect width="40" height="40" fill="${t.band}"/><rect x="3" y="3" width="34" height="34" fill="none" stroke="${GOLD}" stroke-width="1.6"/>${flower(20, 20, 16, 8, t.bloom, CREAM)}${flower(20, 20, 9, 8, t.leaf, GOLD)}</g>`;
  const cw = Math.max(b * 3.6, w * 0.2), ch = b * 1.3, cx = w / 2, cy = h - b * 0.68, e = ch * 0.55;
  const loz = `M${n(cx - cw / 2)} ${n(cy)}L${n(cx - cw / 2 + e)} ${n(cy - ch / 2)}H${n(cx + cw / 2 - e)}L${n(cx + cw / 2)} ${n(cy)}L${n(cx + cw / 2 - e)} ${n(cy + ch / 2)}H${n(cx - cw / 2 + e)}Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}"><defs>${pa}${pb}</defs>`
    + `<path fill-rule="evenodd" fill="${t.band}" d="M0 0H${n(w)}V${n(h)}H0ZM${n(b)} ${n(b)}V${n(h - b)}H${n(w - b)}V${n(b)}Z"/>`
    + `<g transform="translate(${n(b)} 0)"><rect width="${n(iw)}" height="${n(b)}" fill="url(#a)"/></g><g transform="translate(${n(b)} ${n(h - b)})"><rect width="${n(iw)}" height="${n(b)}" fill="url(#a)"/></g>`
    + `<g transform="translate(${n(b)} ${n(b)}) rotate(90)"><rect width="${n(ih)}" height="${n(b)}" fill="url(#b)"/></g><g transform="translate(${n(w)} ${n(b)}) rotate(90)"><rect width="${n(ih)}" height="${n(b)}" fill="url(#b)"/></g>`
    + corner(0, 0) + corner(w - b, 0) + corner(0, h - b) + corner(w - b, h - b)
    + `<g fill="none"><rect x="${n(l / 2)}" y="${n(l / 2)}" width="${n(w - l)}" height="${n(h - l)}" stroke="${t.band}" stroke-width="${n(l * 1.6)}"/><rect x="${n(l * 1.7)}" y="${n(l * 1.7)}" width="${n(w - l * 3.4)}" height="${n(h - l * 3.4)}" stroke="${GOLD}" stroke-width="${n(l)}"/>`
    + `<rect x="${n(b)}" y="${n(b)}" width="${n(iw)}" height="${n(ih)}" stroke="${GOLD}" stroke-width="${n(l * 1.3)}"/><rect x="${n(b + l * 1.4)}" y="${n(b + l * 1.4)}" width="${n(iw - l * 2.8)}" height="${n(ih - l * 2.8)}" stroke="${t.dark ? GOLD : t.band}" stroke-width="${n(l * 0.8)}"/></g>`
    + `<path d="${loz}" fill="${t.paper}" stroke="${t.dark ? GOLD : t.band}" stroke-width="${n(l * 1.4)}"/></svg>`;
}
// the heading of a surah: w x h
export function headSvg(w, h, t) {
  const k = Math.max(2, Math.round(w / (h * 2.6))), s = w / k, c = w * 0.62, x = (w - c) / 2, e = h * 0.36, m = h * 0.1;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}"><defs><pattern id="p" width="${n(s)}" height="${n(h)}" patternUnits="userSpaceOnUse"><g transform="scale(${s / 120} ${h / 40})">${tile(t)}</g></pattern></defs>`
    + `<rect width="${n(w)}" height="${n(h)}" rx="${n(h * 0.12)}" fill="${t.band}"/><rect width="${n(w)}" height="${n(h)}" rx="${n(h * 0.12)}" fill="url(#p)"/><rect x="${n(m / 2)}" y="${n(m / 2)}" width="${n(w - m)}" height="${n(h - m)}" rx="${n(h * 0.1)}" fill="none" stroke="${GOLD}" stroke-width="${n(m * 0.55)}"/>`
    + `<path d="M${n(x)} ${n(h / 2)}C${n(x + e * 0.4)} ${n(h * 0.42)} ${n(x + e * 0.5)} ${n(m)} ${n(x + e * 1.6)} ${n(m)}H${n(x + c - e * 1.6)}C${n(x + c - e * 0.5)} ${n(m)} ${n(x + c - e * 0.4)} ${n(h * 0.42)} ${n(x + c)} ${n(h / 2)}C${n(x + c - e * 0.4)} ${n(h * 0.58)} ${n(x + c - e * 0.5)} ${n(h - m)} ${n(x + c - e * 1.6)} ${n(h - m)}H${n(x + e * 1.6)}C${n(x + e * 0.5)} ${n(h - m)} ${n(x + e * 0.4)} ${n(h * 0.58)} ${n(x)} ${n(h / 2)}Z" fill="${t.paper}" stroke="${GOLD}" stroke-width="${n(m * 0.55)}"/></svg>`;
}
// the book under the two pages (2W x H, the lower edge bent by dip at the spine): cover, stand and the sheets below -
// on the right those already read, on the left those still to come (part: 0..1)
export function bookSvg(W, H, dip, t, part, one, stand = true) {
  const ex = W * (one ? 0.018 : 0.05), bw = one ? W : 2 * W, tl = one ? ex * 0.5 : ex * (0.3 + 0.45 * (1 - part)), tr = one ? ex * 0.5 : ex * (0.3 + 0.45 * part), th = W * (one ? 0.022 : 0.05);
  const low = (dy, a, b) => (one ? `L${n(-a)} ${n(H + dy)}H${n(W + b)}` : `L${n(-a)} ${n(H + dy)}C${n(W * 0.5)} ${n(H + dy)} ${n(W * 0.8)} ${n(H + dy + dip * 0.5)} ${n(W)} ${n(H + dy + dip)}C${n(W * 1.2)} ${n(H + dy + dip * 0.5)} ${n(W * 1.5)} ${n(H + dy)} ${n(2 * W + b)} ${n(H + dy)}`);
  const lines = []; for (let i = 1; i < 5; i++) { const f = i / 5; lines.push(`M${n(-tl * f)} ${n(W * 0.02)}V${n(H + th * f)}`, `M${n(bw + tr * f)} ${n(W * 0.02)}V${n(H + th * f)}`, `M${n(-tl * f)} ${n(H + th * f)}${low(th * f, tl * f, tr * f)}`); }
  const dark = t.dark && t.id === 'black', sheet = dark ? ['#3a3326', '#6b6048'] : ['#f6e9cf', '#c9a673'], v = [-ex * 1.6, -W * 0.03, bw + ex * 3.2, H + th + dip + W * 0.16];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.map(n).join(' ')}" width="${n(v[2])}" height="${n(v[3])}" style="left:${n(v[0])}px;top:${n(v[1])}px" aria-hidden="true"><defs>`
    + `<linearGradient id="mqc" x1="0" x2="1"><stop offset="0" stop-color="#5a7a5c"/><stop offset=".012" stop-color="#2f4a34"/><stop offset=".5" stop-color="#1d3424"/><stop offset=".988" stop-color="#2f4a34"/><stop offset="1" stop-color="#5a7a5c"/></linearGradient>`
    + `<linearGradient id="mqw" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8a4a1c"/><stop offset="1" stop-color="#4d2409"/></linearGradient><linearGradient id="mqs" x1="0" x2="1"><stop offset="0" stop-color="${sheet[1]}"/><stop offset=".03" stop-color="${sheet[0]}"/><stop offset=".48" stop-color="${sheet[0]}"/><stop offset=".5" stop-color="${sheet[1]}"/><stop offset=".52" stop-color="${sheet[0]}"/><stop offset=".97" stop-color="${sheet[0]}"/><stop offset="1" stop-color="${sheet[1]}"/></linearGradient>`
    + `<radialGradient id="mqg"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>`
    + (stand ? `<ellipse cx="${n(bw / 2)}" cy="${n(H + th + W * 0.06)}" rx="${n(bw * 0.55)}" ry="${n(W * 0.075)}" fill="url(#mqg)"/>`
    + `<path d="M${n(bw * 0.06)} ${n(H + th)}H${n(bw * 0.94)}L${n(bw * 0.9)} ${n(H + th + W * 0.075)}H${n(bw * 0.1)}Z" fill="url(#mqw)"/>` : '')
    + `<path d="M${n(-ex)} ${n(W * 0.03)}Q${n(-ex)} ${n(-W * 0.012)} ${n(-ex * 0.4)} ${n(-W * 0.012)}H${n(bw + ex * 0.4)}Q${n(bw + ex)} ${n(-W * 0.012)} ${n(bw + ex)} ${n(W * 0.03)}V${n(H + th * 0.9)}Q${n(bw + ex)} ${n(H + th * 1.5)} ${n(bw + ex * 0.2)} ${n(H + th * 1.5)}${one ? '' : `H${n(W * 1.12)}Q${n(W)} ${n(H + th * 1.5 + dip * 1.4)} ${n(W * 0.88)} ${n(H + th * 1.5)}`}H${n(-ex * 0.2)}Q${n(-ex)} ${n(H + th * 1.5)} ${n(-ex)} ${n(H + th * 0.9)}Z" fill="url(#mqc)" stroke="#142619" stroke-width="${n(W * 0.004)}"/>`
    + `<path d="M${n(-tl)} ${n(W * 0.012)}${low(th, tl, tr)}V${n(W * 0.012)}Z" fill="url(#mqs)"/><path d="${lines.join('')}" fill="none" stroke="${dark ? '#1b170e' : '#a07b47'}" stroke-opacity=".5" stroke-width="${n(Math.max(0.35, W * 0.0022))}"/></svg>`;
}

// coloured icons (24 x 24)
const B = '#1a73e8', G = '#1e9e4a', R = '#ea4335', Y = '#fbbc04', O = '#f98b16', V = '#9334e6';
const ART = {
  bookmark: `<path d="M5 2.5h14v19l-7-5-7 5z" fill="${O}"/><path d="M12 6.2l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6L8.200 9l2.600-.4z" fill="#fff"/>`,
  search: `<circle cx="10.500" cy="10.500" r="6.800" fill="#e8f0fe" stroke="${B}" stroke-width="2.700"/><path d="M15.800 15.800l5.200 5.200" stroke="${B}" stroke-width="3.200" stroke-linecap="round"/>`,
  translate: `<rect x="8.500" y="8" width="14" height="13.500" rx="2.500" fill="#c58af9"/><rect x="1.500" y="2.500" width="14" height="13.500" rx="2.500" fill="${V}"/><path d="M5.200 12.800L8.500 5.300l3.300 7.500M6.400 10.400h4.200" stroke="#fff" stroke-width="1.500" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.300 18.700c2.500-.8 4.500-2.600 5.300-5M12.800 12.900h7.200M16.300 11.500v1.400M14.300 14.900c1 1.700 2.700 3 5 3.700" stroke="#fff" stroke-width="1.200" fill="none" stroke-linecap="round"/>`,
  size: `<text x="0" y="19" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="20" fill="${B}">A</text><text x="13.500" y="19" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="15" fill="${G}">a</text>`,
  moon: '<path d="M20.500 14.800A9 9 0 1 1 9.600 3.300a7.200 7.200 0 0 0 10.900 11.500z" fill="#1b2a5c"/><circle cx="17.300" cy="5.800" r="1.200" fill="#fbbc04"/>',
  sun: `<circle cx="12" cy="12" r="5" fill="${Y}"/><path d="M12 1.800v3M12 19.200v3M1.800 12h3M19.200 12h3M4.800 4.800l2.100 2.100M17.100 17.100l2.100 2.100M4.800 19.200l2.100-2.100M17.100 6.900l2.100-2.100" stroke="${O}" stroke-width="2.200" stroke-linecap="round"/>`,
  index: `<circle cx="4.500" cy="5.500" r="2" fill="${R}"/><circle cx="4.500" cy="12" r="2" fill="${Y}"/><circle cx="4.500" cy="18.500" r="2" fill="${G}"/><path d="M10 5.500h11M10 12h11M10 18.500h11" stroke="${B}" stroke-width="2.800" stroke-linecap="round"/>`,
  reciter: `<path d="M4 14v-2.200a8 8 0 0 1 16 0V14" fill="none" stroke="${R}" stroke-width="2.500" stroke-linecap="round"/><rect x="2" y="12.500" width="6" height="8.500" rx="2.600" fill="${R}"/><rect x="16" y="12.500" width="6" height="8.500" rx="2.600" fill="${R}"/>`,
  palette: `<path d="M12 2.500a9.500 9.500 0 1 0 0 19c1.700 0 2.300-1.100 1.900-2.300-.5-1.500.3-2.900 2-2.900H18c2.200 0 3.500-1.600 3.500-3.900 0-5.500-4.200-9.900-9.500-9.900z" fill="#ffe7c2"/><circle cx="7" cy="12.500" r="1.900" fill="${R}"/><circle cx="9.600" cy="7.400" r="1.900" fill="${Y}"/><circle cx="14.900" cy="7" r="1.900" fill="${G}"/><circle cx="18" cy="11.200" r="1.900" fill="${B}"/>`,
  full: `<path d="M3 9V4.500A1.500 1.500 0 0 1 4.500 3H9" stroke="${B}"/><path d="M15 3h4.500A1.500 1.500 0 0 1 21 4.500V9" stroke="${R}"/><path d="M21 15v4.500a1.500 1.500 0 0 1-1.500 1.500H15" stroke="${G}"/><path d="M9 21H4.500A1.500 1.500 0 0 1 3 19.500V15" stroke="${Y}"/>`,
  more: `<rect x="3" y="3" width="8" height="8" rx="2.400" fill="${B}"/><rect x="13" y="3" width="8" height="8" rx="2.400" fill="${R}"/><rect x="3" y="13" width="8" height="8" rx="2.400" fill="${Y}"/><rect x="13" y="13" width="8" height="8" rx="2.400" fill="${G}"/>`,
  books: `<rect x="2.5" y="3" width="5.2" height="18" rx="1.4" fill="${G}"/><rect x="8.6" y="3" width="5.2" height="18" rx="1.4" fill="${O}"/><path d="M15.300 4.700l4-1.100a1.200 1.200 0 0 1 1.500.9l3 13.900a1.200 1.200 0 0 1-.9 1.400l-3.300.8a1.200 1.200 0 0 1-1.400-.9l-3.500-13.600a1.200 1.200 0 0 1 .6-1.400z" fill="${B}"/><path d="M3.800 7h2.600M3.800 17h2.600M9.900 7h2.600M9.900 17h2.6" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>`,
  heart: `<path d="M12 20.500S3 15.200 3 9.200A4.900 4.900 0 0 1 12 6.700a4.900 4.900 0 0 1 9 2.500c0 6-9 11.300-9 11.300z" fill="${R}"/>`,
  back2: `<path d="M12.500 5L6 12l6.500 7M19.500 5L13 12l6.500 7" stroke="${B}"/>`,
  next2: `<path d="M11.500 5l6.500 7-6.500 7M4.500 5L11 12l-6.500 7" stroke="${B}"/>`,
};
export function art(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', ('mq-art ' + cls).trim());
  if (/^(full|back2|next2)$/.test(name)) { s.setAttribute('fill', 'none'); s.setAttribute('stroke-width', '3'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); }
  s.innerHTML = ART[name] || ''; return s;
}
