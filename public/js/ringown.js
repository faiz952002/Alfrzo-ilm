// Own ringtones: a piece (30 s at most) of a sound file or video of this phone, chosen in Settings -> Ringtone.
// The file is never sent anywhere: the piece is cut out here and kept in this browser (IndexedDB), like the other
// settings of the ring. Only the piece is kept, not the file.
export const OWN_RATE = 32000;
export const CLIP = 30;            // seconds
export const MAX_OWN = 10;
const MAX_MB = 60, MAX_MIN = 12;   // an MP3 may be longer than that: only the piece is decoded
export const isOwn = id => /^own-[a-z0-9]{4,24}$/.test(id || '');
const fail = code => Object.assign(new Error('ringtone: ' + code), { code });

// ---- the piece ----
const KBPS1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], KBPS2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], HZ = [44100, 48000, 32000];
// the MP3 frame that begins at i: { size (bytes), dur (seconds) }, or null
function frame(u, i) {
  if (i + 4 > u.length || u[i] !== 0xff || (u[i + 1] & 0xe6) !== 0xe2) return null;   // sync, layer III
  const v = (u[i + 1] >> 3) & 3, k = u[i + 2] >> 4, r = (u[i + 2] >> 2) & 3; if (v === 1 || k === 0 || k === 15 || r === 3) return null;
  const one = v === 3, hz = HZ[r] / (one ? 1 : v === 2 ? 2 : 4);
  return { size: Math.floor(((one ? 144000 : 72000) * (one ? KBPS1 : KBPS2)[k]) / hz) + ((u[i + 2] >> 1) & 1), dur: (one ? 1152 : 576) / hz };
}
// the frames of an MP3 file for `len` seconds from `start`, with a little before them (the first ones of a cut are not
// clean): { part, skip } - skip = seconds of `part` before `start`; null when this is not an MP3
export function mp3Part(u, start, len) {
  let i = 0, t = 0, from = -1, at = 0, n = 0;
  if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) i = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127)) + (u[5] & 16 ? 10 : 0);
  for (const end = Math.min(u.length, i + 8192); i < end; i++) { const f = frame(u, i); if (f && frame(u, i + f.size)) break; }
  if (!frame(u, i)) return null;
  while (i < u.length && t < start + len + 0.3) {
    const f = frame(u, i); if (!f) { i++; continue; }
    if (from < 0 && t + f.dur > start - 0.4) { from = i; at = t; }
    i += f.size; t += f.dur; n++;
  }
  return n > 8 && from >= 0 ? { part: u.slice(from, Math.min(i, u.length)), skip: Math.max(0, start - at) } : null;
}
// one channel, loud enough, soft at both ends -> Int16Array; null when nothing is heard in it
export function shape(channels, rate, from, len) {
  const i0 = Math.min(channels[0].length, Math.round(from * rate)), n = Math.min(channels[0].length - i0, Math.round(len * rate)); if (n < rate / 2) return null;
  const x = new Float32Array(n); for (const c of channels) for (let i = 0; i < n; i++) x[i] += c[i0 + i] / channels.length;
  const some = []; for (let i = 0; i < n; i += 7) some.push(Math.abs(x[i])); some.sort((a, b) => a - b);
  const loud = some[Math.floor(some.length * 0.995)]; if (loud < 0.002) return null;
  const g = Math.min(20, 0.8 / loud), a = Math.round(rate * 0.02), z = Math.round(rate * 0.25), out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let v = Math.abs(x[i] * g); if (v > 0.8) v = 0.8 + 0.18 * Math.tanh((v - 0.8) / 0.18);
    out[i] = Math.round(Math.sign(x[i]) * v * Math.min(1, i / a, (n - 1 - i) / z) * 32767);
  }
  return out;
}
const decode = buf => new OfflineAudioContext(1, 1, OWN_RATE).decodeAudioData(buf);
// file, start (s), length of the whole sound (s, if known) -> Int16Array
export async function cut(file, start, whole) {
  if (file.size > MAX_MB * 1048576) throw fail('big');
  const u = new Uint8Array(await file.arrayBuffer().catch(() => { throw fail('bad'); })), p = mp3Part(u, start, CLIP); let b = null, skip = start;
  if (p) try { b = await decode(p.part.buffer); skip = p.skip; } catch { b = null; }
  if (!b) {
    if (whole > MAX_MIN * 60 || (!whole && u.length > 12 * 1048576)) throw fail('long');
    b = await decode(u.buffer).catch(() => { throw fail('bad'); });
  }
  const d = shape(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate, skip, CLIP);
  if (!d) throw fail('silent');
  return d;
}

// ---- kept on this device: 'list' has the names, 'data' the sounds ----
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('alfrzo-ring', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('list', { keyPath: 'id' }); r.result.createObjectStore('data'); };
  r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => rej(r.error || new Error('blocked'));
});
async function run(stores, mode, f) {
  const d = await open();
  try { return await new Promise((res, rej) => { const x = d.transaction(stores, mode), q = f(...stores.map(s => x.objectStore(s))); x.oncomplete = () => res(q?.result); x.onerror = x.onabort = () => rej(x.error || new Error('not kept')); }); } finally { d.close(); }
}
export const listOwn = async () => { try { return (await run(['list'], 'readonly', l => l.getAll())).sort((a, b) => a.at - b.at); } catch { return []; } };
export async function addOwn(name, data) {
  if ((await listOwn()).length >= MAX_OWN) throw fail('full');
  const id = 'own-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), row = { id, name: String(name).trim().slice(0, 40), seconds: data.length / OWN_RATE, at: Date.now() };
  await run(['list', 'data'], 'readwrite', (l, d) => { l.put(row); d.put(data, id); }).catch(() => { throw fail('nosave'); });
  return row;
}
export const dropOwn = id => run(['list', 'data'], 'readwrite', (l, d) => { l.delete(id); d.delete(id); });
// the sound, ready to be played; null when it is no longer there. A call must ring: it does not wait longer than 1.5 s
export async function ownBuffer(id) {
  const d = await Promise.race([run(['data'], 'readonly', s => s.get(id)), new Promise(r => { setTimeout(r, 1500); })]).catch(() => null); if (!d?.length) return null;
  const b = new AudioBuffer({ length: d.length, numberOfChannels: 1, sampleRate: OWN_RATE }), x = b.getChannelData(0); for (let i = 0; i < d.length; i++) x[i] = d[i] / 32768;
  return b;
}
