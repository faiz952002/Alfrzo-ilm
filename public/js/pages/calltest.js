// Call test screen (/call-test): check the microphone and the speaker before a call, choose the devices, and switch
// on the "phone audio fix" when the other side cannot hear you. Everything stays on this device; nothing is uploaded.
import { t } from '../i18n.js';
import '../i18n.pages.js';
import { h, icon, toast, clear } from '../ui.js';
import { pageTitle } from '../components.js';
import { prefs, constraints, canPickSpeaker, routeToSpeaker } from '../audioprefs.js';

// one second of a 440 Hz tone as a WAV file (played through an <audio> element so the chosen speaker is used)
function toneUrl(seconds = 1, hz = 440) {
  const rate = 16000, n = rate * seconds, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const fade = Math.min(1, i / 800, (n - i) / 800); v.setInt16(44 + i * 2, Math.sin(2 * Math.PI * hz * i / rate) * 0.35 * fade * 32767, true); }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

export default async function callTest(view, ctx) {
  ctx.setTitle(t('ct.title'));
  const supported = !!navigator.mediaDevices?.getUserMedia;
  const status = h('div.notice.ct-status', { role: 'status' }, icon('info'), h('div', t('ct.start.d')));
  const setStatus = (kind, text) => { status.className = 'notice ct-status' + (kind ? ' ' + kind : ''); clear(status).append(icon(kind === 'bad' ? 'alert' : kind === 'ok' ? 'check' : 'info'), h('div', text)); };
  const bar = h('span.ct-bar', { style: 'display:block;height:100%;width:0;background:var(--em-600, #2e7d5b);border-radius:8px;transition:width .08s' });
  const meter = h('div.ct-meter', { role: 'meter', 'aria-label': t('ct.level'), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', style: 'height:16px;background:var(--line, #ddd);border-radius:8px;overflow:hidden;margin:8px 0' }, bar);
  const micSel = h('select', { id: 'ctmic', 'aria-label': t('ct.mic') }), spkSel = h('select', { id: 'ctspk', 'aria-label': t('ct.speaker') });
  const raw = h('input', { id: 'ctraw', type: 'checkbox' }); raw.checked = prefs.raw;
  const player = h('audio.ct-play', { controls: true, style: 'width:100%;margin-top:8px', hidden: true });
  const startBtn = h('button.btn.ct-start', { type: 'button' }, icon('sound'), t('ct.start'));
  const toneBtn = h('button.btn.ghost.ct-tone', { type: 'button' }, t('ct.tone'));
  const recBtn = h('button.btn.ghost.ct-rec', { type: 'button', disabled: true }, t('ct.rec'));
  let stream = null, actx = null, raf = 0, heard = false, recorder = null, tone = null;

  const stop = () => { cancelAnimationFrame(raf); stream?.getTracks().forEach(x => x.stop()); stream = null; actx?.close().catch(() => {}); actx = null; recorder?.state === 'recording' && recorder.stop(); };
  ctx.cleanup(() => { stop(); if (tone) URL.revokeObjectURL(tone); if (player.src) URL.revokeObjectURL(player.src); });

  async function listDevices() {
    const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const fill = (sel, kind, cur) => {
      clear(sel).append(h('option', { value: '' }, t('ct.default')));
      all.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default').forEach((d, i) => sel.append(h('option', { value: d.deviceId }, d.label || `${kind === 'audioinput' ? t('ct.mic') : t('ct.speaker')} ${i + 1}`)));
      sel.value = [...sel.options].some(o => o.value === cur) ? cur : '';
    };
    fill(micSel, 'audioinput', prefs.mic);
    if (canPickSpeaker()) fill(spkSel, 'audiooutput', prefs.speaker);
  }

  async function start() {
    stop(); heard = false;
    if (!supported) return setStatus('bad', t('ct.nosupport'));
    try { stream = await navigator.mediaDevices.getUserMedia(constraints()); }
    catch (e) {
      // a saved microphone that no longer exists: forget it and try the default once
      if (e?.name === 'OverconstrainedError' && prefs.mic) { prefs.mic = ''; return start(); }
      return setStatus('bad', e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? t('ct.denied') : e?.name === 'NotFoundError' ? t('ct.nomic') : t('ct.failed'));
    }
    if (!ctx.alive()) return stop();
    const mine = stream; await listDevices();
    if (stream !== mine) return;   // stopped or started again meanwhile: that start goes on
    const Ctx = window.AudioContext || window.webkitAudioContext;
    actx = new Ctx(); const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(stream).connect(an);
    const data = new Float32Array(an.fftSize);
    setStatus('', t('ct.speak'));
    const loop = () => {
      an.getFloatTimeDomainData(data);
      let sum = 0; for (const x of data) sum += x * x;
      const lvl = Math.min(100, Math.round(Math.sqrt(sum / data.length) * 400));
      bar.style.width = lvl + '%'; meter.setAttribute('aria-valuenow', String(lvl));
      if (lvl >= 8 && !heard) { heard = true; setStatus('ok', t('ct.heard')); }
      raf = requestAnimationFrame(loop);
    };
    loop();
    recBtn.disabled = typeof MediaRecorder === 'undefined';
    clear(startBtn).append(icon('sound'), t('ct.restart'));
  }

  startBtn.onclick = start;
  micSel.onchange = () => { prefs.mic = micSel.value; toast(t('ct.saved')); if (stream) start(); };
  spkSel.onchange = () => { prefs.speaker = spkSel.value; toast(t('ct.saved')); routeToSpeaker(player); };
  raw.onchange = () => { prefs.raw = raw.checked; toast(t('ct.saved')); if (stream) start(); };
  toneBtn.onclick = async () => {
    tone ||= toneUrl();
    const a = new Audio(tone); await routeToSpeaker(a);
    a.play().then(() => setStatus('', t('ct.tone.q'))).catch(() => setStatus('bad', t('ct.failed')));
  };
  recBtn.onclick = () => {
    if (!stream) return;
    const chunks = []; recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      if (!ctx.alive()) return;
      if (player.src) URL.revokeObjectURL(player.src);
      player.src = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })); player.hidden = false;
      await routeToSpeaker(player); player.play().catch(() => {});
      recBtn.disabled = false; clear(recBtn).append(t('ct.rec')); setStatus('', t('ct.rec.q'));
    };
    recorder.start(); recBtn.disabled = true; clear(recBtn).append(t('ct.recording'));
    setTimeout(() => recorder?.state === 'recording' && recorder.stop(), 5000);
  };

  view.append(pageTitle(t('ct.title')),
    h('section.card', h('h3', '1. ', t('ct.mic')), h('p.small.muted', t('ct.mic.d')), startBtn, meter, status,
      h('label.f', { for: 'ctmic' }, t('ct.mic.pick')), micSel,
      h('div.row', { style: 'gap:8px;margin-top:10px;flex-wrap:wrap' }, recBtn), player),
    h('section.card', h('h3', '2. ', t('ct.speaker')), h('p.small.muted', t('ct.speaker.d')), toneBtn,
      canPickSpeaker() ? [h('label.f', { for: 'ctspk' }, t('ct.speaker.pick')), spkSel] : h('p.small.muted', t('ct.speaker.na'))),
    h('section.card', h('h3', '3. ', t('ct.fix')), h('label.row', { for: 'ctraw', style: 'gap:10px;align-items:flex-start' }, raw, h('span', h('b', t('ct.fix.l')), h('br'), h('span.small.muted', t('ct.fix.d'))))),
    h('section.card', h('h3', t('ct.tips')), h('ul.small', ['ct.tip1', 'ct.tip2', 'ct.tip3', 'ct.tip4'].map(k => h('li', t(k))))));
  micSel.append(h('option', { value: '' }, t('ct.default')));
  spkSel.append(h('option', { value: '' }, t('ct.default')));
  listDevices();   // labels appear only after the microphone was allowed once
  if (!supported) setStatus('bad', t('ct.nosupport'));
}
