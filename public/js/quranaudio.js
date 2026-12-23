// The Quran recitation player: verse by verse, with a small bar that stays on the screen while the reader moves around
// the app. The recordings are streamed from the open audio CDN of Al Quran Cloud (cdn.islamic.network), unchanged. Its
// terms (https://alquran.cloud/terms-and-conditions) allow streaming them "for personal and educational use"; the
// recordings stay the reciters' own, so the reciter and the source are always shown, the recitation is free for
// everyone and must never become part of the paid plan. Nothing is copied to our server.
import { t, getLang } from './i18n.js';
import './i18n.quran.js';
import { h, icon, toast, modal } from './ui.js';

export const AUDIO = { name: 'Al Quran Cloud', url: 'https://alquran.cloud/cdn', host: 'https://cdn.islamic.network' };
// lo / hi: the sizes (kbit/s) the CDN has for this reciter (looked up on 2026-12-23)
export const RECITERS = [
  { id: 'ar.alafasy', lo: 64, hi: 128, en: 'Mishary Rashid Alafasy', hi_: 'मिशारी राशिद अल-अफ़ासी', ar: 'مشاري راشد العفاسي' },
  { id: 'ar.abdurrahmaansudais', lo: 64, hi: 192, en: 'Abdul Rahman Al-Sudais', hi_: 'अब्दुर्रहमान अस-सुदैस', ar: 'عبد الرحمن السديس' },
  { id: 'ar.husary', lo: 64, hi: 128, en: 'Mahmoud Khalil Al-Husary', hi_: 'महमूद ख़लील अल-हुसरी', ar: 'محمود خليل الحصري' },
  { id: 'ar.minshawi', lo: 128, hi: 128, en: 'Mohamed Siddiq Al-Minshawi', hi_: 'मुहम्मद सिद्दीक़ अल-मिनशावी', ar: 'محمد صديق المنشاوي' },
  { id: 'ar.abdulbasitmurattal', lo: 64, hi: 192, en: 'Abdul Basit Abdul Samad', hi_: 'अब्दुल बासित अब्दुस्समद', ar: 'عبد الباسط عبد الصمد' },
  { id: 'ar.hudhaify', lo: 64, hi: 128, en: 'Ali Al-Hudhaify', hi_: 'अली अल-हुज़ैफ़ी', ar: 'علي الحذيفي' },
];
const nameOf = r => (getLang() === 'hi' ? r.hi_ : getLang() === 'en' ? r.en : r.ar);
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
const isOn = () => !!audio && !audio.paused && !audio.error;
// what is being recited: { s, v, playing } or null (v = 0 during the Bismillah). onAudio(f) calls f at every change and
// returns "stop listening"
export const now = () => (cur ? { s: cur.s, v: cur.bism ? 0 : cur.v, playing: isOn() } : null);
export function onAudio(f) { listeners.add(f); return () => listeners.delete(f); }

function load(low = false) {
  const r = reciter(), n = cur.bism ? 1 : verseNo(cur.index.surahs, cur.s, cur.v), rate = low ? (kbps(r) === r.hi ? r.lo : r.hi) : kbps(r);
  cur.tried = low || r.lo === r.hi; cur.stale = false;
  audio.src = audioUrl(r, n, rate);
  audio.play().then(() => {
    // the next verse is fetched while this one is heard, so there is no gap (the CDN lets the browser keep it)
    const x = cur?.index.surahs[cur.s - 1]; if (!cur || (!cur.bism && cur.v >= x.ayas)) return;
    next ||= new Audio(); next.preload = 'auto'; next.src = audioUrl(r, verseNo(cur.index.surahs, cur.s, cur.bism ? cur.v : cur.v + 1), rate);
  }, e => { if (e?.name === 'NotAllowedError') tell(); });
  if ('mediaSession' in navigator && 'MediaMetadata' in window) {
    const x = cur.index.surahs[cur.s - 1];
    navigator.mediaSession.metadata = new MediaMetadata({ title: `${x.name} ${cur.s}:${cur.v}`, artist: nameOf(r), album: t('qr.title'), artwork: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }] });
  }
  tell();
}
function ensure() {
  if (audio) return;
  audio = new Audio(); audio.preload = 'auto';
  audio.addEventListener('ended', () => {
    if (!cur) return;
    if (cur.bism) { cur.bism = false; return load(); }
    if (cur.v < cur.index.surahs[cur.s - 1].ayas) { cur.v++; return load(); }
    toast(t('qa.done')); tell();
  });
  audio.addEventListener('play', tell); audio.addEventListener('pause', tell);
  audio.addEventListener('error', () => { if (!cur || !audio.getAttribute('src')) return; if (!cur.tried) return load(true); toast(t('qa.error'), true); tell(); });
  // another sound of the app starts (a reel, a call): the recitation waits
  document.addEventListener('play', e => { if (e.target !== audio && !e.target.muted) audio.pause(); }, true);
  if ('mediaSession' in navigator) {
    for (const [a, f] of [['play', () => { if (!isOn()) toggle(); }], ['pause', () => audio.pause()], ['previoustrack', () => step(-1)], ['nexttrack', () => step(1)], ['stop', stop]]) {
      try { navigator.mediaSession.setActionHandler(a, f); } catch { /* not known by this browser */ }
    }
  }
}
// start at a verse; the Bismillah is heard first when a surah is started from its beginning (not in 1, where it is
// verse 1, and not in 9, which has none): the recordings of the first verses do not carry it
export function playFrom(index, s, v = 1) {
  ensure(); cur = { index, s, v, bism: v === 1 && s !== 1 && s !== 9, tried: false };
  showBar(); load();
}
export function toggle() { if (!cur) return; if (isOn()) audio.pause(); else if (audio.ended || audio.error || cur.stale) load(); else audio.play().catch(() => load()); }
export function step(d) {
  if (!cur) return;
  let { s, v } = cur; v += d;
  if (v < 1) { if (s === 1) v = 1; else { s--; v = cur.index.surahs[s - 1].ayas; } } else if (v > cur.index.surahs[s - 1].ayas) { if (s === 114) return; s++; v = 1; }
  playFrom(cur.index, s, v);
}
export function stop() {
  if (!cur) return;
  cur = null; audio.pause(); audio.removeAttribute('src'); audio.load(); next?.removeAttribute('src');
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
    btn('x', 'qn.close', stop, '.qa-close'));
  paintBar = () => {
    if (!cur) return;
    const x = cur.index.surahs[cur.s - 1], on = isOn();
    where.textContent = `${x.name} ${cur.s}:${cur.v}`; where.setAttribute('href', `/quran/${cur.s}#v-${cur.v}`);
    fill.style.width = `${(cur.v / x.ayas) * 100}%`;
    play.replaceChildren(icon(on ? 'pause' : 'play')); play.setAttribute('aria-label', t(on ? 'qa.pause' : 'qa.play')); play.title = t(on ? 'qa.pause' : 'qa.play');
  };
  document.body.append(bar); document.body.classList.add('qa-open');
}
// the credit shown wherever the recitation is offered
export const audioCredit = () => h('p.small.muted.qa-credit', t('qa.note'), ' ', h('a', { href: AUDIO.url, target: '_blank', rel: 'noopener' }, AUDIO.name));

// "Audio recitation" on /quran: choose reciter, surah and first verse, then listen
export function audioSheet(index, start) {
  let close = null;
  modal((sheet, x) => {
    close = x; sheet.classList.add('qn-sheet');
    const s = h('select', { 'aria-label': t('qn.surah') }, ...index.surahs.map(a => h('option', { value: a.n }, `${a.n}. ${a.name}`)));
    const v = h('input', { type: 'number', min: 1, inputmode: 'numeric', value: String(start.v), 'aria-label': t('qa.from') });
    s.value = String(start.s); v.max = index.surahs[start.s - 1].ayas;
    s.addEventListener('change', () => { v.value = '1'; v.max = index.surahs[+s.value - 1].ayas; });
    sheet.append(h('div.qn-shead', h('h2', icon('headphones'), t('qa.title')), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: x }, icon('x'))),
      h('form.qn-form', { onsubmit: e => {
        e.preventDefault(); const n = +s.value, a = index.surahs[n - 1].ayas;
        x(); playFrom(index, n, Math.min(a, Math.max(1, Math.floor(+v.value) || 1)));
      } },
      h('label', t('qa.reciter'), reciterPick(null, '.big')), h('div.qn-two', h('label', t('qn.surah'), s), h('label', t('qa.from'), v)),
      h('button.btn.gold', { type: 'submit' }, icon('play'), t('qa.start'))), audioCredit());
  });
  return close;
}
