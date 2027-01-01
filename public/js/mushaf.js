// The Mushaf reader at the top of /quran: the 604 pages of the Madani Mushaf as an open book. Both pages are seen, a page
// is turned with the finger (js/openbook.js), with the sound of paper, the letters grow and shrink, ten colours, recitation and
// translation of the chosen ayah (js/quranaudio.js), bookmarks, favourites, search, progress and history, full screen.
// The words come from public/data/quran/mushaf and are never changed; the letters are the King Fahd Complex's own font.
// Kept on this device only: colours, size, page bookmarks, favourites, progress, history. The last ayah read and the
// ayah bookmarks are the ones of the Quran pages (they go with the account).
import { t, getLang, has, locale } from './i18n.js';
import './i18n.mushaf.js';
import { LANG_NAME } from './langsheet.js';
import { h, icon, toast, debounce } from './ui.js';
import { FONT, PAGES, arNum, flowing, juzOf, loadFont, loadMushaf, loadPage, mark, pageOf, printed } from './mushafdata.js';
import { STEPS, get, openBook, px, roundBtn, seg, set, smallBtn, soundBtn, toolBtn } from './openbook.js';
import { art } from './mushaflook.js';
import { audioSheet, heard, now, onAudio, playFrom, toggle } from './quranaudio.js';
import { searchQuran } from './quransearch.js';
import { surahMatches, surahName } from './surahnames.js';
import { pills } from './night.js';
import { today } from './dailydata.js';
import { photoCard } from './photocard.js';

const SET = 'alfrzo.quran.mushaf', PMARKS = 'alfrzo.quran.pmarks', FAVS = 'alfrzo.quran.favs', DAYS = 'alfrzo.quran.days', HIST = 'alfrzo.quran.hist';
const GOALS = [1, 2, 4, 5, 10, 20], EM = 16.5;                  // the width of the text, in em
const int = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi;

// ---- what is kept: pages, favourites, progress, history ----
const pageMarks = () => get(PMARKS, []).filter?.(p => int(p, 1, PAGES)) || [];
const favs = () => get(FAVS, []).filter?.(x => int(x?.[0], 1, 114) && int(x?.[1], 1, 286)) || [];
const flip = (k, list, same, x) => { const on = !list.some(same); set(k, on ? [x, ...list].slice(0, 300) : list.filter(y => !same(y))); return on; };
const dayKey = (back = 0) => { const { y, m, d } = today(), x = new Date(Date.UTC(y, m - 1, d - back)); return x.toISOString().slice(0, 10); };
// { goal, d: { 'YYYY-MM-DD': [page, ...] } }: the pages read on each of the last 60 days
export function progress() {
  const x = get(DAYS, {}), d = {};
  for (const [k, v] of Object.entries(x?.d || {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && Array.isArray(v)) d[k] = v.filter(p => int(p, 1, PAGES));
  let streak = 0; for (let i = d[dayKey()]?.length ? 0 : 1; d[dayKey(i)]?.length; i++) streak++;
  return { goal: GOALS.includes(x?.goal) ? x.goal : 2, d, streak, today: d[dayKey()]?.length || 0 };
}
function noteRead(pages) {
  const x = progress(), k = dayKey(), had = x.d[k] || [], more = pages.filter(p => !had.includes(p)); if (!more.length) return false;
  x.d[k] = [...had, ...more]; const keys = Object.keys(x.d).sort().slice(-60);
  set(DAYS, { goal: x.goal, d: Object.fromEntries(keys.map(q => [q, x.d[q]])) });
  return had.length < x.goal && x.d[k].length >= x.goal;
}
const history_ = () => get(HIST, []).filter?.(x => int(x?.p, 1, PAGES) && Number.isFinite(x?.t)) || [];
function noteHistory(p, s, v) {
  const l = history_(), day = dayKey();
  // the same sitting (pages turned one after the other) is one entry, with its last page
  if (l[0] && l[0].day === day && Math.abs(l[0].p - p) <= 4) l.shift();
  set(HIST, [{ p, s, v, day, t: Date.now() }, ...l].slice(0, 40));
}

// ---- drawing ----
const ruler = document.createElement?.('canvas').getContext?.('2d');
const widths = new Map();
const measure = x => { let w = widths.get(x); if (w === undefined) { ruler.font = `100px ${FONT}`; widths.set(x, w = ruler.measureText(x).width / 100); } return w; };
let space = 0.22;

export function mushafReader(ctx, dep) {
  const root = h('section.mq', { 'aria-label': t('mq.title') });
  let follow = true, index = null, mu = null, trs = [];
  const at = { p: 1, s: 1, v: 1 }, data = new Map(), models = new Map();
  const surah = s => index.surahs[s - 1], name = s => surahName(surah(s));
  const sheet = f => dep.sheet(f);

  // ---- the parts ----
  const cartA = h('b.mq-sname', '…'), cartB = h('span.mq-ayaof');
  const cart = roundBtn('.mq-cart', t('mq.index'), () => indexSheet(), h('span.mq-cartin', cartA, cartB));
  const head = h('div.mq-head', roundBtn('.mq-round.mq-ayap', t('mq.ayaPrev'), () => stepAya(-1), icon('chev', 'flipx')), cart, roundBtn('.mq-round.mq-ayan', t('mq.ayaNext'), () => stepAya(1), icon('chev')));
  const where = h('p.mq-where', { 'aria-live': 'polite' }), under = h('div.mq-line', where, soundBtn(f => dep.sheet(f)));
  const prevB = h('button.mq-turn.prev', { type: 'button', onclick: () => go(-1) }, art('back2'), h('span', t('mq.prev'))), nextB = h('button.mq-turn.next', { type: 'button', onclick: () => go(1) }, h('span', t('mq.next')), art('next2'));
  const playIc = h('span.mq-playic', icon('play')), playT = h('span', t('mq.audio'));
  const playB = h('button.mq-play', { type: 'button', onclick: () => { follow = true; const a = now(); if (a && (a.playing || (a.s === at.s && (a.v || 1) === at.v))) toggle(); else if (index) playFrom(index, at.s, at.v); } }, playIc, playT);
  const bar = h('div.mq-bar', prevB, playB, nextB);
  const tool = (key, ic, f, more = '') => toolBtn(key, ic, () => { if (index || key === 'mode') f(); }, more);
  const modeB = tool('mode', 'moon', () => B.dark());
  const tools = h('div.mq-tools', { role: 'toolbar', 'aria-label': t('mq.tools') },
    tool('bookmark', 'bookmark', () => savedSheet()), tool('search', 'search', () => searchSheet()), tool('translation', 'translate', () => trSheet(), '1'), tool('size', 'size', () => B.sizeSheet(), '1'), modeB,
    tool('index', 'index', () => indexSheet()), tool('reciter', 'reciter', () => sheet(audioSheet(index, { s: at.s, v: at.v }))), tool('colours', 'palette', () => B.colourSheet()), tool('full', 'full', () => B.setFull(!B.full)), tool('more', 'more', () => moreSheet()));
  const trPill = h('button.mq-trpill', { type: 'button', onclick: () => index && trSheet() }, icon('globe'), h('span', t('mq.t.translation'))), trBody = h('div.mq-trbody'), trActs = h('div.mq-acts');
  const trBox = h('div.mq-tr', trPill, trBody, trActs);
  // full screen: a small bar of its own
  const fullBar = h('div.mq-fullbar', smallBtn('prev', t('mq.prev'), () => go(-1), art('back2')), smallBtn('minus', t('mq.smaller'), () => B.setStep(-1), 'A−'), smallBtn('play', t('mq.audio'), () => playB.click(), icon('play')),
    smallBtn('plus', t('mq.larger'), () => B.setStep(1), 'A+'), smallBtn('colours', t('mq.t.colours'), () => B.colourSheet(), art('palette')), smallBtn('exit', t('mq.exitFull'), () => B.setFull(false), icon('x')), smallBtn('next', t('mq.next'), () => go(1), art('next2')));

  // ---- the words of a page ----
  function model(p, side) {
    const { step, G } = B, key = `${p}|${side}|${step}|${G.key}`; if (models.has(key)) return models.get(key);
    const g = B.places(side), page = data.get(p), first = p <= 2; let lines, fs = g.w / EM, lh, y0;
    if (step === 0) {
      if (first) { const widest = Math.max(...printed(page, measure, space, 99, true).map(l => l.w || 0)); fs *= Math.min(1.42, EM / widest); }
      lines = printed(page, measure, space, g.w / fs, first); lh = Math.min(g.th / lines.length, fs * (first ? 2.7 : 2.12)); y0 = (g.th - lh * lines.length) / 2;
    } else { fs *= STEPS[step]; lines = flowing(page, measure, space, g.w / fs); lh = fs * 1.98; y0 = Math.max(0, (g.th - lh * lines.length) / 2); }
    const m = { g, lines, fs, lh, y0, total: lh * lines.length }; if (models.size > 24) models.clear(); models.set(key, m); return m;
  }
  const names = p => { const [s, v] = mu.starts[p - 1]; return [surah(s).ar, `الجزء ${arNum(juzOf(index.juz, s, v))}`]; };
  const sung = () => { const a = now(); return a && a.v ? `${a.s}:${a.v}` : ''; };
  // as part of the document: real text, each ayah can be tapped
  function text(p, side) {
    const m = model(p, side), { g } = m;
    return h('div.mq-text' + (B.step ? '.roll' : ''), { lang: 'ar', dir: 'rtl', style: `left:${px(g.x)};top:${px(g.ty)};width:${px(g.w)};height:${px(g.th)};font-size:${px(m.fs)};line-height:${px(m.lh)}` },
      h('div', { style: `padding-top:${px(m.y0)}` }, ...m.lines.map(l => {
        if (l.head) return h('div.mq-sh', { style: `height:${px(m.lh)}` }, h('span', surah(l.head).ar));
        if (l.bism) return h('div.mq-l.c', { style: `height:${px(m.lh)}` }, mu.bismillah);
        const kids = [];
        l.segs.forEach((x, i) => { if (i) kids.push(' '); const end = x.words[x.words.length - 1][0] === '۝'; kids.push(h('span.mq-a', { 'data-a': `${x.s}:${x.v}` }, x.words.slice(0, end ? -1 : undefined).join(' '), end ? [' ', h('span.mq-n', mark(x.v))] : null)); });
        const off = (g.w / m.fs - l.w) / 2;
        return h('div.mq-l', { style: `height:${px(m.lh)}` }, h('span.mq-in', { style: `word-spacing:${l.gap.toFixed(4)}em;transform:scaleX(${l.sx.toFixed(4)});${off > 0.01 ? `margin-right:${off.toFixed(3)}em` : ''}` }, ...kids));
      })));
  }
  function mark_(el) {
    const on = `${at.s}:${at.v}`, sg = sung();
    for (const a of el.querySelectorAll('.mq-a')) { a.classList.toggle('on', a.dataset.a === on); a.classList.toggle('sung', a.dataset.a === sg); }
  }
  // drawn on a canvas, for the leaf in the hand
  function draw(x, p, side, { g, top, base, font, theme, head: pic }) {
    const m = model(p, side), { fs, lh } = m, on = `${at.s}:${at.v}`;
    m.lines.forEach((l, i) => {
      const y = g.ty + m.y0 + i * lh - top; if (y > g.ty + g.th || y + lh < g.ty) return;
      if (l.head) { const hh = Math.min(lh * 0.86, fs * 1.9); if (pic) x.drawImage(pic, g.x, y + (lh - hh) / 2, g.w, hh); font(fs * 0.86); x.textAlign = 'center'; x.fillText(surah(l.head).ar, g.x + g.w / 2, base(y, fs * 0.86, lh)); return; }
      if (l.bism) { font(fs); x.textAlign = 'center'; x.fillText(mu.bismillah, g.x + g.w / 2, base(y, fs, lh)); return; }
      font(fs); x.textAlign = 'right'; x.save(); x.translate(g.x + g.w - ((g.w / fs - l.w) / 2) * fs, base(y, fs, lh)); x.scale(l.sx, 1);
      let pos = 0;
      for (const q of l.segs) {
        const n = q.w.reduce((u, w) => u + w + space + l.gap, 0);
        if (`${q.s}:${q.v}` === on) { x.fillStyle = theme.pick; x.fillRect(-(pos + n - space - l.gap) * fs, -1.17 * fs, (n - space - l.gap) * fs, 1.76 * fs); x.fillStyle = theme.ink; }
        q.words.forEach((w, j) => { x.fillText(w, -pos * fs, 0); pos += q.w[j] + space + l.gap; });
      }
      x.restore();
    });
  }
  // the ayah that is marked on a page (a page drawn with another one is drawn again)
  const key = p => { const on = `${at.s}:${at.v}`; return data.get(p).some(l => Array.isArray(l) && l.some(x => `${x[0]}:${x[1]}` === on)) ? on : ''; };

  // ---- the book ----
  const B = openBook(ctx, {
    root, at, store: SET, label: t('mq.bookLabel'), loading: t('mq.loading'), font: { family: FONT, asc: 1.17, desc: 0.59 }, where: under, fullBar, sheet, again: { offline: () => dep.offline(), tafsir: () => sheet(dep.tafsir(at.s, at.v)) },
    has: p => p >= 1 && p <= PAGES, got: p => data.has(p), ensure: ps => Promise.all(ps.map(p => loadPage(p).then(x => data.set(p, x)))),
    names, no: p => String(p), text, mark: mark_, draw, key, headH: () => { const m = model(at.p, 'L'); return Math.min(m.lh * 0.86, m.fs * 1.9); }, part: p => p / PAGES,
    scrolls: () => B.step > 0, turned: () => turned(), shown: () => { paintHead(); keepSeen(); }, noPage: t('mq.noPage'), ends: [t('mq.first'), t('mq.last')], quiet: () => !!now()?.playing,
    dressed: dark => { modeB.querySelector('.mq-art').replaceWith(art(dark ? 'sun' : 'moon')); modeB.setAttribute('aria-pressed', String(dark)); },
    tap: el => { const a = el.closest('.mq-a'); if (a) choose(...a.dataset.a.split(':').map(Number)); return !!a; },
    sample: () => mu.bismillah, sizeNote: n => (n ? t('mq.sizeFlow') : t('mq.sizePrint')),
  });
  const { box, go, turnTo, pagesOf, slotL, slotR } = B;
  root.append(h('h1.sr-only', t('qr.title')), pills('.in-page'), head, B.stage, under, bar, tools, trBox, fullBar);
  // the reader turned the page: the first ayah of the page is the current one
  const turned = () => { const [s, v] = mu.starts[pagesOf(at.p)[0] - 1]; choose(s, v); const a = now(); follow = !!a && pagesOf(at.p).includes(pageOf(mu.starts, a.s, a.v || 1)); };

  // ---- the current ayah ----
  let dwell = 0;
  function choose(s, v, save = true) {
    at.s = s; at.v = v; B.marks();
    paintHead(); paintTr();
    slotL.querySelector('.mq-a.on')?.closest('.mq-l') && keepSeen(); slotR.querySelector('.mq-a.on') && keepSeen();
    stay();
    if (!save) return;
    dep.setLast({ s, v }); const u = new URL(location.href); if (u.pathname === '/quran') { u.search = `?p=${pageOf(mu.starts, s, v)}`; u.hash = ''; history.replaceState(history.state, '', u.pathname + u.search); }
  }
  // pages that stayed open and in sight for ten seconds count for the day and go into the history
  function stay() {
    clearTimeout(dwell); const p = at.p, ps = pagesOf(p);
    dwell = setTimeout(() => {
      if (!B.alive || at.p !== p) return; const r = B.stage.getBoundingClientRect();
      if (document.hidden || r.bottom < 120 || r.top > innerHeight - 80) return stay();
      noteHistory(ps[0], at.s, at.v); if (noteRead(ps)) toast(t('mq.goalDone'));
    }, 10000);
  }
  // larger letters: the chosen ayah is moved into the part of the page that is seen
  function keepSeen() {
    if (!B.step) return;
    for (const slot of [slotL, slotR]) { const a = slot.querySelector('.mq-a.on'), box = slot.querySelector('.mq-text'); if (!a || !box) continue; const y = a.closest('.mq-l').offsetTop, top = box.scrollTop; if (y < top || y > top + box.clientHeight - 40) box.scrollTop = Math.max(0, y - box.clientHeight * 0.15); }
  }
  // to an ayah, turning the page if it is on another one
  function goAya(s, v, save = true, silent = false) { const p = pageOf(mu.starts, s, v); if (pagesOf(p)[0] === pagesOf(at.p)[0]) { B.settle(); choose(s, v, save); } else turnTo(p, () => choose(s, v, save), silent); }
  function stepAya(d) {
    if (!B.ready) return; let { s, v } = at; v += d;
    if (v < 1) { if (s === 1) return toast(t('mq.first')); s--; v = surah(s).ayas; } else if (v > surah(s).ayas) { if (s === 114) return toast(t('mq.last')); s++; v = 1; }
    const a = now(); if (a?.playing) { follow = true; playFrom(index, s, v); } else goAya(s, v);
  }
  function paintHead() {
    const x = surah(at.s), ps = pagesOf(at.p); cartA.textContent = /^(ur|ar)$/.test(getLang()) ? x.ar : t('mq.surah', { s: surahName(x) }); cartB.textContent = t('mq.ayaOf', { v: at.v, n: x.ayas });
    where.textContent = `${B.full ? `${cartA.textContent} ${at.s}:${at.v} · ` : ''}${ps.length > 1 ? t('mq.pages', { a: ps[0], b: ps[1], n: PAGES }) : t('mq.page', { a: ps[0], n: PAGES })} · ${t('qr.juz', { n: juzOf(index.juz, at.s, at.v) })}`;
    prevB.disabled = B.target(-1) == null; nextB.disabled = B.target(1) == null;
  }
  const trNow = () => trs.find(x => x.id === dep.trChoice(trs)) || null;
  let trJob = 0;
  async function paintTr() {
    const my = ++trJob, { s, v } = at, tr = trNow(), ref = `${name(s)} ${s}:${v}`;
    trPill.lastChild.textContent = tr ? t('mq.trOf', { l: has('mq.l.' + tr.lang) ? t('mq.l.' + tr.lang) : LANG_NAME[tr.lang] }) : t('mq.arabicOnly');
    if (!tr) trBody.replaceChildren(h('p.mq-trtext.muted', t('mq.trPick'))); else {
      try {
        const x = (await dep.loadTr(tr.id, s))[v - 1]; if (my !== trJob || !B.alive) return;
        trBody.replaceChildren(h('p.mq-trtext', { lang: tr.lang, dir: tr.dir }, Array.isArray(x) ? x[0] : x), Array.isArray(x) ? h('p.mq-trfn', { lang: tr.lang, dir: tr.dir }, x[1]) : '',
          h('p.mq-trsrc', h('b', ref), ' · ', h('a', { href: tr.url, target: '_blank', rel: 'noopener' }, tr.title), ` · ${tr.version} · QuranEnc.com`));
      } catch { if (my === trJob && B.alive) trBody.replaceChildren(h('p.mq-trtext.muted', t('qr.trError'))); }
    }
    if (my !== trJob || !B.alive) return; const m = dep.isMarked(s, v), f = favs().some(([a, b]) => a === s && b === v);
    const act = (key, ic, label, on, pressed) => h('button.mq-act', { type: 'button', 'data-act': key, 'aria-label': label, title: label, onclick: on, ...(pressed === undefined ? {} : { 'aria-pressed': String(pressed) }) }, icon(ic));
    trActs.replaceChildren(act('play', 'play', t('qa.playV'), () => { follow = true; playFrom(index, at.s, at.v); }), act('mark', 'bookmark', t('mq.markAya'), () => { toast(t(dep.toggleMark(at.s, at.v) ? 'qr.marked' : 'qr.unmarked')); paintTr(); }, m),
      act('fav', 'heart', t('mq.fav'), () => { toggleFav(at.s, at.v); paintTr(); }, f), act('tafsir', 'quran', t('qt.title'), () => sheet(dep.tafsir(at.s, at.v))), act('copy', 'copy', t('hd.copy'), () => shareAya(true)), act('card', 'image', t('pc.make'), ayaCard), act('share', 'share', t('share'), () => shareAya(false)),
      h('a.mq-act.wide', { href: `/quran/${s}#v-${v}`, 'data-act': 'open' }, icon('book'), h('span', t('mq.openSurah'))));
  }
  const toggleFav = (s, v) => { const on = flip(FAVS, favs(), ([a, b]) => a === s && b === v, [s, v]); toast(t(on ? 'mq.favOn' : 'mq.favOff')); return on; };
  // the ayah that is marked, as a picture (js/photocard.js)
  async function ayaCard() {
    const { s, v } = at, tr = trNow();
    try { const ar = (await dep.loadSurah(s))[v - 1], x = tr && [(await dep.loadTr(tr.id, s))[v - 1]].flat()[0]; photoCard({ ar, ...(x ? { text: x, lang: tr.lang, dir: tr.dir, src: `${tr.title} (QuranEnc.com)` } : {}), ref: `${name(s)} ${s}:${v}`, file: `quran-${s}-${v}` }); } catch { toast(t('mq.error'), true); }
  }
  async function shareAya(copy) {
    const { s, v } = at, url = `${location.origin}/quran/${s}#v-${v}`, ref = `${name(s)} ${s}:${v}`;
    try {
      const ar = (await dep.loadSurah(s))[v - 1], tr = trNow(), x = tr && [(await dep.loadTr(tr.id, s))[v - 1]].flat()[0], text = [ar, x, `— ${ref}${tr ? ` · ${tr.title} (QuranEnc.com)` : ''}`].filter(Boolean).join('\n\n');
      if (!copy && navigator.share) await navigator.share({ title: ref, text, url }); else { await navigator.clipboard.writeText(copy ? text : url); toast(t(copy ? 'qr.copied' : 'hd.linkCopied')); }
    } catch (e) { if (e?.name !== 'AbortError') toast(t('hd.copyNo'), true); }
  }

  // ---- sheets ----
  function indexSheet() {
    if (!index) return;
    box('index', t('mq.t.index'), 'index', (el, close) => {
      const to = (s, v) => { close(); goAya(s, v); }, pg = (s, v) => t('mq.pg', { n: pageOf(mu.starts, s, v) });
      const rows = index.surahs.map(x => h('button.mq-row', { type: 'button', 'data-s': x.n, onclick: () => to(x.n, 1) }, h('b.mq-rn', x.n), h('span.grow', h('b', surahName(x)), h('small', `${t('qr.' + x.rev)} · ${t('qr.ayas', { n: x.ayas })} · ${pg(x.n, 1)}`)), h('span.mq-rar', { lang: 'ar' }, x.ar)));
      const find = h('input', { type: 'search', placeholder: t('qr.find'), 'aria-label': t('qr.find'), oninput: () => { rows.forEach((r, i) => { r.hidden = !surahMatches(index.surahs[i], find.value); }); } });
      const juz = h('div.mq-juz', ...index.juz.map(([s, v], i) => h('button.mq-row', { type: 'button', 'data-j': i + 1, onclick: () => to(s, v) }, h('span.grow', h('b', t('qr.juz', { n: i + 1 })), h('small', `${name(s)} ${s}:${v} · ${pg(s, v)}`)))));
      const num = h('input', { type: 'number', min: 1, max: PAGES, inputmode: 'numeric', value: at.p, 'aria-label': t('mq.pageNo') }), range = h('input', { type: 'range', min: 1, max: PAGES, value: at.p, 'aria-label': t('mq.pageNo') }), tell = h('p.small.muted.center');
      const sync = v => { const p = Math.max(1, Math.min(PAGES, Math.floor(+v) || 1)), [s, a] = mu.starts[p - 1]; tell.textContent = `${name(s)} ${s}:${a} · ${t('qr.juz', { n: juzOf(index.juz, s, a) })}`; return p; };
      num.addEventListener('input', () => { range.value = sync(num.value); }); range.addEventListener('input', () => { num.value = sync(range.value); }); sync(at.p);
      const page = h('form.mq-pagego', { onsubmit: e => { e.preventDefault(); const p = sync(num.value); close(); turnTo(p, () => choose(...mu.starts[p - 1])); } }, h('label', t('mq.pageNo'), num), range, tell, h('button.btn.gold', { type: 'submit' }, t('mq.openPage')));
      const parts = { surah: h('div', find, h('div.mq-list', ...rows)), juz, page }, showPart = k => { for (const [q, e] of Object.entries(parts)) e.hidden = q !== k; };
      el.append(seg(t('mq.t.index'), [['surah', t('qn.surah')], ['juz', t('mq.juz')], ['page', t('mq.pageW')]], 'surah', showPart), ...Object.values(parts)); showPart('surah');
      requestAnimationFrame(() => { const r = rows[at.s - 1]; r.classList.add('cur'); r.scrollIntoView({ block: 'center' }); });
    });
  }
  function searchSheet() {
    box('search', t('mq.t.search'), 'search', (el, close) => {
      const out = h('div.mq-list', { 'aria-live': 'polite' }), q = h('input', { type: 'search', placeholder: t('mq.searchPh'), 'aria-label': t('mq.t.search') });
      const hit = (s, v, ar, tx, tr) => h('button.mq-hit', { type: 'button', 'data-hit': `${s}:${v}`, onclick: () => { close(); goAya(s, v); } }, h('small', `${name(s)} ${s}:${v} · ${t('mq.pg', { n: pageOf(mu.starts, s, v) })}`), ar ? h('span.mq-hitar', { lang: 'ar', dir: 'rtl' }, ar) : null, tx ? h('span.mq-hittr', { lang: tr.lang, dir: tr.dir }, tx) : null);
      let job = 0;
      const run = async () => {
        const my = ++job, x = q.value.trim(), ref = /^(\d{1,3})\s*[:.\s-]\s*(\d{1,3})$/.exec(x); if (!x) return out.replaceChildren(h('p.muted.center', t('mq.searchHelp')));
        if (ref) { const s = +ref[1], v = +ref[2]; if (s >= 1 && s <= 114 && v >= 1 && v <= surah(s).ayas) { const a = await dep.loadSurah(s).catch(() => null); if (my === job) out.replaceChildren(hit(s, v, a?.[v - 1])); } else out.replaceChildren(h('p.muted.center', t('qr.vnone'))); return; }
        const names_ = index.surahs.filter(a => String(a.n) === x || (x.length > 1 && !/^\d+$/.test(x) && surahMatches(a, x)));
        const rows = names_.map(a => h('button.mq-row', { type: 'button', 'data-s': a.n, onclick: () => { close(); goAya(a.n, 1); } }, h('b.mq-rn', a.n), h('span.grow', h('b', surahName(a)), getLang() === 'en' ? h('small', a.en) : null), h('span.mq-rar', { lang: 'ar' }, a.ar)));
        if (/^\d+$/.test(x)) { if (+x >= 1 && +x <= PAGES) rows.push(h('button.mq-row', { type: 'button', 'data-page': x, onclick: () => { close(); turnTo(+x, () => choose(...mu.starts[+x - 1])); } }, h('b.mq-rn', '📖'), h('span.grow', h('b', t('mq.page', { a: x, n: PAGES }))))); return out.replaceChildren(...rows); }
        if (x.length < 2) return out.replaceChildren(...rows);
        out.replaceChildren(...rows, h('div.skeleton'));
        try {
          const tr = trNow(), [a, b] = await Promise.all([dep.loadAll(), tr ? dep.loadTrText(tr.id).catch(() => null) : null]); if (my !== job || !B.alive) return;
          const of = l => Object.fromEntries(l.map((y, i) => [i + 1, y])), { hits, more } = searchQuran(x, of(a), b && of(b));
          out.replaceChildren(...rows, h('p.small.muted', hits.length ? t(more ? 'qr.vmore' : hits.length === 1 ? 'qr.vfound1' : 'qr.vfound', { n: hits.length }) : t('qr.vnone')), ...hits.map(({ s, v }) => hit(s, v, a[s - 1][v - 1], b && [b[s - 1][v - 1]].flat()[0], tr)));
        } catch { if (my === job) out.replaceChildren(...rows, h('p.muted.center', t('qr.error'))); }
      };
      q.addEventListener('input', debounce(run, 350));
      el.append(h('form.mq-find', { role: 'search', onsubmit: e => { e.preventDefault(); run(); } }, q, h('button.btn.gold.sm', { type: 'submit' }, t('qr.vgo'))), out); run();
    });
  }
  function savedSheet() {
    box('saved', t('mq.saved'), 'bookmark', (el, close) => {
      const body = h('div');
      const paint = () => {
        const p = B.two ? pageOf(mu.starts, at.s, at.v) : at.p, a = `${name(at.s)} ${at.s}:${at.v}`, big = (key, ic, text, on, f) => h('button.mq-big', { type: 'button', 'data-k': key, 'aria-pressed': String(on), onclick: () => { f(); paint(); paintTr(); } }, art(ic), h('span', text));
        const list = (key, title, items) => (items.length ? h('section', { 'data-list': key }, h('h3', title), h('div.mq-list', ...items)) : null);
        const row = (id, title, sub, open, off) => h('div.mq-row', { 'data-id': id }, h('button.grow', { type: 'button', onclick: () => { close(); open(); } }, h('b', title), h('small', sub)), h('button.iconbtn.sm', { type: 'button', 'aria-label': t('mq.remove'), title: t('mq.remove'), onclick: () => { off(); paint(); paintTr(); } }, icon('x')));
        const ayat = dep.marks().filter(([s, v]) => int(s, 1, 114) && int(v, 1, surah(s).ayas)), ref = (s, v) => [`${name(s)} ${s}:${v}`, t('mq.pg', { n: pageOf(mu.starts, s, v) })];
        body.replaceChildren(h('div.mq-bigs', big('aya', 'bookmark', t('mq.bmAya', { a }), dep.isMarked(at.s, at.v), () => dep.toggleMark(at.s, at.v)), big('page', 'index', t('mq.bmPage', { n: p }), pageMarks().includes(p), () => flip(PMARKS, pageMarks(), y => y === p, p)), big('fav', 'heart', t('mq.favAya'), favs().some(([s, v]) => s === at.s && v === at.v), () => flip(FAVS, favs(), ([s, v]) => s === at.s && v === at.v, [at.s, at.v]))),
          ...[list('marks', t('mq.lMarks'), ayat.map(([s, v]) => row(`${s}:${v}`, ...ref(s, v), () => goAya(s, v), () => dep.toggleMark(s, v)))), list('pages', t('mq.lPages'), pageMarks().map(q => row(q, t('mq.page', { a: q, n: PAGES }), `${name(mu.starts[q - 1][0])} ${mu.starts[q - 1].join(':')}`, () => turnTo(q, () => choose(...mu.starts[q - 1])), () => flip(PMARKS, pageMarks(), y => y === q, q)))),
            list('favs', t('mq.lFavs'), favs().map(([s, v]) => row(`${s}:${v}`, ...ref(s, v), () => goAya(s, v), () => flip(FAVS, favs(), ([a2, b2]) => a2 === s && b2 === v, [s, v]))))].filter(Boolean));
      };
      paint(); el.append(body);
    });
  }
  function trSheet() {
    box('translation', t('mq.t.translation'), 'translate', el => {
      const cur = dep.trChoice(trs), list = h('div.mq-list'), opt = (id, title, sub, lang) => h('button.mq-row', { type: 'button', 'data-tr': id, 'aria-pressed': String(id === cur), onclick: e => { dep.setTr(id); for (const b of list.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); paintTr(); } }, h('span.grow', h('b', { lang }, title), sub ? h('small', sub) : null), icon('check', 'mq-ok'));
      list.append(...trs.map(x => opt(x.id, LANG_NAME[x.lang] || x.lang, `${x.title} · ${x.version} · QuranEnc.com`, x.lang)), opt('none', t('mq.arabicOnly'), t('mq.arabicOnlySub')));
      el.append(list, h('p.small.muted', t('mq.trNote')), h('button.btn.ghost', { type: 'button', onclick: () => sheet(audioSheet(index, { s: at.s, v: at.v })) }, icon('headphones'), t('mq.trHear')));
    });
  }
  function moreSheet() {
    box('more', t('mq.t.more'), 'more', (el, close) => {
      const x = progress(), pc = Math.min(1, x.today / x.goal), week = Array.from({ length: 7 }, (_, i) => x.d[dayKey(6 - i)]?.length || 0), top = Math.max(x.goal, ...week), all = new Set(Object.values(x.d).flat()).size;
      const loc = locale(), day = i => new Date(dayKey(6 - i) + 'T00:00:00Z').toLocaleDateString(loc, { weekday: 'short', timeZone: 'UTC' });
      const goal = h('select', { 'aria-label': t('mq.goal'), onchange: () => { set(DAYS, { ...get(DAYS, {}), goal: +goal.value }); close(); moreSheet(); } }, ...GOALS.map(n => h('option', { value: n }, t('mq.goalN', { n })))); goal.value = String(x.goal);
      const link = (key, ic, label, f) => h('button.mq-row', { type: 'button', 'data-m': key, onclick: () => { close(); f(); } }, icon(ic), h('span.grow', h('b', label)), icon('chev', 'mq-go')), hr = heard(), list = history_().slice(0, 12);
      el.append(h('section.mq-prog', h('div.mq-ring', { style: `--p:${pc}`, role: 'img', 'aria-label': t('mq.todayN', { n: x.today, g: x.goal }) }, h('b', `${x.today}/${x.goal}`)), h('div.grow', h('h3', t('mq.today')), h('p.small.muted', t('mq.todayN', { n: x.today, g: x.goal })), h('p.small', t('mq.streak', { n: x.streak }), ' · ', t('mq.pages60', { n: all }))), h('label', t('mq.goal'), goal)),
        h('div.mq-week', { 'aria-label': t('mq.week'), role: 'img' }, ...week.map((n, i) => h('span', h('i', { style: `height:${Math.round((n / top) * 100)}%`, title: t('mq.pagesN', { n }) }), h('small', day(i))))),
        h('div.mq-list', ...[hr ? link('heard', 'headphones', t('mq.contListen', { s: name(hr.s), v: `${hr.s}:${hr.v}` }), () => { follow = true; playFrom(index, hr.s, Math.min(hr.v, surah(hr.s).ayas)); }) : null, link('offline', 'download', t('mq.offline'), () => dep.offline()), link('tafsir', 'quran', t('qt.title'), () => sheet(dep.tafsir(at.s, at.v))), link('share', 'share', t('mq.sharePage'), () => sharePage())].filter(Boolean)),
        h('h3', t('mq.history')), list.length ? h('div.mq-list.mq-hist', ...list.map(q => h('button.mq-row', { type: 'button', 'data-h': q.p, onclick: () => { close(); goAya(q.s, q.v); } }, h('span.grow', h('b', `${name(q.s)} ${q.s}:${q.v}`), h('small', `${t('mq.pg', { n: q.p })} · ${new Date(q.t).toLocaleString(loc, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`)), icon('chev', 'mq-go')))) : h('p.small.muted', t('mq.noHistory')),
        h('p.small.muted.mq-credit', t('mq.credit'), ' ', h('a', { href: '/data/quran/mushaf/LICENSE.txt', target: '_blank' }, t('mq.licence'))));
    });
  }
  async function sharePage() { const p = pagesOf(at.p)[0], url = `${location.origin}/quran?p=${p}`; try { if (navigator.share) await navigator.share({ title: `${t('qr.title')} · ${t('mq.page', { a: p, n: PAGES })}`, url }); else { await navigator.clipboard.writeText(url); toast(t('hd.linkCopied')); } } catch (e) { if (e?.name !== 'AbortError') toast(t('hd.copyNo'), true); } }

  // ---- sound: the recited ayah is marked and the book follows it ----
  let lastSung = '';
  const onSound = a => {
    const on = !!a?.playing, fb = fullBar.querySelector('[data-fb="play"]'); playIc.replaceChildren(icon(on ? 'pause' : 'play')); playT.textContent = t(on ? 'qa.pause' : 'mq.audio'); playB.classList.toggle('on', on); fb.replaceChildren(icon(on ? 'pause' : 'play'));
    if (!B.ready) return; const key = a?.v ? `${a.s}:${a.v}` : '';
    B.marks();
    if (key && key !== lastSung) { if (pagesOf(at.p).includes(pageOf(mu.starts, a.s, a.v))) follow = true; if (follow && !B.dragging) goAya(a.s, a.v, true, true); }
    lastSung = key;
  };

  // ---- start ----
  const offSound = onAudio(onSound);
  ctx.cleanup(() => { clearTimeout(dwell); offSound(); });
  async function start() {
    B.waiting();
    try {
      const q = new URLSearchParams(location.search), wanted = /^(\d{1,3}):(\d{1,3})$/.exec(q.get('v') || ''), pq = +(q.get('p') || 0);
      [index, mu] = await Promise.all([dep.loadIndex(), loadMushaf()]); if (!B.alive) return;
      const last = dep.lastRead(), ok = x => x && int(x.s, 1, 114) && int(x.v, 1, surah(x.s).ayas), a = now();
      let to = wanted && { s: +wanted[1], v: +wanted[2] }; if (!ok(to)) to = int(pq, 1, PAGES) ? (ok(last) && pageOf(mu.starts, last.s, last.v) === pq ? last : { s: mu.starts[pq - 1][0], v: mu.starts[pq - 1][1], p: pq }) : a?.playing && a.v ? a : ok(last) ? last : { s: 1, v: 1 };
      at.s = to.s; at.v = to.v; at.p = to.p || pageOf(mu.starts, to.s, to.v);
      await Promise.all([loadFont(), B.ensure(pagesOf(at.p))]); if (!B.alive) return;
      space = measure('ب ب') - 2 * measure('ب'); B.opened(); paintHead(); onSound(now()); stay();
      paintTr(); dep.loadTrIndex().then(l => { if (B.alive) { trs = l; paintTr(); } }).catch(() => {});
    } catch (e) { console.warn('mushaf', e?.message); if (B.alive) B.failed(t('mq.failed'), start); }
  }
  return { el: root, start: () => { B.layout(); start(); }, go: goAya, at };
}
