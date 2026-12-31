// The digital tasbeeh device (a finger tally counter) drawn in SVG: strap, body with a chosen skin, LCD with
// seven-segment digits, the big count button and the small reset button. Original drawing for Alfrzo Ilm (Dec 2026);
// the skins are made here from shapes and gradients (no pictures copied from anywhere).

const NS = 'http://www.w3.org/2000/svg';

export const SKINS = ['rose', 'clay', 'wave', 'stone', 'ruby', 'emerald'];

// a small seeded random so every skin looks the same each time
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function cracks(seed, color, width, n) {
  const r = rand(seed); let out = '';
  for (let i = 0; i < n; i++) {
    let x = 50 + r() * 200, y = 90 + r() * 240, d = `M${x.toFixed(1)},${y.toFixed(1)}`;
    const ang0 = r() * Math.PI * 2;
    for (let k = 0; k < 7; k++) {
      const ang = ang0 + (r() - 0.5) * 1.4, len = 6 + r() * 14;
      x += Math.cos(ang) * len; y += Math.sin(ang) * len; d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
      if (r() < 0.3) { const bx = x + (r() - 0.5) * 22, by = y + (r() - 0.5) * 22; out += `<path d="M${x.toFixed(1)},${y.toFixed(1)} L${bx.toFixed(1)},${by.toFixed(1)}" stroke="${color}" stroke-width="${width * 0.6}" fill="none" stroke-linecap="round"/>`; }
    }
    out += `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return out;
}

function roses() {
  const r = rand(7); let out = '';
  for (let i = 0; i < 26; i++) {
    const cx = 40 + r() * 220, cy = 80 + r() * 260, s = 10 + r() * 16, hue = r() < 0.5 ? '#f0abfc' : '#c4b5fd';
    out += `<g opacity="${(0.35 + r() * 0.4).toFixed(2)}" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${(r() * 360).toFixed(0)})">` +
      `<circle r="${s.toFixed(1)}" fill="${r() < 0.5 ? '#a855f7' : '#db2777'}" opacity=".55"/>` +
      `<path d="M0,0 m${-s * 0.6},0 a${s * 0.6},${s * 0.6} 0 1,1 ${s * 1.2},0 a${s * 0.42},${s * 0.42} 0 1,1 ${-s * 0.84},0 a${s * 0.25},${s * 0.25} 0 1,1 ${s * 0.5},0" stroke="${hue}" stroke-width="1.6" fill="none"/>` +
      `<path d="M${-s},${s * 0.2} q${s * 0.5},${-s * 0.9} ${s * 1.1},${-s * 0.2}" stroke="#4c1d95" stroke-width="1.2" fill="none" opacity=".6"/></g>`;
  }
  return out;
}

function stones() {
  const r = rand(11); let out = '';
  for (let row = 0; row < 12; row++) {
    const off = row % 2 ? -17 : 0;
    for (let col = 0; col < 10; col++) {
      const g = Math.round(85 + r() * 55), b = g + Math.round(r() * 14);
      out += `<rect x="${30 + col * 34 + off}" y="${84 + row * 22}" width="32" height="20" rx="2" fill="rgb(${g - 6},${g},${b})" stroke="#262b31" stroke-width="2"/>`;
    }
  }
  return out;
}

function skinDefs(p) {
  return `
  <pattern id="${p}sk-rose" patternUnits="userSpaceOnUse" width="300" height="420"><rect width="300" height="420" fill="url(#${p}g-rose)"/>${roses()}</pattern>
  <linearGradient id="${p}g-rose" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset=".55" stop-color="#6d28d9"/><stop offset="1" stop-color="#3b1a8f"/></linearGradient>
  <pattern id="${p}sk-clay" patternUnits="userSpaceOnUse" width="300" height="420"><rect width="300" height="420" fill="url(#${p}g-clay)"/>${cracks(3, '#1b0d06', 2.2, 16)}</pattern>
  <linearGradient id="${p}g-clay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c06a43"/><stop offset="1" stop-color="#7e3a1f"/></linearGradient>
  <linearGradient id="${p}sk-wave" x1="0" y1="0" x2="1" y2=".55">
    <stop offset="0" stop-color="#c026d3"/><stop offset=".18" stop-color="#c026d3"/><stop offset=".18" stop-color="#9333ea"/><stop offset=".34" stop-color="#9333ea"/>
    <stop offset=".34" stop-color="#6d28d9"/><stop offset=".5" stop-color="#6d28d9"/><stop offset=".5" stop-color="#4338ca"/><stop offset=".66" stop-color="#4338ca"/>
    <stop offset=".66" stop-color="#2563eb"/><stop offset=".82" stop-color="#2563eb"/><stop offset=".82" stop-color="#1d4ed8"/><stop offset="1" stop-color="#1e3a8a"/></linearGradient>
  <pattern id="${p}sk-stone" patternUnits="userSpaceOnUse" width="300" height="420"><rect width="300" height="420" fill="#4b525a"/>${stones()}</pattern>
  <pattern id="${p}sk-ruby" patternUnits="userSpaceOnUse" width="300" height="420"><rect width="300" height="420" fill="url(#${p}g-ruby)"/>${cracks(19, '#3b0712', 1.4, 7)}</pattern>
  <linearGradient id="${p}g-ruby" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f43f5e"/><stop offset=".5" stop-color="#e11d48"/><stop offset="1" stop-color="#9f1239"/></linearGradient>
  <linearGradient id="${p}sk-emerald" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10b981"/><stop offset=".55" stop-color="#047857"/><stop offset="1" stop-color="#064e3b"/></linearGradient>`;
}

// the body outline: wide top for the screen, a soft waist, a round bottom for the button
const BODY = 'M64,124 Q64,92 104,90 L196,90 Q236,92 236,124 L238,188 Q240,214 226,232 L230,298 Q228,334 188,336 L112,336 Q72,334 70,298 L74,232 Q60,214 62,188 Z';

// seven segments of one digit at (x, y), 24 x 40, as [name, x, y, w, h]
const SEG = (x, y) => [['a', x + 4, y, 16, 4], ['b', x + 20, y + 3, 4, 15], ['c', x + 20, y + 21, 4, 15], ['d', x + 4, y + 36, 16, 4],
  ['e', x, y + 21, 4, 15], ['f', x, y + 3, 4, 15], ['g', x + 4, y + 18, 16, 4]];
const ON = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const DIGITS = 4;

export function deviceSvg() {
  let digits = '';
  for (let i = 0; i < DIGITS; i++) {
    const x = 98 + i * 27;
    digits += `<g class="tbd-digit" transform="skewX(-6) translate(14,0)">` +
      SEG(x, 128).map(([n, sx, sy, w, hh]) => `<rect data-s="${n}" x="${sx}" y="${sy}" width="${w}" height="${hh}" rx="1.6"/>`).join('') + '</g>';
  }
  return `<svg class="tbd" viewBox="0 0 300 420" xmlns="${NS}" aria-hidden="true" focusable="false">
  <defs>${skinDefs('d-')}
    <linearGradient id="d-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".35" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
    <linearGradient id="d-lcd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6ebe1"/><stop offset="1" stop-color="#c3cbbd"/></linearGradient>
    <linearGradient id="d-bezel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3d42"/><stop offset=".25" stop-color="#0b0c0e"/><stop offset="1" stop-color="#1b1d21"/></linearGradient>
    <radialGradient id="d-btn" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e9ecef"/><stop offset="1" stop-color="#b8bec6"/></radialGradient>
    <linearGradient id="d-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fafc"/><stop offset=".45" stop-color="#8b939c"/><stop offset=".55" stop-color="#cfd5db"/><stop offset="1" stop-color="#4b5259"/></linearGradient>
    <filter id="d-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#000" flood-opacity=".55"/></filter>
  </defs>
  <g class="tbd-strap"><rect x="104" y="6" width="92" height="408" rx="46" fill="#dff7f2" fill-opacity=".18" stroke="#e6fffa" stroke-opacity=".45" stroke-width="2"/>
    <circle cx="150" cy="48" r="9" fill="#04110f" fill-opacity=".65"/><circle cx="150" cy="104" r="9" fill="#04110f" fill-opacity=".65"/>
    <circle cx="150" cy="352" r="9" fill="#04110f" fill-opacity=".65"/><circle cx="150" cy="384" r="9" fill="#04110f" fill-opacity=".65"/></g>
  <g filter="url(#d-shadow)">
    <path class="tbd-body" d="${BODY}" fill="url(#d-sk-rose)"/>
    <path d="${BODY}" fill="url(#d-gloss)"/>
    <path d="${BODY}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"/>
  </g>
  <rect x="78" y="106" width="144" height="88" rx="30" fill="url(#d-bezel)"/>
  <rect x="86" y="116" width="128" height="62" rx="7" fill="url(#d-lcd)" stroke="#f5f7f4" stroke-width="2.5"/>
  <rect x="90" y="119" width="120" height="14" rx="5" fill="#fff" opacity=".22"/>
  <g class="tbd-lcd">${digits}</g>
  <g class="tbd-reset-g"><circle cx="214" cy="226" r="14" fill="#1f2328"/><circle cx="214" cy="226" r="12" fill="url(#d-metal)"/><circle cx="212" cy="223" r="6" fill="#fff" opacity=".55"/></g>
  <g class="tbd-btn-g"><circle cx="150" cy="270" r="48" fill="#202428"/><circle cx="150" cy="270" r="45" fill="url(#d-metal)"/>
    <circle cx="150" cy="270" r="37" fill="#9aa1a9"/><circle cx="150" cy="270" r="35" fill="url(#d-btn)"/><ellipse cx="141" cy="257" rx="16" ry="9" fill="#fff" opacity=".7"/></g>
</svg>`;
}

/** Shows [n] on the LCD (the last four digits; leading zeros blank, unlit segments faint like a real counter). */
export function showNumber(svg, n) {
  const s = String(Math.max(0, n) % 10 ** DIGITS).padStart(DIGITS, ' ');
  svg.querySelectorAll('.tbd-digit').forEach((g, i) => {
    const ch = s[i], on = ch === ' ' ? '' : ON[ch];
    g.querySelectorAll('rect').forEach(r => r.classList.toggle('on', on.includes(r.dataset.s)));
  });
}

export function setSkin(svg, skin) {
  svg.querySelector('.tbd-body').setAttribute('fill', `url(#d-sk-${SKINS.includes(skin) ? skin : 'rose'})`);
}

/** A small round swatch of a skin for the chooser. */
export function swatchSvg(skin) {
  if (!SKINS.includes(skin)) skin = 'rose';   // the name goes into markup: only our own names
  return `<svg viewBox="0 0 300 420" aria-hidden="true"><defs>${skinDefs('s' + skin + '-')}</defs><path d="${BODY}" fill="url(#s${skin}-sk-${skin})"/></svg>`;
}

// a soft click (Web Audio), only when sound is on
let ac;
export function tick(strong, loud = 1) {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.frequency.value = strong ? 880 : 1400;
    g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime((strong ? 0.12 : 0.06) * loud, ac.currentTime + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (strong ? 0.25 : 0.04));
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + (strong ? 0.26 : 0.05));
  } catch { /* no audio */ }
}
