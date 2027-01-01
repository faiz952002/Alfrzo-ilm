// The Quran recitation player: verse by verse, with a small bar that stays on the screen while the reader moves around
// the app. The recordings are streamed from the open audio CDN of Al Quran Cloud (cdn.islamic.network), unchanged. Its
// terms (https://alquran.cloud/terms-and-conditions) allow streaming them "for personal and educational use"; the
// recordings stay the reciters' own, so the reciter and the source are always shown, the recitation is free for
// everyone and must never become part of the paid plan. Nothing is copied to our server.
import { t, getLang } from './i18n.js';
import { langChip } from './langsheet.js';
import './i18n.quran.js';
import './i18n.mushaf.js';
import { surahName } from './surahnames.js';
import { h, icon, toast, modal } from './ui.js';

export const AUDIO = { name: 'Al Quran Cloud', url: 'https://alquran.cloud/cdn', host: 'https://cdn.islamic.network' };
// lo / hi: the sizes (kbit/s) the CDN has for this reciter (looked up on 2026-12-23 and 2026-12-26: ten verses of each)
export const RECITERS = [
  { id: 'ar.alafasy', lo: 64, hi: 128, en: 'Mishary Rashid Alafasy', hi_: 'मिशारी राशिद अल-अफ़ासी', ar: 'مشاري راشد العفاسي' },
  { id: 'ar.abdurrahmaansudais', lo: 64, hi: 192, en: 'Abdul Rahman Al-Sudais', hi_: 'अब्दुर्रहमान अस-सुदैस', ar: 'عبد الرحمن السديس' },
  { id: 'ar.husary', lo: 64, hi: 128, en: 'Mahmoud Khalil Al-Husary', hi_: 'महमूद ख़लील अल-हुसरी', ar: 'محمود خليل الحصري' },
  { id: 'ar.minshawi', lo: 128, hi: 128, en: 'Mohamed Siddiq Al-Minshawi', hi_: 'मुहम्मद सिद्दीक़ अल-मिनशावी', ar: 'محمد صديق المنشاوي' },
  { id: 'ar.abdulbasitmurattal', lo: 64, hi: 192, en: 'Abdul Basit Abdul Samad', hi_: 'अब्दुल बासित अब्दुस्समद', ar: 'عبد الباسط عبد الصمد' },
  { id: 'ar.hudhaify', lo: 64, hi: 128, en: 'Ali Al-Hudhaify', hi_: 'अली अल-हुज़ैफ़ी', ar: 'علي الحذيفي' },
  { id: 'ar.mahermuaiqly', lo: 64, hi: 128, en: 'Maher Al-Muaiqly', hi_: 'माहिर अल-मुऐक़ली', ar: 'ماهر المعيقلي' },
  { id: 'ar.saoodshuraym', lo: 64, hi: 64, en: 'Saud Al-Shuraim', hi_: 'सऊद अश-शुरैम', ar: 'سعود الشريم' },
  { id: 'ar.ahmedajamy', lo: 64, hi: 128, en: 'Ahmed Al-Ajmi', hi_: 'अहमद अल-अजमी', ar: 'أحمد العجمي' },
  { id: 'ar.shaatree', lo: 64, hi: 128, en: 'Abu Bakr Al-Shatri', hi_: 'अबू बक्र अश-शातरी', ar: 'أبو بكر الشاطري' },
  { id: 'ar.hanirifai', lo: 64, hi: 192, en: 'Hani Ar-Rifai', hi_: 'हानी अर-रिफ़ाई', ar: 'هاني الرفاعي' },
  { id: 'ar.abdullahbasfar', lo: 64, hi: 192, en: 'Abdullah Basfar', hi_: 'अब्दुल्लाह बसफ़र', ar: 'عبد الله بصفر' },
  { id: 'ar.muhammadayyoub', lo: 128, hi: 128, en: 'Muhammad Ayyub', hi_: 'मुहम्मद अय्यूब', ar: 'محمد أيوب' },
  { id: 'ar.muhammadjibreel', lo: 128, hi: 128, en: 'Muhammad Jibreel', hi_: 'मुहम्मद जिब्रील', ar: 'محمد جبريل' },
  { id: 'ar.aymanswoaid', lo: 64, hi: 64, en: 'Ayman Suwaid', hi_: 'ऐमन सुवैद', ar: 'أيمن سويد' },
  { id: 'ar.husarymujawwad', lo: 64, hi: 128, en: 'Al-Husary (Mujawwad)', hi_: 'अल-हुसरी (मुजव्वद)', ar: 'الحصري (مجوّد)' },
  { id: 'ar.minshawimujawwad', lo: 64, hi: 64, en: 'Al-Minshawi (Mujawwad)', hi_: 'अल-मिनशावी (मुजव्वद)', ar: 'المنشاوي (مجوّد)' },
];
// The translation read aloud, ayah by ayah. English and Urdu are recordings of the same CDN; their wording is not the
// translation shown on the page, so the reader is told (mq.voiceNote). No Hindi recording is known: there the phone's own
// voice reads the Hindi translation on the page (QuranEnc.com), and only if the phone has a Hindi voice. The Quran itself
// is always the recitation of a reciter, never a phone's voice.
export const VOICES = [
  { lang: 'hi', device: 'hindi_omari' },
  { lang: 'ur', id: 'ur.khan', lo: 64, hi: 64, en: 'Shamshad Ali Khan', hi_: 'शमशाद अली ख़ान', ar: 'شمشاد علی خان' },
  { lang: 'en', id: 'en.walk', lo: 192, hi: 192, en: 'Ibrahim Walk (Saheeh International)', hi_: 'इब्राहीम वॉक (Saheeh International)', ar: 'ابراہیم واک (Saheeh International)' },
];
export const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const OPT = 'alfrzo.quran.audio', HEARD = 'alfrzo.quran.heard';
const pickOf = (x, list, d) => (list.includes(x) ? x : d);
// { what: 'ar' | 'both' | 'tr', voice: 'hi' | 'ur' | 'en', speed, repeat: 'off' | 'aya' | 'surah', range: 'surah' | 'quran' }
export function audioOpts() {
  let x = null; try { x = JSON.parse(localStorage.getItem(OPT)); } catch { /* private mode */ }
  const l = getLang() === 'ar' ? 'ur' : getLang();
  return { what: pickOf(x?.what, ['ar', 'both', 'tr'], 'ar'), voice: pickOf(x?.voice, ['hi', 'ur', 'en'], pickOf(l, ['hi', 'ur', 'en'], 'en')), speed: pickOf(x?.speed, SPEEDS, 1), repeat: pickOf(x?.repeat, ['off', 'aya', 'surah'], 'off'), range: pickOf(x?.range, ['surah', 'quran'], 'surah') };
}
export function setAudioOpts(x) {
  const all = { ...audioOpts(), ...x }; try { localStorage.setItem(OPT, JSON.stringify(all)); } catch { /* private mode */ }
  if (audio) { audio.defaultPlaybackRate = all.speed; audio.playbackRate = all.speed; }
}
// the last ayah heard on this device: "continue listening"
export const heard = () => { try { const x = JSON.parse(localStorage.getItem(HEARD)); return Number.isInteger(x?.s) && x.s >= 1 && x.s <= 114 && Number.isInteger(x?.v) && x.v >= 1 ? { s: x.s, v: x.v } : null; } catch { return null; } };
// has this phone or computer a Hindi voice? (its list may come a moment after the page)
export function deviceVoice() {
  const sp = window.speechSynthesis; if (!sp || !window.SpeechSynthesisUtterance) return Promise.resolve(null);
  const find = () => sp.getVoices().find(v => /^hi([-_]|$)/i.test(v.lang)) || null;
  return new Promise(res => { if (sp.getVoices().length) return res(find()); const end = () => { clearTimeout(tm); res(find()); }, tm = setTimeout(end, 1500); sp.addEventListener?.('voiceschanged', end, { once: true }); });
}
const nameOf = r => (getLang() === 'hi' ? r.hi_ : /^(ur|ar)$/.test(getLang()) ? r.ar : r.en);
const KEY = 'alfrzo.quran.reciter';
export const reciter = () => { let id = null; try { id = localStorage.getItem(KEY); } catch { /* private mode */ } return RECITERS.find(r => r.id === id) || RECITERS[0]; };
const setReciter = id => { try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };

// the CDN numbers the verses 1..6236 through the whole Quran
export function verseNo(surahs, s, v) { let n = v; for (let i = 0; i < s - 1; i++) n += surahs[i].ayas; return n; }
export const audioUrl = (r, n, kbps) => `${AUDIO.host}/quran/audio/${kbps}/${r.id}/${n}.mp3`;
// the smaller files on a slow connection or with the browser's data saver on
const kbps = r => { const c = navigator.connection; return c && (c.saveData || /2g|3g/.test(c.effectiveType || '')) ? r.lo : r.hi; };

let audio = null, next = null, cur = null, bar = null, paintBar = () => {};   // cur: { index, s, v, bism, tried }
const listeners = new Set();
const tell = () => { paintBar(); listeners.forEach(f => f(now())); };
let speaking = 0;   // > 0 while the phone's voice reads (a new number for each ayah)
const isOn = () => speaking > 0 || (!!audio && !audio.paused && !audio.error);
const pause = () => { hush(); audio.pause(); tell(); };
function hush() { if (speaking) { speaking = 0; window.speechSynthesis?.cancel(); } }
// the phone's voice reads the translation of the ayah: sentence by sentence (some phones stop in a long text)
let spoken = 0, told = false;
async function speak() {
  const my = speaking = ++spoken, { s, v } = cur, tr = VOICES.find(x => x.device).device; audio.pause(); tell();
  let voice = null, text = '';
  try {
    const [vo, list] = await Promise.all([deviceVoice(), fetch(`/data/quran/tr/${tr}/${s}.json.gz`).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })]);
    voice = vo; text = [list[v - 1]].flat()[0].replace(/\[\d+\]/g, ' ');
  } catch { /* said below */ }
  if (speaking !== my) return;
  if (!voice || !text) {   // said once; after the Arabic the recitation goes on without it
    const both = audioOpts().what === 'both'; speaking = 0; if (!both || !told) toast(t(voice ? 'qa.error' : 'mq.noHindiVoice'), true); told = both;
    return both ? ended() : tell();
  }
  const parts = text.match(/[^।!?]+[।!?]*/g) || [text];
  parts.forEach((x, i) => {
    const u = new SpeechSynthesisUtterance(x.trim()); u.lang = 'hi-IN'; u.voice = voice; u.rate = audioOpts().speed;
    if (i === parts.length - 1) u.onend = () => { if (speaking === my) { speaking = 0; ended(); } };
    u.onerror = () => { if (speaking === my) { speaking = 0; tell(); } };
    window.speechSynthesis.speak(u);
  });
}
// what is being recited: { s, v, playing } or null (v = 0 during the Bismillah). onAudio(f) calls f at every change and
// returns "stop listening"
export const now = () => (cur ? { s: cur.s, v: cur.bism ? 0 : cur.v, playing: isOn(), part: cur.part } : null);
export function onAudio(f) { listeners.add(f); return () => listeners.delete(f); }

function load(low = false) {
  hush(); cur.stale = false;
  const o = audioOpts(), voice = cur.part === 'tr' ? VOICES.find(x => x.lang === o.voice) : null;
  if (!cur.bism) { try { localStorage.setItem(HEARD, JSON.stringify({ s: cur.s, v: cur.v })); } catch { /* private mode */ } }
  if (voice?.device) return speak();
  const r = voice || reciter(), n = cur.bism ? 1 : verseNo(cur.index.surahs, cur.s, cur.v), rate = low ? (kbps(r) === r.hi ? r.lo : r.hi) : kbps(r);
  cur.tried = low || r.lo === r.hi;
  audio.src = audioUrl(r, n, rate); audio.defaultPlaybackRate = o.speed; audio.playbackRate = o.speed;
  audio.play().then(() => {
    // the next verse is fetched while this one is heard, so there is no gap (the CDN lets the browser keep it)
    const x = cur?.index.surahs[cur.s - 1]; if (!cur || voice || o.what !== 'ar' || o.repeat === 'aya' || (!cur.bism && cur.v >= x.ayas)) return;
    next ||= new Audio(); next.preload = 'auto'; next.src = audioUrl(r, verseNo(cur.index.surahs, cur.s, cur.bism ? cur.v : cur.v + 1), rate);
  }, e => { if (e?.name === 'NotAllowedError') tell(); });
  if ('mediaSession' in navigator && 'MediaMetadata' in window) {
    const x = cur.index.surahs[cur.s - 1];
    navigator.mediaSession.metadata = new MediaMetadata({ title: `${surahName(x)} ${cur.s}:${cur.v}`, artist: nameOf(r), album: t('qr.title'), artwork: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] });
  }
  tell();
}
// the Bismillah is heard before a surah, except 1 (where it is verse 1) and 9; not before a translation alone
const start = () => { const what = audioOpts().what; cur.part = what === 'tr' ? 'tr' : 'ar'; cur.bism = what !== 'tr' && cur.v === 1 && cur.s !== 1 && cur.s !== 9; load(); };
// one sound is over: the translation after the Arabic, the same ayah again, the next one, or the next surah
function ended() {
  if (!cur) return;
  const o = audioOpts();
  if (cur.bism) { cur.bism = false; return load(); }
  if (cur.part === 'ar' && o.what === 'both') { cur.part = 'tr'; return load(); }
  cur.part = o.what === 'tr' ? 'tr' : 'ar';
  if (o.repeat === 'aya') return load();
  if (cur.v < cur.index.surahs[cur.s - 1].ayas) { cur.v++; return load(); }
  if (o.repeat === 'surah') { cur.v = 1; return start(); }
  if (o.range === 'quran' && cur.s < 114) { cur.s++; cur.v = 1; return start(); }
  toast(t(o.range === 'quran' ? 'mq.allDone' : 'qa.done')); tell();
}
function ensure() {
  if (audio) return;
  audio = new Audio(); audio.preload = 'auto';
  audio.addEventListener('ended', ended);
  audio.addEventListener('play', tell); audio.addEventListener('pause', tell);
  audio.addEventListener('error', () => { if (!cur || !audio.getAttribute('src')) return; if (!cur.tried) return load(true); toast(t('qa.error'), true); tell(); });
  // another sound of the app starts (a reel, a call): the recitation waits
  document.addEventListener('play', e => { if (e.target !== audio && !e.target.muted) pause(); }, true);
  if ('mediaSession' in navigator) {
    for (const [a, f] of [['play', () => { if (!isOn()) toggle(); }], ['pause', pause], ['previoustrack', () => step(-1)], ['nexttrack', () => step(1)], ['stop', stop]]) {
      try { navigator.mediaSession.setActionHandler(a, f); } catch { /* not known by this browser */ }
    }
  }
}
// start at a verse; the Bismillah is heard first when a surah is started from its beginning: the recordings of the
// first verses do not carry it
export function playFrom(index, s, v = 1) {
  ensure(); cur = { index, s, v, bism: false, part: 'ar', tried: false };
  showBar(); start();
}
export function toggle() { if (!cur) return; if (isOn()) pause(); else if (cur.part === 'tr' && VOICES.find(x => x.lang === audioOpts().voice).device) load(); else if (audio.ended || audio.error || cur.stale) load(); else audio.play().catch(() => load()); }
export function step(d) {
  if (!cur) return;
  let { s, v } = cur; v += d;
  if (v < 1) { if (s === 1) v = 1; else { s--; v = cur.index.surahs[s - 1].ayas; } } else if (v > cur.index.surahs[s - 1].ayas) { if (s === 114) return; s++; v = 1; }
  playFrom(cur.index, s, v);
}
export function stop() {
  if (!cur) return;
  hush(); cur = null; audio.pause(); audio.removeAttribute('src'); audio.load(); next?.removeAttribute('src');
  bar?.remove(); bar = null; document.body.classList.remove('qa-open');
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  tell();
}
const reciterPick = (onpick, cls = '') => {
  const sel = h('select.qa-rec' + cls, { 'aria-label': t('qa.reciter'), onchange: () => { setReciter(sel.value); onpick?.(); } }, ...RECITERS.map(r => h('option', { value: r.id }, nameOf(r))));
  sel.value = reciter().id; return sel;
};
function showBar() {
  bar?.remove();
  const btn = (ic, key, f, cls = '') => h('button.iconbtn.sm' + cls, { type: 'button', 'aria-label': t(key), title: t(key), onclick: f }, icon(ic));
  const play = btn('pause', 'qa.pause', toggle, '.qa-play'), where = h('a.qa-where'), fill = h('i');
  bar = h('section.qa-bar', { 'aria-label': t('qa.bar') }, h('div.qa-line', fill),
    btn('prevv', 'qa.prev', () => step(-1)), play, btn('nextv', 'qa.next', () => step(1)),
    h('div.qa-info', where, reciterPick(() => { if (!cur) return; if (isOn()) load(); else cur.stale = true; })),
    btn('settings', 'mq.audioSet', () => { const c = audioSheet(cur.index, { s: cur.s, v: cur.v }); addEventListener('popstate', () => c(), { once: true }); }, '.qa-set'),
    btn('x', 'qn.close', stop, '.qa-close'));
  paintBar = () => {
    if (!cur) return;
    const x = cur.index.surahs[cur.s - 1], on = isOn();
    where.textContent = `${surahName(x)} ${cur.s}:${cur.v}`; where.setAttribute('href', `/quran/${cur.s}#v-${cur.v}`);
    fill.style.width = `${(cur.v / x.ayas) * 100}%`;
    play.replaceChildren(icon(on ? 'pause' : 'play')); play.setAttribute('aria-label', t(on ? 'qa.pause' : 'qa.play')); play.title = t(on ? 'qa.pause' : 'qa.play');
  };
  document.body.append(bar); document.body.classList.add('qa-open');
}
// the credit shown wherever the recitation is offered
export const audioCredit = () => h('p.small.muted.qa-credit', t('qa.note'), ' ', h('a', { href: AUDIO.url, target: '_blank', rel: 'noopener' }, AUDIO.name));

// "Audio recitation": the reciter, what is heard and how, the surah and first verse; go on where one stopped
export function audioSheet(index, start) {
  let close = null;
  modal((sheet, x) => {
    close = x; sheet.classList.add('qn-sheet');
    const s = h('select', { 'aria-label': t('qn.surah') }, ...index.surahs.map(a => h('option', { value: a.n }, `${a.n}. ${surahName(a)}`)));
    const v = h('input', { type: 'number', min: 1, inputmode: 'numeric', value: String(start.v), 'aria-label': t('qa.from') });
    s.value = String(start.s); v.max = index.surahs[start.s - 1].ayas;
    s.addEventListener('change', () => { v.value = '1'; v.max = index.surahs[+s.value - 1].ayas; });
    const o = audioOpts(), last = heard();
    const opt = (key, label, opts) => { const e = h('select', { 'data-o': key, 'aria-label': label, onchange: () => { setAudioOpts({ [key]: key === 'speed' ? +e.value : e.value }); paint(); } }, ...opts.map(([val, text]) => h('option', { value: val }, text))); e.value = String(o[key]); return h('label', label, e); };
    const LANG = { hi: 'हिन्दी', ur: 'اردو', en: 'English' }, note = h('p.small.muted.mq-voice'), voice = opt('voice', t('mq.voice'), VOICES.map(a => [a.lang, LANG[a.lang]]));
    const paint = () => {
      const c = audioOpts(), a = VOICES.find(y => y.lang === c.voice); voice.hidden = note.hidden = c.what === 'ar'; if (c.what === 'ar') return;
      note.textContent = a.device ? t('mq.voiceHi') : t('mq.voiceNote', { n: nameOf(a) });
      if (a.device) deviceVoice().then(d => { if (!d && audioOpts().voice === a.lang) note.textContent = t('mq.noHindiVoice'); });
    };
    sheet.append(h('div.qn-shead', h('h2', icon('headphones'), t('qa.title')), h('div.qn-sbtns', langChip(x, 'reciter'), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: x }, icon('x')))),
      h('form.qn-form', { onsubmit: e => {
        e.preventDefault(); const n = +s.value, a = index.surahs[n - 1].ayas;
        x(); playFrom(index, n, Math.min(a, Math.max(1, Math.floor(+v.value) || 1)));
      } },
      h('label', t('qa.reciter'), reciterPick(() => { if (cur) { if (isOn()) load(); else cur.stale = true; } }, '.big')),
      h('div.qn-two.even', opt('what', t('mq.what'), [['ar', t('mq.whatAr')], ['both', t('mq.whatBoth')], ['tr', t('mq.whatTr')]]), voice), note,
      h('div.qn-two.even', opt('speed', t('mq.speed'), SPEEDS.map(a => [a, a + '×'])), opt('repeat', t('mq.repeat'), [['off', t('mq.repOff')], ['aya', t('mq.repAya')], ['surah', t('mq.repSurah')]])),
      opt('range', t('mq.range'), [['surah', t('mq.rangeSurah')], ['quran', t('mq.rangeQuran')]]),
      h('div.qn-two', h('label', t('qn.surah'), s), h('label', t('qa.from'), v)),
      h('button.btn.gold', { type: 'submit' }, icon('play'), t('qa.start'))),
      ...(last ? [h('button.btn.ghost.qa-cont', { type: 'button', onclick: () => { x(); playFrom(index, last.s, Math.min(last.v, index.surahs[last.s - 1].ayas)); } }, icon('headphones'), t('mq.contListen', { s: surahName(index.surahs[last.s - 1]), v: `${last.s}:${last.v}` }))] : []), audioCredit());
    paint();
  });
  return close;
}
