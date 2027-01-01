// The 20 ringtones for incoming calls (js/ring.js plays them, Settings chooses one). They are all made here from simple
// waves and noise when they are needed: no recordings, nothing under anyone's copyright, nothing to download. No verse,
// no adhan and no dua is used as a ringtone, out of respect.
// Each one is a loop: RING[id](put, L) fills L seconds. render(id) gives the samples, checked by tests/ring.test.mjs.
// 100 more in an Islamic style (daff, voices, ney, oud, nature) are in js/ringislam.js.
import { ISLAMIC, renderIslamic } from './ringislam.js';
export const RATE = 22050;
const TAU = Math.PI * 2;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

// one sound: f (Hz) may slide to f2; parts: [[multiple, loudness, dies away in s], ...]
const mk = (out) => ({
  tone(at, dur, f, a = 0.5, { f2 = f, parts = [[1, 1]], attack = 0.006, release = 0.02, fade = 0, vib = 0, vibHz = 6, trem = 0, tremHz = 20 } = {}) {
    const i0 = Math.round(at * RATE), n = Math.round(dur * RATE); let ph = 0;
    for (let i = 0; i < n && i0 + i < out.length; i++) {
      const t = i / RATE, q = i / n; ph += (f + (f2 - f) * q + vib * Math.sin(TAU * vibHz * t)) / RATE;
      let v = 0; for (const [m, l, d] of parts) if (f * m < RATE * 0.45) v += l * Math.sin(TAU * ph * m) * (d ? Math.exp(-t / d) : 1);
      const env = Math.min(1, t / attack) * Math.min(1, (dur - t) / release) * (fade ? Math.exp(-t / fade) : 1) * (trem ? 1 - trem + trem * (0.5 + 0.5 * Math.sin(TAU * tremHz * t)) : 1);
      out[i0 + i] += v * a * Math.max(0, env);
    }
  },
  noise(at, dur, a, lowHz, highHz, fade) {
    const i0 = Math.round(at * RATE), n = Math.round(dur * RATE), k1 = 1 - Math.exp((-TAU * highHz) / RATE), k2 = 1 - Math.exp((-TAU * lowHz) / RATE); let x1 = 0, x2 = 0;
    for (let i = 0; i < n && i0 + i < out.length; i++) { const t = i / RATE; x1 += (rnd() * 2 - 1 - x1) * k1; x2 += (x1 - x2) * k2; out[i0 + i] += (x1 - x2) * a * Math.exp(-t / fade) * Math.min(1, t / 0.002) * Math.min(1, (dur - t) / 0.01); }
  },
});
const BELL = [[1, 1, 0.9], [2.0, 0.5, 0.6], [2.76, 0.35, 0.35], [5.4, 0.16, 0.16]], GLASS = [[1, 1, 0.5], [2.32, 0.4, 0.3], [4.25, 0.2, 0.14]], WOOD = [[1, 1, 0.12], [3.9, 0.35, 0.04], [9.2, 0.12, 0.015]], REED = [[1, 1], [3, 0.33], [5, 0.2], [7, 0.12]];

// id: [seconds of the loop, (sounds) => ...]
const RING = {
  classic: [3, s => { for (const t of [0, 0.62]) for (const f of [400, 450]) s.tone(t, 0.42, f, 0.42, { parts: [[1, 1], [2, 0.22], [3, 0.12]], trem: 0.55, tremHz: 25 }); }],
  oldbell: [3, s => { for (const t of [0, 0.75]) for (let i = 0; i < 12; i++) s.tone(t + i * 0.045, 0.3, i % 2 ? 1180 : 1420, 0.3, { parts: BELL, fade: 0.1, attack: 0.001 }); }],
  digital: [2, s => { for (const t of [0, 0.5]) for (let i = 0; i < 4; i++) s.tone(t + i * 0.09, 0.06, i % 2 ? 1568 : 1245, 0.4, { parts: REED }); }],
  office: [2.6, s => { for (const t of [0, 0.7]) for (let i = 0; i < 14; i++) s.tone(t + i * 0.036, 0.036, i % 2 ? 1040 : 830, 0.42, { parts: [[1, 1], [2, 0.3]], attack: 0.003, release: 0.004 }); }],
  chime: [3, s => { [[0, 1046], [0.32, 880], [0.64, 698]].forEach(([t, f]) => s.tone(t, 1.9, f, 0.42, { parts: BELL })); }],
  crystal: [2.8, s => { [[0, 2093], [0.16, 2637], [0.32, 3136], [0.9, 2637], [1.06, 3136]].forEach(([t, f]) => s.tone(t, 1.2, f, 0.36, { parts: GLASS })); }],
  drops: [2.4, s => { [[0, 620], [0.24, 840], [0.42, 520], [0.86, 760], [1.04, 1000], [1.3, 640]].forEach(([t, f]) => s.tone(t, 0.13, f, 0.6, { f2: f * 2.1, fade: 0.05, attack: 0.004 })); }],
  birds: [3.2, s => { for (const [t, f, n] of [[0, 3200, 4], [0.62, 4100, 3], [1.15, 2900, 5], [1.95, 3700, 4]]) for (let i = 0; i < n; i++) s.tone(t + i * 0.105, 0.08, f, 0.42, { f2: f * (i % 2 ? 1.28 : 0.8), vib: 180, vibHz: 38, attack: 0.012, release: 0.03 }); }],
  wood: [2.2, s => { for (const t of [0, 0.17, 0.34, 0.86, 1.03]) { s.tone(t, 0.3, 410, 0.8, { parts: WOOD, attack: 0.001 }); s.noise(t, 0.03, 0.8, 700, 3800, 0.006); } }],
  daff: [2.4, s => { for (const [t, a] of [[0, 1], [0.3, 0.55], [0.45, 0.55], [0.75, 1], [1.2, 0.8]]) { s.tone(t, 0.42, 250, 0.75 * a, { f2: 180, fade: 0.12, attack: 0.002, parts: [[1, 1], [1.6, 0.55, 0.08], [2.3, 0.4, 0.05], [3.6, 0.2, 0.03]] }); s.noise(t, 0.16, 0.9 * a, 2600, 9000, 0.04); } }],
  crickets: [2.4, s => { for (const t of [0, 0.42, 0.84, 1.5]) for (let i = 0; i < 6; i++) s.tone(t + i * 0.042, 0.03, 4300 + (i % 2) * 120, 0.42, { trem: 0.5, tremHz: 90, attack: 0.005, release: 0.01 }); }],
  sonar: [2.6, s => { for (const [t, a] of [[0, 0.8], [0.22, 0.32], [0.44, 0.14], [1.2, 0.8], [1.42, 0.32]]) s.tone(t, 0.9, 1180, a, { fade: 0.2, parts: [[1, 1], [2, 0.12]] }); }],
  pulse: [2.4, s => { for (const t of [0, 0.8]) for (const f of [440, 660]) s.tone(t, 0.6, f, 0.42, { attack: 0.16, release: 0.3, parts: [[1, 1], [2, 0.2], [3, 0.08]] }); }],
  cuckoo: [2.6, s => { for (const t of [0, 1.05]) { s.tone(t, 0.22, 830, 0.6, { parts: [[1, 1], [2, 0.18], [3, 0.08]], attack: 0.02, release: 0.06 }); s.tone(t + 0.3, 0.36, 660, 0.6, { parts: [[1, 1], [2, 0.18], [3, 0.08]], attack: 0.02, release: 0.12 }); } }],
  doorbell: [3, s => { s.tone(0, 1.5, 784, 0.55, { parts: BELL }); s.tone(0.55, 1.9, 622, 0.55, { parts: BELL }); }],
  bars: [2.4, s => { [[0, 523], [0.15, 659], [0.3, 784], [0.45, 1046], [0.9, 784], [1.05, 1046]].forEach(([t, f]) => s.tone(t, 0.5, f, 0.6, { parts: [[1, 1, 0.22], [3.95, 0.3, 0.06], [9.6, 0.1, 0.02]], attack: 0.002 })); }],
  windchimes: [4, s => { const f = [1318, 1480, 1760, 1976, 2217, 2637]; for (let i = 0; i < 13; i++) s.tone(i * 0.2 + rnd() * 0.12, 1.3, f[Math.floor(rnd() * 6)], 0.2 + rnd() * 0.2, { parts: GLASS }); }],
  signal: [2.2, s => { for (const [t, d] of [[0, 0.06], [0.12, 0.06], [0.24, 0.06], [0.42, 0.2], [0.9, 0.06], [1.02, 0.06], [1.14, 0.06], [1.32, 0.2]]) s.tone(t, d, 920, 0.6, { parts: [[1, 1], [2, 0.2], [3, 0.1]] }); }],
  rising: [2.6, s => { [392, 494, 587, 784, 988, 1175].forEach((f, i) => s.tone(i * 0.16, 0.34, f, 0.45, { parts: [[1, 1], [2, 0.3], [4, 0.1]], fade: 0.2 })); s.tone(1.1, 0.8, 1175, 0.5, { parts: BELL }); }],
  loud: [1.6, s => { for (const t of [0, 0.34, 0.68]) s.tone(t, 0.28, 900, 0.6, { f2: 1900, parts: REED, attack: 0.004 }); }],
};
export const TONES = Object.keys(RING);
export const DEFAULT_TONE = 'classic';
export const toneOf = id => (TONES.includes(id) || ISLAMIC.includes(id) ? id : DEFAULT_TONE);

export function render(id) {
  if (ISLAMIC.includes(id)) return renderIslamic(id);
  const [len, make] = RING[toneOf(id)], out = new Float32Array(Math.round(len * RATE)); seed = 7; make(mk(out));
  let top = 0; for (const v of out) top = Math.max(top, Math.abs(v));
  const n = out.length, f = Math.round(RATE * 0.02); for (let i = 0; i < n; i++) out[i] *= (0.92 / top) * Math.min(1, (n - 1 - i) / f);
  return out;
}
