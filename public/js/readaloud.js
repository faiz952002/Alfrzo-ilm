// "Listen" for an article: the voice of the phone or computer (Web Speech) reads its parts one after the other, sentence by
// sentence (some phones stop in a long text). Nothing is sent anywhere by this app and no audio is stored.
// makeReader(source, changed, noVoice): source() gives { lang: 'hi' | 'en', parts: [[number, text]] }.
const RATES = [1, 1.25, 1.5, 0.8];
const RATE = 'alfrzo.read.rate';

// a voice for the language; the list of voices may come a moment after the page
export function voiceFor(lang) {
  const sp = window.speechSynthesis; if (!sp || !window.SpeechSynthesisUtterance) return Promise.resolve(null);
  const find = () => { const v = sp.getVoices().filter(x => new RegExp(`^${lang}([-_]|$)`, 'i').test(x.lang)); return v.find(x => /[-_]IN$/i.test(x.lang)) || v[0] || null; };
  return new Promise(res => { if (sp.getVoices().length) return res(find()); const end = () => { clearTimeout(tm); res(find()); }, tm = setTimeout(end, 1500); sp.addEventListener?.('voiceschanged', end, { once: true }); });
}
// sentences of at most about 200 letters
export function sentences(text) {
  const out = [];
  for (const s of text.replace(/\[\d+\]/g, ' ').replace(/\s+/g, ' ').match(/[^।.!?؟]+[।.!?؟]*/g) || []) {
    let x = s.trim();
    while (x.length > 200) { let i = x.lastIndexOf(',', 200); if (i < 60) i = x.lastIndexOf(' ', 200); if (i < 60) i = 200; out.push(x.slice(0, i + 1).trim()); x = x.slice(i + 1).trim(); }
    if (/[\p{L}\p{N}]/u.test(x)) out.push(x);
  }
  return out;
}
export function makeReader(source, changed, noVoice) {
  const saved = () => { try { const n = Number(localStorage.getItem(RATE)); return RATES.includes(n) ? n : 1; } catch { return 1; } };
  const r = { state: 'off', at: null, rate: saved(), toggle, stop, faster };
  let run = 0, queue = [], i = 0, voice = null, lang = 'en';
  const sp = () => window.speechSynthesis;
  const say = my => {
    if (my !== run) return;
    if (i >= queue.length) return stop();
    if (r.at !== queue[i][0]) { r.at = queue[i][0]; changed(); }
    const u = new SpeechSynthesisUtterance(queue[i][1]); u.voice = voice; u.lang = voice.lang || lang; u.rate = r.rate;
    u.onend = () => { if (my === run) { i++; say(my); } };
    u.onerror = () => { if (my === run) stop(); };
    sp().speak(u);
  };
  const go = () => { sp().cancel(); r.state = 'on'; changed(); say(++run); };
  async function toggle() {
    if (r.state === 'on') { run++; sp().cancel(); r.state = 'paused'; return changed(); }   // starts again at the same sentence
    if (r.state === 'paused') return go();
    const src = source(), my = ++run; voice = await voiceFor(src.lang); if (my !== run) return;
    if (!voice) return noVoice();
    lang = src.lang; queue = src.parts.flatMap(([n, x]) => sentences(x).map(s => [n, s])); i = 0; if (queue.length) go();
  }
  function stop() { run++; if (r.state !== 'off') sp()?.cancel(); r.state = 'off'; r.at = null; i = 0; changed(); }
  function faster() { r.rate = RATES[(RATES.indexOf(r.rate) + 1) % RATES.length]; try { localStorage.setItem(RATE, String(r.rate)); } catch { /* private mode */ } if (r.state === 'on') go(); else changed(); }
  return r;
}
