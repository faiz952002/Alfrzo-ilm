// Microphone / speaker choices from the call test screen (/call-test), kept on this device only.
// Nothing saved = the browser defaults, exactly as before this screen existed.
const K = { mic: 'askdeen.call.mic', spk: 'askdeen.call.speaker', raw: 'askdeen.call.raw', cam: 'askdeen.call.cam' };
const get = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const set = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* storage blocked */ } };

export const prefs = {
  get mic() { return get(K.mic); }, set mic(v) { set(K.mic, v); },
  get speaker() { return get(K.spk); }, set speaker(v) { set(K.spk, v); },
  // the camera chosen with "Switch camera" on a computer (phones use front / back instead)
  get cam() { return get(K.cam); }, set cam(v) { set(K.cam, v); },
  // "phone audio fix": the phone's own noise suppression / voice processing switched off. Some Android phones
  // (reported on Vivo with Chrome) send near-silence while both sides speak; echo cancellation stays on.
  get raw() { return get(K.raw) === '1'; }, set raw(v) { set(K.raw, v ? '1' : ''); },
};

// getUserMedia / LiveKit capture options; undefined when nothing was chosen (library defaults)
export function captureOptions() {
  const o = {};
  if (prefs.mic) o.deviceId = prefs.mic;
  if (prefs.raw) { o.echoCancellation = true; o.noiseSuppression = false; o.autoGainControl = false; o.voiceIsolation = false; }
  return Object.keys(o).length ? o : undefined;
}
export const constraints = () => {
  const o = captureOptions() || {};
  const a = {};
  if (o.deviceId) a.deviceId = { exact: o.deviceId };
  for (const k of ['echoCancellation', 'noiseSuppression', 'autoGainControl', 'voiceIsolation']) if (k in o) a[k] = o[k];
  return { audio: Object.keys(a).length ? a : true };
};

export const canPickSpeaker = () => typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;
// sends an <audio>/<video> element to the chosen speaker; silently keeps the default when that is not possible
export async function routeToSpeaker(el) {
  if (!prefs.speaker || !canPickSpeaker() || !el) return;
  try { await el.setSinkId(prefs.speaker); } catch { /* device gone or not allowed: default output */ }
}
