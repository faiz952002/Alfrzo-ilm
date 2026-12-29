// The window of a running call (js/call.js): it can be made small, so that the Quran, a hadith or an article can be read
// during the call, and moved to the other side; and the screen of the phone does not go dark while a call runs.
import { t } from './i18n.js';
import './i18n.callmore.js';
import { h, icon } from './ui.js';

export function minButton(box) {
  const btn = h('button.iconbtn.call-min', { type: 'button' });
  const set = small => {
    box.toggleAttribute('data-mini', small); box.setAttribute('aria-modal', String(!small)); box.style.transform = '';
    btn.replaceChildren(icon(small ? 'grow' : 'shrink')); btn.dataset.min = small ? 'on' : 'off';
    const label = t(small ? 'call.max' : 'call.min'); btn.setAttribute('aria-label', label); btn.title = label;
  };
  btn.onclick = e => { e.stopPropagation(); set(!box.hasAttribute('data-mini')); };
  // small: a tap on the picture makes it big again; dragging moves it, on release it goes to the nearer side
  let at = null;
  box.addEventListener('pointerdown', e => { if (box.hasAttribute('data-mini') && !e.target.closest('button')) { at = { x: e.clientX, y: e.clientY, moved: false }; try { box.setPointerCapture(e.pointerId); } catch { /* fine */ } } });
  box.addEventListener('pointermove', e => { if (!at) return; const x = e.clientX - at.x, y = e.clientY - at.y; if (Math.hypot(x, y) > 8) at.moved = true; if (at.moved) box.style.transform = `translate(${x}px,${y}px)`; });
  const drop = e => {
    if (!at) return; const { moved } = at; at = null;
    if (!moved) { if (e.type === 'pointerup') set(false); return; }
    const r = box.getBoundingClientRect(); box.style.transform = '';
    box.dataset.side = r.left + r.width / 2 < innerWidth / 2 ? 'left' : 'right';
    box.style.setProperty('--call-b', Math.round(Math.max(76, Math.min(innerHeight - r.height - 70, innerHeight - r.bottom))) + 'px');
  };
  box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
  set(false);
  return { btn, small: () => set(true) };
}

// the screen stays on (where the browser can do that); it is asked for again when the page comes back to the front
export function keepAwake() {
  let lock = null, over = false;
  const ask = async () => {
    if (over || lock || document.hidden || !navigator.wakeLock) return;
    try { const l = await navigator.wakeLock.request('screen'); if (over) return void l.release().catch(() => {}); lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; }); } catch { /* battery saver: not allowed */ }
  };
  document.addEventListener('visibilitychange', ask); ask();
  return () => { over = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); lock = null; };
}
export const clock = s => `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
