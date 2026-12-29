// In-app calls with LiveKit (docs/CALLING_PLAN.md section 5). Active ONLY when the server reports
// FEATURES.calls_provider === 'livekit'; otherwise nothing here runs and the existing Jitsi link stays as today.
// * The database decides everything (call_start / call_answer / call_join / call_hangup ...); the server signs a
//   120-second LiveKit token for one room after call_join (POST /api/v1/calls/token).
// * Group calls are VOICE ONLY: the camera is never requested and there are no camera controls.
// * One call at a time. Every exit disconnects the room, stops every local track and removes timers and listeners.
import './i18n.ring.js';
import { askWhen, mayAsk, readyToRing, startRing, stopRing } from './ring.js';
import { S, errMsg } from './store.js';
import { captureOptions, prefs, routeToSpeaker } from './audioprefs.js';
import { t, addStrings } from './i18n.js';
import { h, icon, toast } from './ui.js';
import './i18n.callnow.js';
import { clock, keepAwake, minButton } from './callwin.js';
import { callChat } from './callchat.js';
import { askNote } from './callnotes.js';

addStrings({
  'call.voice': 'वॉइस कॉल', 'call.video': 'वीडियो कॉल', 'call.calling': 'कॉल की जा रही है…', 'call.incoming': 'आने वाली कॉल',
  'call.incoming.group': 'ग्रुप सेशन की कॉल', 'call.accept': 'उठाएँ', 'call.decline': 'मना करें', 'call.connecting': 'जुड़ रहे हैं…',
  'call.active': 'कॉल चल रही है', 'call.reconnecting': 'दोबारा जुड़ रहे हैं…', 'call.ended': 'कॉल ख़त्म', 'call.mute': 'म्यूट',
  'call.unmute': 'आवाज़ चालू', 'call.cam.on': 'कैमरा चालू', 'call.cam.off': 'कैमरा बंद', 'call.leave': 'कॉल छोड़ें',
  'call.endall': 'सबके लिए ख़त्म करें', 'call.remove': 'हटाएँ', 'call.people': 'लोग', 'call.voiceonly': 'ग्रुप कॉल सिर्फ़ आवाज़ में होती हैं',
  'call.err.mic': 'माइक्रोफ़ोन की अनुमति नहीं मिली', 'call.err.busy': 'वह व्यक्ति अभी दूसरी कॉल पर है', 'call.err.off': 'कॉल अभी उपलब्ध नहीं',
  'call.err.notallowed': 'यह कॉल अभी संभव नहीं', 'call.tapsound': 'आवाज़ चालू करने के लिए यहाँ टैप करें', 'call.err.window': 'यह कॉल अभी नहीं हो सकती। कॉल शुरू होने से 10 मिनट पहले खुलती है और बुक किए समय के 15 मिनट बाद बंद हो जाती है।', 'call.err.full': 'सेशन भरा हुआ है', 'call.declined': 'कॉल मना कर दी गई', 'call.missed': 'कॉल का जवाब नहीं मिला',
  'call.mic.on': 'आपका माइक चालू है', 'call.mic.off': 'आपका माइक बंद है (म्यूट)', 'call.mic.paused': 'फ़ोन ने माइक रोक दिया है - दोबारा चालू करने के लिए "आवाज़ चालू" दबाएँ',
  'call.other.muted': 'दूसरे व्यक्ति ने अपना माइक बंद किया है', 'call.err.mic.denied': 'माइक की अनुमति नहीं मिली। पता-बार में ताले पर टैप करके माइक की अनुमति दें, फिर दोबारा कॉल करें।',
  'call.err.mic.none': 'इस डिवाइस पर माइक नहीं मिला।', 'call.err.mic.busy': 'माइक कोई दूसरा ऐप इस्तेमाल कर रहा है। उसे बंद करके दोबारा कोशिश करें।',
  'call.err.mic.toggle': 'माइक बदल नहीं सका', 'call.err.cam': 'कैमरा शुरू नहीं हो सका - कॉल आवाज़ के साथ चलती रहेगी', 'call.test': 'माइक/स्पीकर जाँचें',
  'call.anon': 'गुमनाम', 'call.you': 'आप', 'call.fallback': 'बाहरी कॉल खोलें', 'call.fallback.d': 'ऐप के अंदर कॉल नहीं जुड़ पाई। इस बुकिंग का बाहरी कॉल रूम खोल सकते हैं।', 'calls.title': 'कॉल और ग्रुप सेशन',
}, {
  'call.voice': 'Voice call', 'call.video': 'Video call', 'call.calling': 'Calling…', 'call.incoming': 'Incoming call',
  'call.incoming.group': 'Group session call', 'call.accept': 'Accept', 'call.decline': 'Decline', 'call.connecting': 'Connecting…',
  'call.active': 'In call', 'call.reconnecting': 'Reconnecting…', 'call.ended': 'Call ended', 'call.mute': 'Mute',
  'call.unmute': 'Unmute', 'call.cam.on': 'Camera on', 'call.cam.off': 'Camera off', 'call.leave': 'Leave',
  'call.endall': 'End for everyone', 'call.remove': 'Remove', 'call.people': 'People', 'call.voiceonly': 'Group calls are voice only',
  'call.err.mic': 'Microphone permission was not given', 'call.err.busy': 'That person is on another call', 'call.err.off': 'Calls are not available right now',
  'call.err.notallowed': 'This call is not possible right now', 'call.tapsound': 'Tap here to turn on the sound', 'call.err.window': 'This call is not possible now. Calls open 10 minutes before the start and close 15 minutes after the booked time.', 'call.err.full': 'The session is full', 'call.declined': 'The call was declined', 'call.missed': 'No answer',
  'call.mic.on': 'Your microphone is on', 'call.mic.off': 'Your microphone is off (muted)', 'call.mic.paused': 'The phone paused your microphone - press "Unmute" to turn it on again',
  'call.other.muted': 'The other person has turned off their microphone', 'call.err.mic.denied': 'Microphone access was not allowed. Tap the lock icon in the address bar, allow the microphone, then call again.',
  'call.err.mic.none': 'No microphone was found on this device.', 'call.err.mic.busy': 'Another app is using the microphone. Close it and try again.',
  'call.err.mic.toggle': 'The microphone could not be changed', 'call.err.cam': 'The camera could not start - the call continues with voice', 'call.test': 'Test mic/speaker',
  'call.anon': 'Anonymous', 'call.you': 'You', 'call.fallback': 'Open external call', 'call.fallback.d': 'The in-app call could not connect. You can open this booking\'s external call room instead.', 'calls.title': 'Calls and group sessions',
});

const LIB = '/vendor/livekit-client-2.24.1.umd.js';
export const callsOn = () => S.cfg?.FEATURES?.calls_provider === 'livekit' && !!S.cfg?.LIVEKIT_URL;

let lib = null;
function loadLib() {
  if (window.LivekitClient) return Promise.resolve(window.LivekitClient);
  return lib ??= new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = LIB; s.async = true;
    s.onload = () => (window.LivekitClient ? resolve(window.LivekitClient) : reject(new Error('lib')));
    s.onerror = () => { lib = null; reject(new Error('lib')); };
    document.head.append(s);
  });
}
export async function api(path, body) {
  const r = await fetch('/api/v1/calls/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.sb.getToken() }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch { /* empty */ }
  if (!r.ok) throw Object.assign(new Error(j.error || 'error'), { status: r.status });
  return j;
}
// what went wrong with the microphone (names from getUserMedia; LiveKit passes them through)
const mediaErr = e => {
  const n = `${e?.name || ''} ${e?.message || ''}`;
  return /NotAllowed|Permission|SecurityError/i.test(n) ? 'denied' : /NotFound|DevicesNotFound|OverconstrainedError/i.test(n) ? 'none' : /NotReadable|TrackStart|AbortError|in use/i.test(n) ? 'busy' : '';
};
const micErrText = e => { const k = mediaErr(e); return k ? t('call.err.mic.' + k) : null; };
const errText = e => (e?.status === 409 ? t('call.err.full') : e?.status === 503 ? t('call.err.off') : /BUSY/.test(e?.message || '') ? t('call.err.busy') : t('call.err.notallowed'));

// ---------------------------------------------------------------- one active call ---------------------------
let cur = null;   // { id, room, overlay, timers: [], mic, cam, group, host, cameraAllowed, ended }

function overlay() {
  const status = h('div.small.muted', { 'aria-live': 'polite' });
  const micState = h('div.small.call-mic', { 'aria-live': 'polite', style: 'margin-top:4px;font-weight:600' });
  const remoteState = h('div.small.muted.call-remote', { 'aria-live': 'polite' });
  const people = h('ul.small', { style: 'list-style:none;padding:0;margin:8px 0' });
  const media = h('div', { style: 'display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr))' });
  const camState = h('div.small.muted.call-cam', { 'aria-live': 'polite', style: 'margin-top:4px' });
  const controls = h('div.row', { style: 'flex-wrap:wrap;gap:8px;justify-content:center' });
  const title = h('h3', { style: 'margin:0 0 4px' });
  const net = h('div.small.call-net', { role: 'status' }), time = h('span.call-time', { 'aria-hidden': 'true' });
  const box = h('div.card.call-box', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('call.active'), 'data-side': 'right' });
  const win = minButton(box);   // small: read the Quran, a hadith or an article while the call goes on (callwin.js)
  box.append(h('div.call-head', h('div.grow', title, h('div.call-line', status, time)), win.btn), net, micState, remoteState, media, camState, h('div.small.call-who', { style: 'margin-top:6px' }, t('call.people')), people, controls);
  document.body.append(box);
  return { box, title, status, micState, remoteState, people, media, camState, controls, net, time, win };
}
function setStatus(text) { if (cur?.ui) cur.ui.status.textContent = text; }
function every(ms, fn) { const id = setInterval(fn, ms); cur.timers.push(id); }

async function cleanup(statusText) {
  if (!cur) return;
  const c = cur; cur = null; c.ended = true;
  for (const id of c.timers) clearInterval(id);
  c.awake?.(); c.chat?.stop();
  try { c.room?.removeAllListeners?.(); } catch { /* ignore */ }
  try { await c.room?.disconnect?.(true); } catch { /* ignore */ }
  try { c.room?.localParticipant?.trackPublications?.forEach?.(p => p.track?.stop?.()); } catch { /* ignore */ }
  try { c.room?.remoteParticipants?.forEach?.(rp => rp.trackPublications?.forEach?.(p => p.track?.detach?.())); } catch { /* ignore */ }
  c.ui?.media?.querySelectorAll('audio,video').forEach(el => { try { el.pause?.(); el.srcObject = null; } catch { /* ignore */ } el.remove(); });
  if (statusText) toast(statusText);
  c.ui?.box.remove();
  // the scholar may write what was said (callnotes.js); not when the page itself is going away
  if (statusText && c.since && c.consultation && !c.group) askNote(c.consultation).catch(() => {});
}

// The microphone / camera state shown is ALWAYS read back from LiveKit (never only our own guess), so the screen can
// never say "on" while the track is really off - or the other way round. The microphone is never touched by the camera.
const real = (v, fallback) => (typeof v === 'boolean' ? v : !!fallback);
const micIsOn = c => real(c.room?.localParticipant?.isMicrophoneEnabled, c.mic);
const camIsOn = c => real(c.room?.localParticipant?.isCameraEnabled, c.cam);
function syncMedia() {
  const c = cur; if (!c?.ui) return;
  // while a room is still being set up, c.mic / c.cam are what we WANT (the camera is not published yet): reading
  // them back then would switch the camera of a video call off before it started
  // c.wantMic / c.wantCam are the person's own choice (only the buttons change them) and decide what a rejoin
  // publishes: when the connection is lost LiveKit unpublishes our tracks, which is NOT the person muting
  // (reading that back once made a rejoin start with the microphone off - found with a real LiveKit server)
  const st = c.room?.state;
  if (c.ready && (st === undefined || st === 'connected')) { c.mic = micIsOn(c); c.cam = camIsOn(c); }
  c.ui.micState.textContent = c.mic ? t('call.mic.on') : c.micPaused ? t('call.mic.paused') : t('call.mic.off');
  c.ui.micState.dataset.mic = c.mic ? 'on' : 'off';
  netInfo(c);
  camInfo(c);
  renderControls();
}
// a tap anywhere in the call is a user gesture: use it to start sound that the browser blocked (autoplay rule)
const unlockAudio = c => { if (c?.room && c.room.canPlaybackAudio === false) c.room.startAudio?.().catch?.(() => {}); };
async function toggleMic(c) {
  if (c.micBusy) return;
  c.micBusy = true; unlockAudio(c);
  const want = !(c.ready ? micIsOn(c) : c.mic);
  try {
    if (c.room?.localParticipant) await c.room.localParticipant.setMicrophoneEnabled(want, want ? captureOptions() : undefined);
    else c.mic = want;   // not connected yet: applied when the room opens
    c.wantMic = want;
    if (want) c.micPaused = false;
  } catch (e) { toast(micErrText(e) || t('call.err.mic.toggle'), true); }
  c.micBusy = false;
  if (cur === c) syncMedia();
}
async function toggleCam(c) {
  if (c.camBusy) return;
  c.camBusy = true; unlockAudio(c);
  const want = !(c.ready ? camIsOn(c) : c.cam);
  try { if (c.room?.localParticipant) await (want ? cameraOn(c, c.room) : c.room.localParticipant.setCameraEnabled(false)); else c.cam = want; c.wantCam = want; c.camErr = ''; if (want) cameraReady(c); }
  catch (e) { c.camErr = mediaErr(e) || 'other'; toast(t('call.err.cam'), true); }   // only the camera failed: the microphone stays exactly as it was
  c.camBusy = false;
  if (cur === c) syncMedia();
}
// Which camera (one-to-one video only). A phone has a front and a back camera (facingMode). A computer's cameras have no
// side - facingMode changes nothing there - so they are used one after the other by their EXACT id (a plain deviceId is
// only a wish that the browser may ignore). Windows can offer the person's phone as a camera ("... (Windows Virtual
// Camera)") and makes it the first one: until the phone sends a picture it shows a dark screen with a phone sign (seen
// live, 2026-12-23). So on a computer a real camera is taken instead, unless the person chose the other with the button.
const onPhone = () => !!navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const VIRTUAL_CAM = /virtual|phone link|connected camera/i;
const camTrack = c => c.room?.localParticipant?.getTrackPublication?.(window.LivekitClient?.Track?.Source?.Camera)?.videoTrack;
const camNow = c => { const m = camTrack(c)?.mediaStreamTrack; return { id: m?.getSettings?.().deviceId || '', label: m?.label || '' }; };
async function listCams(c) {
  let d = []; try { d = await navigator.mediaDevices.enumerateDevices(); } catch { /* not available */ }
  c.cams = d.filter(x => x.kind === 'videoinput'); c.multiCam = c.cams.length > 1;
}
async function cameraOn(c, room) {
  const on = o => room.localParticipant.setCameraEnabled(true, o);
  try { return await on(c.facing ? { facingMode: c.facing } : prefs.cam && !onPhone() ? { deviceId: { exact: prefs.cam } } : undefined); }
  catch (e) {
    if (mediaErr(e) === 'denied') throw e;
    // a computer whose first camera cannot start (unplugged, in use, or the linked phone is away): the others, real ones first
    await listCams(c);
    const others = onPhone() ? [] : c.cams.filter(d => d.deviceId).sort((a, b) => VIRTUAL_CAM.test(a.label) - VIRTUAL_CAM.test(b.label));
    for (const d of others) { if (cur !== c || c.room !== room) throw e; try { return await on({ deviceId: { exact: d.deviceId } }); } catch { /* the next one */ } }
    // a camera that another page or app has only just closed needs a moment
    await new Promise(r => setTimeout(r, 1200));
    if (cur !== c || c.room !== room) throw e;
    return on(undefined);
  }
}
// restarts only the camera track with one exact camera; if that one cannot start, the camera used before comes back
async function useCam(c, id) {
  const tr = camTrack(c), before = camNow(c).id, size = window.LivekitClient?.VideoPresets?.h720?.resolution;
  if (!tr?.restartTrack) throw new Error('no camera track');
  const go = x => tr.restartTrack({ deviceId: { exact: x }, ...(size ? { resolution: size } : {}) });
  try { await go(id); } catch (e) { if (before) await go(before).catch(() => {}); throw e; }
}
async function cameraReady(c) {
  await listCams(c);
  if (cur !== c) return;
  if (!onPhone() && !prefs.cam && VIRTUAL_CAM.test(camNow(c).label) && !c.flipBusy) {
    const real = c.cams.find(d => d.deviceId && d.label && !VIRTUAL_CAM.test(d.label));
    if (real) { c.flipBusy = true; try { await useCam(c, real.deviceId); } catch { /* in use: the first camera stays */ } c.flipBusy = false; }
  }
  if (cur === c) syncMedia();
}
// under the pictures: which camera is ours (computers); why ours is off (it stays there - a toast is gone before it is
// read); and that no picture comes from the other side
function camInfo(c) {
  const name = c.cam && !c.group && !onPhone() ? camNow(c).label : '';
  const other = [...(c.room?.remoteParticipants?.values?.() || [])][0];
  if (!other) c.otherAt = 0; else c.otherAt ||= Date.now();   // their camera gets a few seconds to start
  const pub = other?.getTrackPublication?.(window.LivekitClient?.Track?.Source?.Camera);
  const none = other && c.cameraAllowed && !c.group && (!pub || pub.isMuted) && Date.now() - c.otherAt > 6000;
  const off = c.ready && c.cameraAllowed && !c.group && !c.cam && t(c.camErr ? 'call.cam.err.' + c.camErr : 'call.cam.isoff') + (c.camErr === 'busy' && onPhone() ? ' ' + t('call.cam.err.linked') : '');
  const lines = [screenOn(c) && t('call.screen.mine'), off, name && t('call.cam.name', { name }), name && VIRTUAL_CAM.test(name) && t('call.cam.virtual'), none && t('call.other.nocam')].filter(Boolean);
  const text = lines.join('\n');
  if (c.ui.camState.dataset.text !== text) { c.ui.camState.dataset.text = text; c.ui.camState.replaceChildren(...lines.map(x => h('div', x === off ? { style: 'color:var(--ink);font-weight:600' } : {}, x))); }
}
async function flipCam(c) {
  if (c.flipBusy) return;
  c.flipBusy = true; unlockAudio(c);
  const next = c.facing === 'environment' ? 'user' : 'environment';
  try {
    const tr = camTrack(c);
    if (!tr?.restartTrack) throw new Error('no camera track');
    if (!onPhone()) await listCams(c);   // one may have been plugged in during the call
    const list = onPhone() ? [] : c.cams.filter(d => d.deviceId);
    if (list.length > 1) {
      const at = list.findIndex(d => d.deviceId === camNow(c).id);
      let ok = false;
      for (let k = 1; k <= list.length && !ok; k++) {
        const d = list[(at + k) % list.length]; if (at >= 0 && k === list.length) break;
        try { await useCam(c, d.deviceId); prefs.cam = d.deviceId; ok = true; } catch { /* in use by another app: the next one */ }
      }
      if (!ok) throw new Error('no other camera');
    } else {
      await tr.restartTrack({ facingMode: next });
      c.facing = next;
    }
    c.ui?.media?.querySelectorAll('[data-self]').forEach(el => { el.style.transform = c.facing === 'environment' ? 'none' : 'scaleX(-1)'; });
  } catch { toast(t('call.err.flip'), true); }
  c.flipBusy = false;
  if (cur === c) syncMedia();
}
// the computer's screen (one-to-one video calls only, like the camera: the server's token decides). It ends with the button
// here or with the browser's own "stop sharing"; the state shown is read back from LiveKit
const screenOn = c => !!c.room?.localParticipant?.isScreenShareEnabled;
const canScreen = c => c.ready && c.cameraAllowed && !c.group && !onPhone() && !!navigator.mediaDevices?.getDisplayMedia;
async function toggleScreen(c) {
  if (c.screenBusy) return;
  c.screenBusy = true; unlockAudio(c);
  try { await c.room.localParticipant.setScreenShareEnabled(!screenOn(c), { audio: true }); }
  catch (e) { if (!/NotAllowed|AbortError/i.test(`${e?.name || ''} ${e?.message || ''}`)) toast(t('call.err.screen'), true); }   // the person closed the browser's window: nothing to say
  c.screenBusy = false;
  if (cur === c) syncMedia();
}
// whose connection is weak (LiveKit measures it for both sides), so that nobody blames the other person's phone
function netInfo(c) {
  const bad = q => q === 'poor' || q === 'lost', text = bad(c.netMe) ? t('call.net.me') : bad(c.netOther) ? t('call.net.other') : '';
  if (c.ui.net.textContent !== text) c.ui.net.textContent = text;
  c.ui.net.dataset.net = bad(c.netMe) ? 'me' : bad(c.netOther) ? 'other' : '';
}
function openChat(c) {
  if (c.chat || c.group || !c.consultation) return;
  c.chat = callChat(c.consultation, { changed: () => { if (cur === c) renderControls(); }, small: () => c.ui.win.small() });
  c.ui.controls.before(c.chat.panel);
}
function renderControls() {
  const c = cur; if (!c) return;
  const btn = (label, ic, fn, cls = '', extra = {}) => h('button.btn.sm' + cls, { type: 'button', onclick: fn, ...extra }, icon(ic), label);
  // replaceChildren() turns null into the text "null" - only real elements go in (bug seen live, 2026-12-03)
  c.ui.controls.replaceChildren(...[
    // the button says what it DOES; the icon shows the CURRENT state (microphone, crossed out when off)
    btn(c.mic ? t('call.mute') : t('call.unmute'), c.mic ? 'mic' : 'micoff', () => toggleMic(c), c.mic ? '.ghost' : '.danger',
      { 'aria-pressed': String(!c.mic), 'data-mic': c.mic ? 'on' : 'off' }),
    // camera control ONLY for an allowed one-to-one video call; never in a group
    c.cameraAllowed && !c.group ? btn(c.cam ? t('call.cam.off') : t('call.cam.on'), c.cam ? 'video' : 'videooff', () => toggleCam(c), '.ghost', { 'data-cam': c.cam ? 'on' : 'off' }) : null,
    c.cameraAllowed && !c.group && c.cam && c.multiCam ? btn(t('call.flip'), 'flip', () => flipCam(c), '.ghost', { 'data-flip': c.facing || 'user', 'aria-label': t('call.flip') }) : null,
    canScreen(c) ? btn(t(screenOn(c) ? 'call.screen.off' : 'call.screen.on'), 'screen', () => toggleScreen(c), screenOn(c) ? '' : '.ghost', { 'data-screen': screenOn(c) ? 'on' : 'off' }) : null,
    c.chat?.ready() ? btn(t(c.chat.isOpen() ? 'call.chat.close' : 'call.chat') + (c.chat.unread() ? ` (${c.chat.unread()})` : ''), 'chat', () => c.chat.toggle(), c.chat.unread() ? '' : '.ghost', { 'data-chat': c.chat.isOpen() ? 'open' : 'shut', 'aria-expanded': String(c.chat.isOpen()) }) : null,
    c.group ? h('span.small.muted', t('call.voiceonly')) : null,
    c.group && c.host ? btn(t('call.endall'), 'x', async () => { try { await api('end', { call_id: c.id }); } catch (e) { toast(errText(e), true); } cleanup(t('call.ended')); }, '.danger') : null,
    btn(t('call.leave'), 'phone', async () => { try { await S.sb.rpc('call_hangup', { p_call: c.id }); } catch { /* ignore */ } cleanup(t('call.ended')); }, '', { 'data-leave': '' }),
  ].filter(Boolean));
}

async function refreshState() {
  const c = cur; if (!c) return;
  const r = await S.sb.rpc('call_state', { p_call: c.id });
  if (!cur || cur !== c) return;
  const st = r.data;
  if (!st) return;
  if (['ended', 'missed', 'declined', 'cancelled'].includes(st.status)) {
    return cleanup(st.status === 'declined' ? t('call.declined') : st.status === 'missed' ? t('call.missed') : t('call.ended'));
  }
  c.host = !!st.i_am_host;
  c.ui.people.replaceChildren(...(st.people || []).map(p => h('li.row', { style: 'justify-content:space-between' },
    h('span', p.me ? t('call.you') : (p.name || t('call.anon')), ' · ', h('span.muted', p.status)),
    c.group && c.host && !p.me && !p.host && (p.status === 'joined' || p.status === 'ringing')
      ? h('button.btn.ghost.sm', { type: 'button', onclick: async () => { try { await api('remove', { call_id: c.id, participant: p.id }); refreshState(); } catch (e) { toast(errText(e), true); } } }, t('call.remove')) : null)));
  if (st.status === 'active' && c.room) {
    setStatus(t('call.active'));
    if (!c.since) { const s = (Date.now() - new Date(st.started_at)) / 1000; c.since = s > 0 && s < 6 * 3600 ? Date.now() - s * 1000 : Date.now(); }   // (a phone's clock can be wrong)
    c.consultation ||= st.consultation_id || null;   // 030: the scholar's side learns it here
    openChat(c);
  }
  syncMedia();
}

// a LiveKit room for call c with token tok: media handlers, connect, microphone (+ camera only for an allowed 1:1 video
// call). Used for the first connection and for every rejoin (each with a NEW token - see rejoin()).
// Audio for a SPEECH call: LiveKit 2.24 defaults to voiceIsolation:true and the 'music' preset. Voice isolation is
// switched off (the browser's own default; echo cancellation, noise suppression and gain control stay on) and the
// speech preset is used. A choice saved on /call-test (microphone, "phone audio fix") is used for every capture.
function roomOptions(LK) {
  const cap = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: false, ...(captureOptions() || {}) };
  return { adaptiveStream: true, dynacast: true, audioCaptureDefaults: cap,
    publishDefaults: { ...(LK.AudioPresets?.speech ? { audioPreset: LK.AudioPresets.speech } : {}), dtx: true, red: true },
    ...(prefs.speaker ? { audioOutput: { deviceId: prefs.speaker } } : {}) };
}
async function openRoom(c, LK, tok) {
  const room = new LK.Room(roomOptions(LK));
  c.room = room; c.ready = false;
  const E = LK.RoomEvent, mine = () => cur === c && c.room === room;
  room.on(E.TrackSubscribed, (track, pub, participant) => {
    if (!mine()) return;
    // one element per track: a track that is subscribed again (after a short reconnect) reuses its element
    const el = track.attachedElements?.[0] || track.attach();
    if (track.kind === 'audio') { el.autoplay = true; routeToSpeaker(el); if (!el.isConnected) c.ui.media.append(el); }
    else if (track.kind === 'video' && !c.group) { el.playsInline = true; el.muted = true; el.style.width = '100%'; if (pub?.source === LK.Track?.Source?.ScreenShare) el.dataset.shared = '1'; if (!el.isConnected) c.ui.media.append(el); }
    else track.detach();
    if (track.kind === 'audio') remoteMuted(c, participant);
  });
  room.on(E.TrackUnsubscribed, track => { track.detach().forEach(el => el.remove()); });
  // the other side's microphone state (so "I hear nothing" can be told apart from "they muted")
  room.on(E.TrackMuted, (pub, participant) => {
    if (!mine()) return;
    if (participant === room.localParticipant) { if (pub.source === LK.Track?.Source?.Microphone && !c.micBusy) c.micPaused = true; syncMedia(); }
    else { remoteMuted(c, participant); showOther(pub, false); syncMedia(); }
  });
  room.on(E.TrackUnmuted, (pub, participant) => {
    if (!mine()) return;
    if (participant === room.localParticipant) { c.micPaused = false; syncMedia(); } else { remoteMuted(c, participant); showOther(pub, true); syncMedia(); }
  });
  room.on(E.ConnectionQualityChanged, (q, participant) => { if (!mine()) return; if (participant === room.localParticipant) c.netMe = q; else c.netOther = q; netInfo(c); });
  // our OWN camera: without this the person never sees their own picture (only the other side's was shown)
  const camSrc = LK.Track?.Source?.Camera;
  room.on(E.LocalTrackPublished, pub => {
    if (!mine()) return;
    if (pub?.source === camSrc && pub.track) showSelf(c, pub.track);
    syncMedia();
  });
  room.on(E.LocalTrackUnpublished, pub => {
    if (!mine()) return;
    if (pub?.source === camSrc) hideSelf(c);
    syncMedia();
  });
  // a browser that blocks sound until the person taps (autoplay rule, mostly phones): one button turns the sound on
  room.on(E.AudioPlaybackStatusChanged, () => {
    if (!mine()) return;
    c.ui.media.querySelector('.call-sound')?.remove();
    if (!room.canPlaybackAudio) c.ui.media.prepend(h('button.btn.block.call-sound', { type: 'button', onclick: async e => { try { await room.startAudio(); } catch { /* ignore */ } e.target.remove(); } }, t('call.tapsound')));
  });
  room.on(E.Reconnecting, () => { if (c.room === room) setStatus(t('call.reconnecting')); });   // short network loss: the library resumes
  room.on(E.Reconnected, () => { if (c.room === room) { setStatus(t('call.active')); syncMedia(); } });
  room.on(E.Disconnected, () => { if (cur === c && c.room === room) rejoin(c, LK); });
  if (!c.unlockBound) { c.unlockBound = true; c.ui.box.addEventListener('click', () => unlockAudio(c)); }   // once per call, not per rejoin
  await room.connect(tok.url, tok.token);
  // the microphone FIRST and on its own: a failure here is a microphone problem and is reported as one
  c.mic = c.wantMic; c.cam = c.wantCam && c.cameraAllowed && !c.group;
  if (c.wantMic) await room.localParticipant.setMicrophoneEnabled(true, captureOptions());
  // the camera only for an allowed 1:1 video call, and never at the cost of the voice: if it fails the call goes on
  if (c.cam) {
    try { await cameraOn(c, room); c.camErr = ''; cameraReady(c); } catch (e) { c.cam = c.wantCam = false; c.camErr = mediaErr(e) || 'other'; toast(t('call.err.cam'), true); }
  }
  c.ready = true;
  unlockAudio(c);   // still close to the tap that started or accepted the call
  syncMedia();
}
// own camera preview: a muted <video> in the same grid as the other side; mirrored for the front camera
function showSelf(c, track) {
  if (!c?.ui) return;
  hideSelf(c);
  const el = track.attach();
  el.dataset.self = '1';
  el.muted = true; el.playsInline = true; el.autoplay = true;
  el.style.width = '100%';
  el.style.transform = c.facing === 'environment' ? 'none' : 'scaleX(-1)';
  c.ui.media.prepend(el);
}
function hideSelf(c) {
  c?.ui?.media?.querySelectorAll('[data-self]').forEach(el => { try { el.srcObject = null; } catch { /* ignore */ } el.remove(); });
}
// the other side switched the camera off: their last picture would stay as a frozen or black box
const showOther = (pub, on) => { if (pub?.kind === 'video') pub.track?.attachedElements?.forEach?.(el => { el.style.display = on ? '' : 'none'; }); };
function remoteMuted(c, participant) {
  if (!c?.ui || !participant) return;
  const pub = participant.getTrackPublication?.(window.LivekitClient?.Track?.Source?.Microphone) ||
    [...(participant.audioTrackPublications?.values?.() || [])][0];
  c.ui.remoteState.textContent = pub && pub.isMuted ? t('call.other.muted') : '';
}

// The room was lost for good (not a short reconnect, and not because we left: cleanup() clears `cur` first).
// Ask the server for a NEW token - it runs call_join again, so the database re-checks everything (ended, removed,
// suspended, refunded, deadline). At most MAX_REJOINS times per call; any refusal ends the call on this device.
const MAX_REJOINS = 3;
async function rejoin(c, LK) {
  if (c.rejoining) return;
  if ((c.rejoins = (c.rejoins || 0) + 1) > MAX_REJOINS) return cleanup(t('call.ended'));
  c.rejoining = true; setStatus(t('call.reconnecting'));
  const old = c.room;
  try { old?.removeAllListeners?.(); } catch { /* ignore */ }
  try { old?.localParticipant?.trackPublications?.forEach?.(p => p.track?.stop?.()); } catch { /* ignore */ }
  try { old?.remoteParticipants?.forEach?.(rp => rp.trackPublications?.forEach?.(p => p.track?.detach?.())); } catch { /* ignore */ }
  c.ui?.media?.querySelectorAll('audio,video').forEach(el => { try { el.srcObject = null; } catch { /* ignore */ } el.remove(); });
  let tok;
  try { tok = await api('token', { call_id: c.id }); }
  catch (e) { c.rejoining = false; if (cur === c) cleanup(e?.status === 403 || e?.status === 409 ? t('call.ended') : t('call.err.off')); return; }
  if (cur !== c) return;
  c.cameraAllowed = !!tok.camera_allowed && !c.group && !tok.group;
  if (!c.cameraAllowed) c.cam = c.wantCam = false;
  try { await openRoom(c, LK, tok); c.rejoining = false; if (cur === c) { setStatus(t('call.active')); syncMedia(); } }
  catch { c.rejoining = false; if (cur === c) cleanup(t('call.err.off')); }
}

// connect to the LiveKit room of call `id` (the database already allowed it: call_join inside /token)
async function connect(id, { title, fallback = null, accepted = false, consultation = null }) {
  stopRing();
  if (cur) await cleanup();
  // LiveKit itself failed (not a refusal by the database): end the in-app call, then offer the booking's Jitsi room
  const mediaFailed = async () => {
    try { await S.sb.rpc('call_hangup', { p_call: id }); } catch { /* ignore */ }
    await cleanup();
    if (fallback && S.cfg?.FEATURES?.calls_fallback) offerFallback(fallback); else toast(t('call.err.off'), true);
  };
  cur = { id, timers: [], mic: true, cam: false, wantMic: true, wantCam: false, group: false, host: false, cameraAllowed: false, consultation };
  const c = cur;
  c.awake = keepAwake();
  c.ui = overlay(); c.ui.title.textContent = title || t('call.active'); setStatus(t('call.connecting')); renderControls();
  let tok;
  try { tok = await api('token', accepted ? { call_id: id, accepted } : { call_id: id }); }
  catch (e) { if (e?.status === 503 && /unavailable/.test(e.message)) return mediaFailed(); toast(errText(e), true); return cleanup(); }
  if (cur !== c) return;
  c.group = !!tok.group; c.cameraAllowed = !!tok.camera_allowed && !c.group; c.cam = c.wantCam = c.cameraAllowed && !!tok.camera_on_start;
  let LK; try { LK = await loadLib(); } catch { return mediaFailed(); }
  if (cur !== c) return;
  try { await openRoom(c, LK, tok); }
  catch (e) {
    const why = micErrText(e);
    if (!why) return mediaFailed();
    toast(why, true);
    try { await S.sb.rpc('call_hangup', { p_call: id }); } catch { /* ignore */ }
    return cleanup();
  }
  if (cur !== c) return;
  setStatus(t('call.calling')); syncMedia(); refreshState().catch(() => {});
  every(3000, () => { refreshState().catch(() => {}); });   // offline for a moment: try again next time
  every(1000, () => { if (c.since) c.ui.time.textContent = clock((Date.now() - c.since) / 1000); });
}

// ---------------------------------------------------------------- entry points ------------------------------
// one-to-one call from a booking (kind audio -> voice; kind video -> voice or video)
let starting = false;   // one call_start at a time (a second tap while it runs does nothing)
// accepted: the other person has just said yes to this call ("call now"): their app answers by itself, see expectCall
export async function startCall(consultationId, video, title, accepted = false) {
  if (starting) return;
  starting = true;
  let r;
  try { r = await S.sb.rpc('call_start', { p_consultation: consultationId, p_video: !!video }); } finally { starting = false; }
  if (r.error) {
    const m = r.error.message || '';
    if (/BUSY/.test(m)) return toast(t('call.err.busy'), true);
    // a refusal by the database (outside the call time, cancelled, not allowed): the fallback would be refused too
    if (/CALL_NOT_ALLOWED|CALL_/.test(m)) return toast(t('call.err.window'), true);
    return toast(errMsg(r.error), true);
  }
  return connect(r.data, { title, accepted, consultation: consultationId, fallback: { consultationId, video: !!video } });
}

// The booking's Jitsi room (POST /api/v1/calls/fallback runs call_fallback_room: the same rules as an in-app call).
// Offered only after LiveKit failed, only for one-to-one bookings, only when the server switched the fallback on.
// The window opens from the person's click (no pop-up blocker problem).
function offerFallback({ consultationId, video }) {
  document.querySelector('[data-call-fallback]')?.remove();
  const box = h('div.card', { role: 'alertdialog', 'data-call-fallback': '', 'aria-label': t('call.fallback'),
    style: 'position:fixed;top:12px;left:12px;right:12px;max-width:420px;margin:0 auto;z-index:1001;box-shadow:0 8px 30px rgba(0,0,0,.4)' },
    h('div', t('call.fallback.d')),
    h('div.row', { style: 'gap:8px;margin-top:8px' },
      h('button.btn.sm', { type: 'button', onclick: async () => {
        const w = window.open('about:blank', '_blank');   // opened inside the click; filled once the server answers
        try { const f = await api('fallback', { consultation_id: consultationId, video }); if (w) { w.opener = null; w.location.replace(f.url); } else window.open(f.url, '_blank', 'noopener,noreferrer'); box.remove(); }
        catch (e) { try { w?.close(); } catch { /* ignore */ } toast(errText(e), true); box.remove(); }
      } }, icon('phone'), t('call.fallback')),
      h('button.btn.ghost.sm', { type: 'button', onclick: () => box.remove() }, t('cancel'))));
  document.body.append(box);
  setTimeout(() => box.remove(), 120_000);
}
// join an existing call (group session call, or rejoin after leaving)
export const joinCall = (callId, title) => connect(callId, { title });

// ---------------------------------------------------------------- incoming calls ----------------------------
let pollId = null, shown = new Set(); const boxes = new Map();   // call -> takes its box away
async function take(call) {
  const r = await S.sb.rpc('call_answer', { p_call: call.call_id, p_accept: true });
  if (r.error || r.data === 'gone') { if (!call.is_group || r.error) return toast(t('call.missed'), true); }
  connect(call.call_id, { title: call.is_group ? call.title : call.caller_name });
}
// "Call now" (js/callnow.js): the scholar has pressed Accept, the member's app starts the call a few seconds later. That one
// call - the same name, voice or video as accepted - is taken when it comes and does not ring a second time. Not in time
// (or after a new page load): it rings like any other call. over(true | false | null): it came | did not | nobody waits any more
let due = null;
export function expectCall({ name, video }, over, ms = 40_000) {
  due?.end(null);
  const d = due = { name: name || '', video, refuse: false, end: how => { if (due !== d) return; due = null; clearInterval(ask); clearTimeout(last); over(how); } };
  const ask = setInterval(() => { pollIncoming().catch(() => {}); }, 1000), last = setTimeout(() => d.end(false), ms);
  return d;
}
function takeDue(d, call) {
  d.end(true);
  if (d.refuse) return S.sb.rpc('call_answer', { p_call: call.call_id, p_accept: false });
  return take(call);
}
function incomingBox(call) {
  const shut = () => { box.remove(); boxes.delete(call.call_id); stopRing(call.call_id); };
  const box = h('div.card.call-in', { role: 'alertdialog', 'aria-label': t('call.incoming'),
    style: 'position:fixed;top:12px;left:12px;right:12px;max-width:420px;margin:0 auto;z-index:1001;box-shadow:0 8px 30px rgba(0,0,0,.4)' },
    h('div.cn-ring', { 'aria-hidden': 'true' }, icon(call.video ? 'video' : 'phone')),
    h('strong', call.is_group ? t('call.incoming.group') : t('call.incoming')),
    h('div', call.is_group ? (call.title || '') : (call.caller_name || t('call.anon')), call.video ? ' · ' + t('call.video') : ' · ' + t('call.voice')),
    h('div.row', { style: 'gap:8px;margin-top:8px' },
      h('button.btn.sm', { type: 'button', onclick: () => { shut(); take(call); } }, icon('phone'), t('call.accept')),
      h('button.btn.ghost.sm', { type: 'button', onclick: async () => { shut(); await S.sb.rpc('call_answer', { p_call: call.call_id, p_accept: false }); } }, t('call.decline'))));
  document.body.append(box); boxes.set(call.call_id, shut); startRing(call.call_id);
  setTimeout(shut, 60_000);
}
async function pollIncoming(n = 0) {
  if (!S.user || cur || !mayAsk(n)) return;
  const r = await S.sb.rpc('call_incoming');
  if (r.error || cur) return;
  for (const [id, shut] of boxes) if (!(r.data || []).some(c => c.call_id === id)) shut();   // answered on another device, or the caller hung up
  for (const c of r.data || []) if (!shown.has(c.call_id)) {
    shown.add(c.call_id);
    if (due && !c.is_group && c.video === due.video && (c.caller_name || '') === due.name) takeDue(due, c); else incomingBox(c);
  }
}
// the page is closed during a one-to-one call: tell the database, or both people would count as "on another call". A browser
// often drops the last request of a page that has a service worker: the worker, which stays, sends it as well (twice is harmless)
function hangupLast(id) {
  const token = S.sb.getToken(); if (!token) return;
  try { navigator.serviceWorker?.controller?.postMessage({ leave: id, token }); } catch { /* no worker */ }
  try { fetch('/api/v1/calls/leave', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ call_id: id }) }).catch(() => {}); } catch { /* the page is going away */ }
}
// started once after login; only when LiveKit calls are on
export function initCalls() {
  if (!callsOn() || pollId) return;
  let n = 0; const ask = x => { pollIncoming(x).catch(() => {}); };
  pollId = setInterval(() => ask(++n), 4000); ask(0); askWhen(() => ask(0)); readyToRing();
  window.addEventListener('pagehide', () => { if (!cur) return; if (!cur.group) hangupLast(cur.id); cleanup(); });
}
