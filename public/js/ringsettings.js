// Settings -> Ringtone: on / off, vibration, volume, own ringtones (a piece of a sound file or video of this phone,
// js/ringown.js) and the ready ones (20 usual, 100 Islamic in five groups), each with a button to listen. Saved at once, on this device.
import './i18n.ring.js';
import { getLang, t } from './i18n.js';
import { confirmBox, h, icon, modal, toast } from './ui.js';
import { DEFAULT_TONE, TONES } from './ringtones.js';
import { GROUPS, ISLAMIC, islamicOf } from './ringislam.js';
import { CLIP, addOwn, cut, dropOwn, isOwn, listOwn } from './ringown.js';
import { ringPrefs, setRing, stopTry, tryRing } from './ring.js';

const at = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// the chosen file: its name, where the ringtone begins (30 s from there), listen, save -> done(row)
function pieceSheet(file, done) {
  const url = URL.createObjectURL(file), au = h('audio', { preload: 'metadata', src: url }); let len = 0, from = 0;
  modal((sheet, close) => {
    const name = h('input', { type: 'text', maxlength: 40, value: file.name.replace(/\.[^.]*$/, '').replace(/_+/g, ' ').trim().slice(0, 40) || t('ring.own.one'), 'data-own': 'name' });
    const pos = h('input', { type: 'range', min: 0, max: 0, step: 1, value: 0, 'data-own': 'from', 'aria-label': t('ring.own.from'), oninput: () => { go(+pos.value); } });
    const says = h('b.rg-at', { 'aria-live': 'polite' }), bar = h('i'), msg = h('p.rg-msg', { role: 'alert', hidden: true });
    const listen = h('button.btn.ghost', { type: 'button', 'data-own': 'listen', disabled: true, onclick: () => { if (au.paused) { au.currentTime = from; au.play().catch(() => say('bad')); } else au.pause(); } });
    const save = h('button.btn.gold', { type: 'submit', disabled: true }, icon('check'), t('ring.own.save'));
    const say = code => { msg.textContent = t('ring.e.' + code); msg.hidden = false; };
    const end = () => Math.min(len, from + CLIP);
    const paint = () => { says.textContent = t('ring.own.range', { a: at(from), b: at(end()), n: Math.round(end() - from) }); pos.setAttribute('aria-valuetext', at(from)); listen.replaceChildren(icon(au.paused ? 'play' : 'pause'), t(au.paused ? 'ring.own.listen' : 'ring.stop')); if (au.paused) bar.style.width = '0'; };
    const go = s => { from = Math.min(+pos.max, Math.max(0, s)); pos.value = String(from); msg.hidden = true; if (!au.paused) au.currentTime = from; paint(); };
    const step = (d, key) => h('button.iconbtn.sm', { type: 'button', 'aria-label': t(key), title: t(key), 'data-own': d < 0 ? 'back' : 'on', onclick: () => go(from + d) }, d < 0 ? '−' : '+');
    au.addEventListener('loadedmetadata', () => {
      len = Number.isFinite(au.duration) ? au.duration : 0; pos.max = String(Math.max(0, Math.floor(len - 5))); where.hidden = len <= 6; listen.disabled = save.disabled = false; paint();
    });
    au.addEventListener('error', () => { if (sheet.isConnected) say('bad'); });
    for (const e of ['play', 'pause', 'ended']) au.addEventListener(e, paint);
    au.addEventListener('timeupdate', () => { if (au.paused) return; if (len && au.currentTime >= end() - 0.05) au.pause(); else bar.style.width = `${Math.min(100, ((au.currentTime - from) / Math.max(1, end() - from)) * 100)}%`; });
    const where = h('div.rg-where', { hidden: true }, h('b', t('ring.own.from')), h('div.rg-pos', step(-1, 'ring.own.back'), pos, step(1, 'ring.own.on')));
    sheet.classList.add('rg-sheet');
    sheet.append(h('h2', t('ring.own.t')), h('form', { onsubmit: async e => {
      e.preventDefault(); if (save.disabled) return; au.pause(); save.disabled = listen.disabled = true; msg.hidden = true; save.classList.add('wait'); save.lastChild.textContent = t('ring.own.wait');
      try { const row = await addOwn(name.value.trim() || t('ring.own.one'), await cut(file, from, len)); close(); done(row); } catch (x) { say(x.code || 'nosave'); save.disabled = listen.disabled = false; save.classList.remove('wait'); save.lastChild.textContent = t('ring.own.save'); }
    } }, h('label', t('ring.own.name'), name), where, h('div.rg-play30', says, h('div.rg-bar', bar)), msg,
    h('div.row.rg-btns', listen, save, h('button.btn.ghost', { type: 'button', onclick: close }, t('ring.own.cancel')))), au);
    paint();
  }, () => { au.pause(); au.removeAttribute('src'); au.load(); URL.revokeObjectURL(url); });
}

export function ringSettings() {
  const p = ringPrefs(), rows = new Map(), names = new Map([...TONES.map(id => [id, t('ring.n.' + id)]), ...ISLAMIC.map(id => [id, islamicOf(id).name[getLang()] || islamicOf(id).name.en])]); let playing = '';
  const paint = () => { for (const [id, b] of rows) { b.replaceChildren(icon(id === playing ? 'x' : 'sound')); b.setAttribute('aria-label', id === playing ? t('ring.stop') : t('ring.play', { n: names.get(id) })); b.closest('.rg-row').classList.toggle('on', id === playing); } };
  const play = id => { if (playing === id) return stopTry(); tryRing(id, () => { playing = ''; paint(); }); playing = id; paint(); };
  const sw = (key, title, desc) => { const i = h('input', { type: 'checkbox', checked: p[key], 'data-ring': key, onchange: () => { setRing({ [key]: i.checked }); if (key === 'on') box.classList.toggle('off', !i.checked); if (key === 'vib' && i.checked) try { navigator.vibrate?.(300); } catch { /* fine */ } } }); return h('label.switch', i, h('span', h('b', title), desc ? h('div.small.muted', desc) : null)); };
  const vol = h('input', { type: 'range', min: 10, max: 100, step: 5, value: Math.round(p.vol * 100), 'data-ring': 'vol', 'aria-label': t('ring.vol'), onchange: () => { setRing({ vol: vol.value / 100 }); const id = ringPrefs().id; playing = ''; play(id); } });
  const pick = id => { setRing({ id }); playing = ''; play(id); };
  const row = (id, no, ...more) => {
    const b = h('button.iconbtn.rg-play', { type: 'button', 'data-play': id, onclick: () => play(id) }); rows.set(id, b);
    return h('div.rg-row', h('label', h('input', { type: 'radio', name: 'ringtone', value: id, checked: id === ringPrefs().id, onchange: () => pick(id) }), h('span.rg-no', no), h('b', names.get(id))), b, ...more);
  };
  // one group at a time; the group of the chosen ringtone is open first
  const groupOf = id => islamicOf(id)?.g || 'usual', inGroup = g => (g === 'usual' ? TONES : ISLAMIC.filter(id => groupOf(id) === g));
  const list = h('div.rg-list');
  const open = g => {
    for (const id of [...TONES, ...ISLAMIC]) rows.delete(id);
    list.replaceChildren(...inGroup(g).map((id, n) => row(id, String(n + 1)))); note.hidden = g === 'usual'; note.textContent = g === 'usual' ? '' : t('ring.g.d.' + g);
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.group === g)); paint();
  };
  const note = h('p.small.muted.rg-note', { hidden: true });
  const tabs = h('div.chips.rg-tabs', { role: 'group', 'aria-label': t('ring.groups') }, ['usual', ...GROUPS].map(g => h('button.chip', { type: 'button', 'data-group': g, onclick: () => open(g) }, t('ring.g.' + g), h('small', String(inGroup(g).length)))));
  const usual = () => { const i = list.querySelector(`input[value=${DEFAULT_TONE}]`); if (i) i.checked = true; };
  // own ones
  const mine = h('div.rg-list.rg-own', { hidden: true });
  const add = o => {
    names.set(o.id, o.name);
    const r = row(o.id, '♪', h('button.iconbtn.rg-del', { type: 'button', 'data-del': o.id, 'aria-label': t('ring.own.del', { n: o.name }), title: t('ring.own.del', { n: o.name }), onclick: async () => {
      if (!await confirmBox(t('ring.own.delq'), o.name, t('ring.own.delok'), t('ring.own.cancel'), true)) return;
      if (playing === o.id) stopTry();
      try { await dropOwn(o.id); } catch { return toast(t('ring.e.nosave'), true); }
      if (ringPrefs().id === o.id) { setRing({ id: DEFAULT_TONE }); usual(); }
      rows.delete(o.id); r.remove(); mine.hidden = !mine.children.length;
    } }, icon('trash')));
    mine.append(r); mine.hidden = false; paint(); return r;
  };
  const file = h('input', { type: 'file', accept: 'audio/*,video/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac', hidden: true, 'data-ring': 'file', 'aria-label': t('ring.own.add'), onchange: () => {
    const f = file.files[0]; file.value = ''; if (!f) return; stopTry();
    pieceSheet(f, o => { const r = add(o); r.querySelector('input').checked = true; pick(o.id); toast(t('ring.own.saved')); });
  } });
  const box = h('div.rg' + (p.on ? '' : '.off'), h('p.small.muted', { style: 'margin:0 0 4px' }, t('ring.d')), sw('on', t('ring.on'), t('ring.on.d')), 'vibrate' in navigator ? sw('vib', t('ring.vib')) : null,
    h('label.rg-vol', icon('sound', ''), h('b', t('ring.vol')), vol), h('b.rg-h', t('ring.pick')),
    h('div', { role: 'radiogroup', 'aria-label': t('ring.pick') },
      h('button.btn.gold.block.rg-add', { type: 'button', onclick: () => file.click() }, icon('upload'), t('ring.own.add')), file, h('p.small.muted.rg-note', t('ring.own.d')), mine, tabs, note, list), h('p.small.muted', t('ring.closed')));
  open(groupOf(p.id));
  listOwn().then(l => { l.forEach(add); if (isOwn(p.id) && !l.some(o => o.id === p.id)) usual(); });
  return box;
}
