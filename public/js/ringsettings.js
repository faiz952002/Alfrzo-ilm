// Settings -> Ringtone: on / off, vibration, volume and the 20 ringtones, each with a button to listen. Saved at once.
import './i18n.ring.js';
import { t } from './i18n.js';
import { h, icon } from './ui.js';
import { TONES } from './ringtones.js';
import { ringPrefs, setRing, stopTry, tryRing } from './ring.js';

export function ringSettings() {
  const p = ringPrefs(), rows = new Map(); let playing = '';
  const paint = () => { for (const [id, b] of rows) { b.replaceChildren(icon(id === playing ? 'x' : 'sound')); b.setAttribute('aria-label', id === playing ? t('ring.stop') : t('ring.play', { n: t('ring.n.' + id) })); b.closest('.rg-row').classList.toggle('on', id === playing); } };
  const play = id => { if (playing === id) return stopTry(); tryRing(id, () => { playing = ''; paint(); }); playing = id; paint(); };
  const sw = (key, title, desc) => { const i = h('input', { type: 'checkbox', checked: p[key], 'data-ring': key, onchange: () => { setRing({ [key]: i.checked }); if (key === 'on') box.classList.toggle('off', !i.checked); if (key === 'vib' && i.checked) try { navigator.vibrate?.(300); } catch { /* fine */ } } }); return h('label.switch', i, h('span', h('b', title), desc ? h('div.small.muted', desc) : null)); };
  const vol = h('input', { type: 'range', min: 10, max: 100, step: 5, value: Math.round(p.vol * 100), 'data-ring': 'vol', 'aria-label': t('ring.vol'), onchange: () => { setRing({ vol: vol.value / 100 }); const id = ringPrefs().id; playing = ''; play(id); } });
  const list = h('div.rg-list', { role: 'radiogroup', 'aria-label': t('ring.pick') }, TONES.map((id, n) => {
    const b = h('button.iconbtn.rg-play', { type: 'button', 'data-play': id, onclick: () => play(id) }); rows.set(id, b);
    return h('div.rg-row', h('label', h('input', { type: 'radio', name: 'ringtone', value: id, checked: id === p.id, onchange: () => { setRing({ id }); playing = ''; play(id); } }), h('span.rg-no', String(n + 1)), h('b', t('ring.n.' + id))), b);
  }));
  const box = h('div.rg' + (p.on ? '' : '.off'), h('p.small.muted', { style: 'margin:0 0 4px' }, t('ring.d')), sw('on', t('ring.on'), t('ring.on.d')), 'vibrate' in navigator ? sw('vib', t('ring.vib')) : null,
    h('label.rg-vol', icon('sound', ''), h('b', t('ring.vol')), vol), h('b.rg-h', t('ring.pick')), list, h('p.small.muted', t('ring.closed')));
  paint(); return box;
}
