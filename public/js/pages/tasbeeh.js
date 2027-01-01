// /tasbeeh: a digital tasbeeh (counter for dhikr). Counts are kept on this device (js/dailydata.js), per day and phrase,
// and for signed-in members also with their account (js/tasbeehsync.js, migration 025).
// Four looks count the same counts: the digital counter (js/tbdevice.js), a string of beads in a garden or before a mosque
// (js/tbbeads.js) and beads that are moved along a cord (js/tbstring.js), where one can also be taken back. In the last
// three the settings, the numbers, the words and the last days open in small windows.
import { t } from '../i18n.js';
import '../i18n.daily.js';
import { h, icon, modal, toast } from '../ui.js';
import { pageTitle } from '../components.js';
import { tasbeeh, saveTasbeeh, today, dayKey, dayTotal, streak, fmtDate } from '../dailydata.js';
import { S } from '../store.js';
import { syncTasbeeh, syncSoon, syncPending, syncAvailable } from '../tasbeehsync.js';
import { SKINS, deviceSvg, showNumber, setSkin, swatchSvg, tick } from '../tbdevice.js';
import { BEADS, SCENES, beadImg, beadSound, beadStage, tbIcon } from '../tbbeads.js';
import { STRING_BEADS, stringImg, stringStage } from '../tbstring.js';
import { langChip, takeReopen } from '../langsheet.js';

// The common words of remembrance (Arabic with full vowel marks). Meanings: i18n.daily.js.
export const PHRASES = [
  ['subhan', 'سُبْحَانَ ٱللَّٰهِ'], ['hamd', 'ٱلْحَمْدُ لِلَّٰهِ'], ['akbar', 'ٱللَّٰهُ أَكْبَرُ'],
  ['tahlil', 'لَا إِلَٰهَ إِلَّا ٱللَّٰهُ'], ['istighfar', 'أَسْتَغْفِرُ ٱللَّٰهَ'], ['salawat', 'ٱللَّٰهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ'],
];
const TARGETS = [33, 99, 100, 0]; // 0 = no limit
let flushOn = false; // leaving the app sends counts still waiting (set up once)

export default async function tasbeehPage(view, ctx) {
  ctx.setTitle(t('tb.title'), t('dy.intro'));
  const s = tasbeeh();
  if (!PHRASES.some(([k]) => k === s.phrase)) s.phrase = 'subhan';
  const key = () => dayKey(today());
  const looks = ['digital', ...SCENES, 'string'], look = looks.includes(localStorage.getItem('az.tb.look')) ? localStorage.getItem('az.tb.look') : 'digital', beads = look !== 'digital', cord = look === 'string';
  const setLook = k => { if (k === look) return; localStorage.setItem('az.tb.look', k); view.replaceChildren(); tasbeehPage(view, ctx); };
  const lookBtns = (first = null) => h('div.tb-looks', { role: 'group', 'aria-label': t('tb.look') }, ...looks.map(k => {
    const b = h('button.tb-look', { type: 'button', 'data-look': k, 'aria-pressed': String(k === look), onclick: () => { first?.(); setLook(k); } }, k === 'digital' ? h('i') : h('i', h('img', { src: k === 'string' ? stringImg('wood') : `/img/tasbeeh/${k}-t.webp`, alt: '', width: 112, height: 112, decoding: 'async' })), h('span', t('tb.look.' + k)));
    if (k === 'digital') b.firstChild.innerHTML = swatchSvg(localStorage.getItem('az.tb.skin') || 'rose'); return b;
  }));

  const arabic = h('p.tb-ar', { lang: 'ar', dir: 'rtl' }), name = h('b.tb-name'), mean = h('small.muted');
  // the device: an SVG counter with the real buttons laid over its drawn buttons
  const num = h('span.tb-num.sr-only', { 'aria-live': 'polite' }), of = h('small.tb-of');
  const dev = h('div.tbd-wrap'); dev.innerHTML = deviceSvg();
  const svg = dev.firstElementChild;
  const btn = h('button.tb-btn', { type: 'button', 'aria-label': t('tb.tap') });
  const lcdBtn = h('button.tb-reset', { type: 'button', 'aria-label': t('tb.reset'), title: t('tb.reset') });
  dev.append(of, btn, lcdBtn);
  let skin = localStorage.getItem('az.tb.skin') || 'rose';
  let sound = localStorage.getItem('az.tb.sound') ? localStorage.getItem('az.tb.sound') === '1' : beads;       // the beads are heard until it is switched off
  let vol = Math.min(100, Math.max(5, Number(localStorage.getItem('az.tb.vol')) || 60));
  const play = full => (beads ? beadSound(look, vol, full, !cord ? 1 : bead === 'wood' || bead === 'rose' ? 0.7 : 0.94) : tick(full, vol / 60));
  setSkin(svg, skin);
  const skins = h('div.tb-skins', { role: 'group', 'aria-label': t('tb.skin'), hidden: true }, ...SKINS.map(k => {
    const b = h('button.tb-sw', { type: 'button', 'data-skin': k, 'aria-label': t('tb.sk.' + k), title: t('tb.sk.' + k),
      onclick: () => { skin = k; localStorage.setItem('az.tb.skin', k); setSkin(svg, k); paintSkins(); } });
    b.innerHTML = swatchSvg(k); return b;
  }));
  const paintSkins = () => skins.querySelectorAll('.tb-sw').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.skin === skin)));
  paintSkins();
  const settingsCard = h('section.card.tb-settings');
  const topbar = h('div.tb-top',
    h('button.tb-round', { type: 'button', 'aria-label': t('tb.skin'), title: t('tb.skin'), 'aria-expanded': 'false',
      onclick: e => { skins.hidden = !skins.hidden; e.currentTarget.setAttribute('aria-expanded', String(!skins.hidden)); } }, icon('palette')),
    h('button.tb-round', { type: 'button', 'aria-label': t('tb.settings'), title: t('tb.settings'),
      onclick: () => settingsCard.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, icon('settings')));
  const totalEl = h('b'), bars = h('div.tb-week'), streakEl = h('p.small.muted');

  const chips = h('div.chips', { role: 'group', 'aria-label': t('tb.title') }, ...PHRASES.map(([k]) => h('button.chip', { type: 'button', 'data-k': k,
    onclick: () => setPhrase(k) }, t('tb.p.' + k))));
  const setPhrase = k => { s.phrase = k; s.counter = 0; saveTasbeeh(); draw(); };
  const tchips = h('div.chips', { role: 'group', 'aria-label': t('tb.target') }, ...TARGETS.map(n => h('button.chip', { type: 'button', 'data-n': n,
    onclick: () => { s.target = n; saveTasbeeh(); draw(); } }, n ? String(n) : t('tb.free'))));

  function draw() {
    const ph = PHRASES.find(([k]) => k === s.phrase);
    arabic.textContent = ph[1]; name.textContent = t('tb.p.' + ph[0]); mean.textContent = t('tb.m.' + ph[0]);
    if (cord) stage.show(s.counter, s.target, `${t('tb.today')}: ${dayTotal(key())}`, [ph[0], ph[1], t('tb.p.' + ph[0]), t('tb.m.' + ph[0])]);
    else if (beads) stage.show(s.counter, s.target, `${t('tb.sum')}: ${dayTotal(key())}`);
    else { num.textContent = String(s.counter); of.textContent = s.target ? '/ ' + s.target : ''; showNumber(svg, s.counter); }
    chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.k === s.phrase)));
    tchips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', String(+c.dataset.n === s.target)));
    totalEl.textContent = `${dayTotal(key())} / ${s.goal}`;
    const n = streak(); streakEl.textContent = n ? t('tb.streak', { n }) : '';
    const t0 = today(), base = Date.UTC(t0.y, t0.m - 1, t0.d, 12), week = [];
    for (let i = 6; i >= 0; i--) { const g = new Date(base - i * 864e5); week.push([g, dayTotal(dayKey({ y: g.getUTCFullYear(), m: g.getUTCMonth() + 1, d: g.getUTCDate() }))]); }
    const max = Math.max(s.goal, ...week.map(w => w[1]));
    bars.replaceChildren(...week.map(([g, v]) => h('span', { title: `${fmtDate(g, 'UTC', { day: 'numeric', month: 'short' })}: ${v}` },
      h('i', { class: v >= s.goal ? 'met' : '', style: `height:${Math.max(3, Math.round(v / max * 84))}px` }), h('small', fmtDate(g, 'UTC', { weekday: 'narrow' })))));
  }

  const count = () => {
    const k = key(); s.days[k] ||= {}; s.days[k][s.phrase] = (s.days[k][s.phrase] || 0) + 1; s.counter++; if (s.less?.[k]?.[s.phrase]) s.less[k][s.phrase]--;
    const hit = s.target && s.counter % s.target === 0;
    if (s.vibrate && navigator.vibrate) try { navigator.vibrate(hit ? [120, 60, 120] : 15); } catch { /* not supported */ }
    if (sound) play(hit);
    if (hit) toast(t('tb.done', { n: s.counter }));
    saveTasbeeh(); draw(); syncSoon(4000, showSync);
    if (beads) stage.next(); else { dev.classList.remove('pop'); void dev.offsetWidth; dev.classList.add('pop'); }
  };
  // the cord: the last bead goes back, and with it one count of today
  const back1 = () => {
    if (!s.counter) return;
    const k = key(), n = s.days[k]?.[s.phrase] || 0; s.counter--;
    if (n) { if (n > 1) s.days[k][s.phrase] = n - 1; else delete s.days[k][s.phrase]; const l = ((s.less ||= {})[k] ||= {}); l[s.phrase] = (l[s.phrase] || 0) + 1; }
    if (s.vibrate && navigator.vibrate) try { navigator.vibrate(10); } catch { /* not supported */ }
    if (sound) play(false);
    saveTasbeeh(); draw(); syncSoon(4000, showSync); stage.next(-1);
  };
  btn.onclick = count;
  const doReset = () => { if (s.counter && !confirm(t('tb.resetQ'))) return; s.counter = 0; saveTasbeeh(); draw(); };
  lcdBtn.onclick = doReset;
  const reset = h('button.btn.ghost.sm', { type: 'button', onclick: doReset }, icon('trash'), t('tb.reset'));
  const sndBox = h('input', { type: 'checkbox', checked: sound, style: 'width:auto;min-height:0', onchange: e => setSound(e.target.checked) });
  const snd = h('label.row.small', sndBox, t(beads ? 'tb.soundBeads' : 'tb.sound'));
  function setSound(on) { sound = on; localStorage.setItem('az.tb.sound', on ? '1' : '0'); sndBox.checked = on; volRow.hidden = !on; if (beads) stage.sound(on); if (on) play(false); }
  const volNo = h('b', vol + '%'), volRow = h('label.tb-vol', { hidden: !sound }, h('span', t('tb.vol')), h('input', { type: 'range', min: 5, max: 100, step: 5, value: vol, 'aria-label': t('tb.vol'),
    oninput: e => { vol = +e.target.value; volNo.textContent = vol + '%'; }, onchange: () => { localStorage.setItem('az.tb.vol', String(vol)); play(false); } }), volNo);
  const vib = h('label.row.small', h('input', { type: 'checkbox', checked: s.vibrate, style: 'width:auto;min-height:0', onchange: e => { s.vibrate = e.target.checked; saveTasbeeh(); } }), t('tb.vibrate'));
  const setGoal = v => { s.goal = +v; goal.value = String(v); saveTasbeeh(); draw(); };
  const goal = h('select', { 'aria-label': t('tb.goal'), onchange: e => setGoal(e.target.value) },
    ...[33, 100, 300, 500, 1000].map(n => h('option', { value: n, selected: s.goal === n }, String(n))));

  const syncEl = h('p.small.muted.center.tb-sync');
  if (!S.user) syncEl.replaceChildren(t('tb.sync.login'), ' ', h('a', { href: '/login?next=/tasbeeh' }, t('login')));
  else syncEl.textContent = t('dy.device');
  settingsCard.append(h('h2.dy-h', icon('star'), t('tb.target')), tchips, h('div.row.tb-ctl', beads ? '' : reset, vib, snd), volRow);
  const statsCard = h('section.card.tb-stats', h('div.row', h('span.grow', t('tb.today'), ': ', totalEl), h('label.row.small', t('tb.goal'), goal)), streakEl,
    h('h3.small.muted', { style: 'margin-top:10px' }, t('tb.week')), bars);
  const phraseBox = h('div.tb-phrase', arabic, name, mean);

  // the small windows of the bead tasbeeh
  const win = { tbset: () => sheet('tbset', 'gear', t('tb.settings'), () => [settingsCard, h('label.row.small.tb-goalrow', h('span.grow', t('tb.goal')), goalCopy())]), tbtarget: targetSheet, tbstyle: styleSheet, tbstats: statsSheet, tbdua: duaSheet, tbhist: historySheet };
  function sheet(k, ic, title, build) {
    return modal((el, close) => { el.classList.add('qn-sheet', 'tb-sheet'); el.dataset.sheet = k;
      el.append(h('div.qn-shead', h('h2', tbIcon(ic), title), h('div.qn-sbtns', langChip(close, k), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('qn.close'), onclick: close }, icon('x')))), ...build(close).filter(Boolean)); });
  }
  const goalCopy = () => { const g = goal.cloneNode(true); g.value = String(s.goal); g.addEventListener('change', () => setGoal(g.value)); return g; };
  const dayOf = k => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
  const daysNow = () => Object.keys(s.days).filter(k => dayTotal(k) > 0).sort().reverse();
  function styleSheet() {
    return sheet('tbstyle', 'style', t('tb.style'), close => { const list = h('div.tb-beads', { role: 'group', 'aria-label': t('tb.choose') }, ...(cord ? STRING_BEADS : BEADS).map(k => h('button', { type: 'button', 'data-bead': k, 'aria-pressed': String(k === bead), onclick: () => { setBead(k); stage.bead(k); list.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bead === k))); } }, h('img', { src: (cord ? stringImg : beadImg)(k), alt: '', width: 96, height: 96 }), h('span', t((cord ? 'tb.sb.' : 'tb.b.') + k)))));
      return [h('h3', t('tb.look')), lookBtns(close), h('h3', t('tb.choose')), list]; });
  }
  // the pencil beside the number: how many beads one loop has
  function targetSheet() {
    return sheet('tbtarget', 'gear', t('tb.target'), close => { const own = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 10000, step: 1, value: s.target && !TARGETS.includes(s.target) ? s.target : '', placeholder: '1 - 10000' });
      const set = n => { s.target = n; saveTasbeeh(); draw(); close(); };
      return [h('div.chips.tb-targets', ...TARGETS.map(n => h('button.chip', { type: 'button', 'data-n': n, 'aria-pressed': String(n === s.target), onclick: () => set(n) }, n ? String(n) : t('tb.free')))),
        h('form.tb-own', { onsubmit: e => { e.preventDefault(); const n = Math.floor(+own.value); if (n >= 1 && n <= 10000) set(n); else own.focus(); } }, h('label', t('tb.custom'), own), h('button.btn.gold', icon('check'), t('tb.s.set')))]; });
  }
  function statsSheet() {
    return sheet('tbstats', 'stats', t('tb.stats'), () => { const l = daysNow(), sum = l.reduce((n, k) => n + dayTotal(k), 0), best = l.reduce((a, k) => (a && dayTotal(a) >= dayTotal(k) ? a : k), ''), per = PHRASES.map(([k]) => [k, l.reduce((n, d) => n + (s.days[d][k] || 0), 0)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
      return [statsCard, h('div.tb-facts', ...[[t('tb.all60'), sum], [t('tb.days'), l.length], [t('tb.best'), best ? `${dayTotal(best)} · ${fmtDate(dayOf(best), 'UTC', { day: 'numeric', month: 'short' })}` : '-']].map(([a, b]) => h('div', h('b', String(b)), h('small', a)))),
        per.length ? h('div.tb-per', ...per.map(([k, n]) => h('div', h('span', t('tb.p.' + k)), h('b', String(n)), h('i', { style: `--w:${Math.max(3, Math.round(n / per[0][1] * 100))}%` })))) : null]; });
  }
  function duaSheet() {
    return sheet('tbdua', 'dua', t('tb.duaT'), close => [h('p.small.muted', t('tb.duaI')), h('div.tb-duas', ...PHRASES.map(([k, ar]) => h('button', { type: 'button', 'data-k': k, 'aria-pressed': String(k === s.phrase), onclick: () => { if (k !== s.phrase) setPhrase(k); close(); } },
      h('span.tb-ar', { lang: 'ar', dir: 'rtl' }, ar), h('b', t('tb.p.' + k)), h('small', t('tb.m.' + k)), (s.days[key()] || {})[k] ? h('em', `${t('tb.today')}: ${s.days[key()][k]}`) : null))), h('a.btn.gold', { href: '/dua', onclick: close }, icon('book'), t('tb.allDua'))]);
  }
  function historySheet() {
    return sheet('tbhist', 'history', t('tb.history'), () => { const l = daysNow(); return [h('p.small.muted', t(l.length ? 'tb.histI' : 'tb.histNo')), h('ul.tb-hist', ...l.map(k => h('li', { 'data-day': k }, h('div', h('b', k === key() ? t('tb.day0') : fmtDate(dayOf(k), 'UTC', { weekday: 'short', day: 'numeric', month: 'long' })), h('strong', String(dayTotal(k)))),
      h('p', ...PHRASES.filter(([p]) => s.days[k][p]).map(([p]) => h('span', t('tb.p.' + p), ' ', h('b', String(s.days[k][p]))))))))]; });
  }
  const beadKey = cord ? 'az.tb.sbead' : 'az.tb.bead', kinds = cord ? STRING_BEADS : BEADS;
  let bead = kinds.includes(localStorage.getItem(beadKey)) ? localStorage.getItem(beadKey) : cord ? 'onyx' : kinds[0];
  const setBead = k => { bead = k; localStorage.setItem(beadKey, k); };
  const stage = cord ? stringStage({ bead, sound, phrases: PHRASES.map(([k, a]) => [k, a, t('tb.p.' + k)]),
    text: { title: t('tb.title'), tap: t('tb.tap'), hint: t('tb.s.hint'), hint2: t('tb.s.hint2'), loop: n => t('tb.s.loop', { n }), start: t('tb.s.start'), all: t('tb.s.all'), target: t('tb.target'), free: t('tb.free'), choose: t('tb.choose'), back: t('back'), settings: t('tb.settings'), sound: t('tb.soundB'), stats: t('tb.stats'), history: t('tb.history'), reset: t('tb.resetB'), beads: Object.fromEntries(STRING_BEADS.map(k => [k, t('tb.sb.' + k)])) },
    on: { count, back1, canBack: () => s.counter > 0, reset: doReset, bead: setBead, phrase: k => { if (k !== s.phrase) setPhrase(k); }, sound: () => setSound(!sound), target: win.tbtarget, settings: win.tbset, stats: win.tbstats, dua: win.tbdua, history: win.tbhist, back: () => (history.length > 1 ? history.back() : S.go('/')) } }) : beads ? beadStage({ scene: look, bead, sound,
    text: { title: t('tb.title'), sub: t('tb.sub'), choose: t('tb.choose'), tap: t('tb.tap'), back: t('back'), settings: t('tb.settings'), style: t('tb.style'), reset: t('tb.resetB'), sound: t('tb.soundB'), stats: t('tb.stats'), dua: t('tb.dua'), history: t('tb.history'), beads: Object.fromEntries(BEADS.map(k => [k, t('tb.b.' + k)])) },
    on: { count, reset: doReset, bead: setBead, sound: () => setSound(!sound), style: win.tbstyle, settings: win.tbset, stats: win.tbstats, dua: win.tbdua, history: win.tbhist, back: () => (history.length > 1 ? history.back() : S.go('/')) } }) : null;

  if (cord) view.append(lookBtns(), stage, syncEl);
  else if (beads) view.append(lookBtns(), h('div.tb-two', stage, h('section.card.tb-now', phraseBox, chips)), syncEl);
  else view.append(pageTitle(t('tb.title')), lookBtns(), chips, h('section.tb-stage', topbar, skins, phraseBox, dev, num, h('small.tb-hint', t('tb.tap'))), settingsCard, statsCard, syncEl);
  draw(); if (cord) stage.reveal(); if (beads) win[takeReopen()]?.();                                      // the language was changed inside a small window
  // signed in: the same counts on every device (quietly; the counter works the same without it)
  function showSync(state) {
    if (state === 'ok') { syncEl.className = 'small muted center tb-sync ok'; syncEl.replaceChildren(icon('check'), ' ', t('tb.sync.ok')); }
    else if (state === 'error') { syncEl.className = 'small muted center tb-sync'; syncEl.textContent = t('tb.sync.later'); }
  }
  if (syncAvailable()) syncTasbeeh().then(st => { if (view.isConnected) { showSync(st); draw(); } });
  if (!flushOn) { flushOn = true; addEventListener('pagehide', syncPending); document.addEventListener('visibilitychange', () => { if (document.hidden) syncPending(); }); }
  // keyboard: space/enter on the page counts too (button focus), handy on a laptop
  if (matchMedia('(pointer:fine)').matches) { const b = beads ? stage.querySelector('.tb-btn') : btn; if (beads) { b.classList.add('quiet'); b.onblur = () => b.classList.remove('quiet'); } b.focus({ preventScroll: true }); }
}
