// The sound of a page being turned in the two books (js/openbook.js). It is made here from noise - no recording, nothing
// to download: paper brushing over paper, a few fine crackles, and the soft slap when the leaf lies down. Three different
// ones are made on first use (for a turn with a button, and shorter ones for a leaf let go by the finger) and played a
// little faster or slower each time, so that no two turns sound the same.
// The button beside the page number opens the choice: on or off, and how loud (0-100, 50 as it always was). It is kept on
// this device, for both books.
const KEY = 'alfrzo.page.sound', LOUD = 'alfrzo.page.volume';
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setSound(on) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } }
export const volume = () => { try { const v = Number(localStorage.getItem(LOUD) ?? NaN); return Number.isInteger(v) && v > 0 && v <= 100 ? v : 50; } catch { return 50; } };
// 0 switches the sound off; the volume before it is kept for when it is switched on again
export function setVolume(v) { if (v > 0) { try { localStorage.setItem(LOUD, String(Math.min(100, Math.round(v)))); } catch { /* private mode */ } } setSound(v > 0); }
// how loud the ear hears it grows slower than the number: 100 is three times the strength of 50, 10 a thirteenth. Never above 1.1 (the samples end at 0.9)
export const loudness = (v, force = 1) => Math.min(1.1, Math.min(1.2, force) * 0.34 * (v / 50) ** 1.6);

// the samples (-1..1) of one turn of `ms` at `rate` per second; the same seed gives the same sound
export function paperTurn(rate, seed = 1, ms = 820) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const land = (ms / 1000) * (0.84 + rnd() * 0.06), len = land + 0.17, n = Math.round(rate * len), out = new Float32Array(n);
  let lo = 0, hi = 0, low = 0, crack = 0, crackA = 0, wob = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, x = rnd() * 2 - 1, q = Math.min(1, t / land);
    // paper brushing: noise between about 1 and 3-7 kHz, brighter in the middle of the turn
    const cut = 2600 + 4600 * Math.sin(Math.PI * q) ** 2, k = 1 - Math.exp((-2 * Math.PI * cut) / rate); lo += (x - lo) * k; hi += (lo - hi) * (1 - Math.exp((-2 * Math.PI * 1000) / rate));
    wob += (rnd() * 2 - 1 - wob) * 0.004; const env = t < land ? Math.sin(Math.PI * q ** 0.8) ** 1.5 * (0.75 + 6 * Math.abs(wob)) : 0;
    let v = (lo - hi) * env * 0.8;
    // crackles: very short bursts while the leaf bends
    if (t < land && rnd() < (95 / rate) * Math.sin(Math.PI * q)) { crack = 1; crackA = 0.25 + 0.75 * rnd() ** 3; } if (crack > 0.01) { v += (x - lo) * crack * crackA * 0.42; crack *= Math.exp(-1 / (rate * 0.0016)); }
    // the leaf lies down: a soft, dull slap
    if (t >= land) { const u = t - land; low += (x - low) * (1 - Math.exp((-2 * Math.PI * 420) / rate)); v += low * 2.6 * Math.exp(-u / 0.032) * Math.min(1, u / 0.004) + (lo - hi) * 0.34 * Math.exp(-u / 0.022); }
    out[i] = v;
  }
  let top = 0; for (const v of out) top = Math.max(top, Math.abs(v)); const fade = rate * 0.01;
  for (let i = 0; i < n; i++) out[i] *= (0.9 / top) * Math.min(1, (n - 1 - i) / fade);
  return out;
}

let ac = null, last = -1;
const bufs = {};
export function pageSound(force = 1, ms = 820) {
  if (!soundOn() || document.hidden) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume().catch(() => {});
    const time = ms > 600 ? 820 : 420, set = bufs[time] ||= [1, 2, 3].map(x => { const d = paperTurn(ac.sampleRate, x, time), b = ac.createBuffer(1, d.length, ac.sampleRate); b.copyToChannel(d, 0); return b; });
    let i = Math.floor(Math.random() * 3); if (i === last) i = (i + 1) % 3; last = i;
    const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = set[i]; src.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = loudness(volume(), force);
    src.connect(g).connect(ac.destination); src.start();
  } catch { /* no sound on this device */ }
}
