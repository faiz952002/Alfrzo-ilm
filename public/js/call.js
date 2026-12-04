// In-app calls with LiveKit (docs/CALLING_PLAN.md section 5). Active ONLY when the server reports
// FEATURES.calls_provider === 'livekit'; otherwise nothing here runs and the existing Jitsi link stays as today.
// * The database decides everything (call_start / call_answer / call_join / call_hangup ...); the server signs a
//   120-second LiveKit token for one room after call_join (POST /api/v1/calls/token).
// * Group calls are VOICE ONLY: the camera is never requested and there are no camera controls.
// * One call at a time. Every exit disconnects the room, stops every local track and removes timers and listeners.
import { S, errMsg } from './store.js';
import { captureOptions, prefs, routeToSpeaker } from './audioprefs.js';
import { t, addStrings } from './i18n.js';
import { h, icon, toast } from './ui.js';

addStrings({
  'call.voice': 'वॉइस कॉल', 'call.video': 'वीडियो कॉल', 'call.calling': 'कॉल की जा रही है…', 'call.incoming': 'आने वाली कॉल',
  'call.incoming.group': 'ग्रुप सेशन की कॉल', 'call.accept': 'उठाएँ', 'call.decline': 'मना करें', 'call.connecting': 'जुड़ रहे हैं…',
  'call.active': 'कॉल चल रही है', 'call.reconnecting': 'दोबारा जुड़ रहे हैं…', 'call.ended': 'कॉल ख़त्म', 'call.mute': 'म्यूट',
  'call.unmute': 'आवाज़ चालू', 'call.cam.on': 'कैमरा चालू', 'call.cam.off': 'कैमरा बंद', 'call.leave': 'कॉल छोड़ें',
  'call.endall': 'सबके लिए ख़त्म करें', 'call.remove': 'हटाएँ', 'call.people': 'लोग', 'call.voiceonly': 'ग्रुप कॉल सिर्फ़ आवाज़ में होती हैं',
  'call.err.mic': 'माइक्रोफ़ोन की अनुमति नहीं मिली', 'call.err.busy': 'वह व्यक्ति अभी दूसरी कॉल पर है', 'call.err.off': 'कॉल अभी उपलब्ध नहीं',
  'call.err.notallowed': 'यह कॉल अभी संभव नहीं', 'call.tapsound': 'आवाज़ चालू करने के लिए यहाँ टैप करें', 'call.err.window': 'यह कॉल अभी नहीं हो सकती। कॉल शुरू होने से 10 मिनट पहले खुलती है और बुक किए समय के 15 मिनट बाद बंद हो जाती है।', 'call.err.full': 'सेशन भरा हुआ है', 'call.declined': 'कॉल मना कर दी गई', 'call.missed': 'कॉल का जवाब नहीं मिला',
  'call.anon': 'गुमनाम', 'call.you': 'आप', 'call.fallback': 'बाहरी कॉल खोलें', 'call.fallback.d': 'ऐप के अंदर कॉल नहीं जुड़ पाई। इस बुकिंग का बाहरी कॉल रूम खोल सकते हैं।', 'calls.title': 'कॉल और ग्रुप सेशन',
}, {
  'call.voice': 'Voice call', 'call.video': 'Video call', 'call.calling': 'Calling…', 'call.incoming': 'Incoming call',
  'call.incoming.group': 'Group session call', 'call.accept': 'Accept', 'call.decline': 'Decline', 'call.connecting': 'Connecting…',
  'call.active': 'In call', 'call.reconnecting': 'Reconnecting…', 'call.ended': 'Call ended', 'call.mute': 'Mute',
  'call.unmute': 'Unmute', 'call.cam.on': 'Camera on', 'call.cam.off': 'Camera off', 'call.leave': 'Leave',
  'call.endall': 'End for everyone', 'call.remove': 'Remove', 'call.people': 'People', 'call.voiceonly': 'Group calls are voice only',
  'call.err.mic': 'Microphone permission was not given', 'call.err.busy': 'That person is on another call', 'call.err.off': 'Calls are not available right now',
  'call.err.notallowed': 'This call is not possible right now', 'call.tapsound': 'Tap here to turn on the sound', 'call.err.window': 'This call is not possible now. Calls open 10 minutes before the start and close 15 minutes after the booked time.', 'call.err.full': 'The session is full', 'call.declined': 'The call was declined', 'call.missed': 'No answer',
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
async function api(path, body) {
  const r = await fetch('/api/v1/calls/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.sb.getToken() }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch { /* empty */ }
  if (!r.ok) throw Object.assign(new Error(j.error || 'error'), { status: r.status });
  return j;
}
const errText = e => (e?.status === 409 ? t('call.err.full') : e?.status === 503 ? t('call.err.off') : /BUSY/.test(e?.message || '') ? t('call.err.busy') : t('call.err.notallowed'));

// ---------------------------------------------------------------- one active call ---------------------------
let cur = null;   // { id, room, overlay, timers: [], mic, cam, group, host, cameraAllowed, ended }

function overlay() {
  const status = h('div.small.muted', { 'aria-live': 'polite' });
  const people = h('ul.small', { style: 'list-style:none;padding:0;margin:8px 0' });
  const media = h('div', { style: 'display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr))' });
  const controls = h('div.row', { style: 'flex-wrap:wrap;gap:8px;justify-content:center' });
  const title = h('h3', { style: 'margin:0 0 4px' });
  const box = h('div.card', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('call.active'),
    style: 'position:fixed;inset:auto 12px 12px 12px;max-width:520px;margin:0 auto;z-index:1000;box-shadow:0 8px 30px rgba(0,0,0,.4)' },
    title, status, media, h('div.small', { style: 'margin-top:6px' }, t('call.people')), people, controls);
  document.body.append(box);
  return { box, title, status, people, media, controls };
}
function setStatus(text) { if (cur?.ui) cur.ui.status.textContent = text; }
function every(ms, fn) { const id = setInterval(fn, ms); cur.timers.push(id); }

async function cleanup(statusText) {
  if (!cur) return;
  const c = cur; cur = null; c.ended = true;
  for (const id of c.timers) clearInterval(id);
  try { c.room?.removeAllListeners?.(); } catch { /* ignore */ }
  try { await c.room?.disconnect?.(true); } catch { /* ignore */ }
  try { c.room?.localParticipant?.trackPublications?.forEach?.(p => p.track?.stop?.()); } catch { /* ignore */ }
  c.ui?.media?.querySelectorAll('audio,video').forEach(el => { try { el.srcObject = null; } catch { /* ignore */ } el.remove(); });
  if (statusText) toast(statusText);
  c.ui?.box.remove();
}

function renderControls() {
  const c = cur; if (!c) return;
  const btn = (label, ic, fn, cls = '') => h('button.btn.sm' + cls, { type: 'button', onclick: fn }, icon(ic), label);
  // replaceChildren() turns null into the text "null" - only real elements go in (bug seen live, 2026-12-03)
  c.ui.controls.replaceChildren(...[
    btn(c.mic ? t('call.mute') : t('call.unmute'), c.mic ? 'mute' : 'sound', async () => { c.mic = !c.mic; try { await c.room?.localParticipant.setMicrophoneEnabled(c.mic, c.mic ? captureOptions() : undefined); } catch { /* ignore */ } renderControls(); }, '.ghost'),
    // camera control ONLY for an allowed one-to-one video call; never in a group
    c.cameraAllowed && !c.group ? btn(c.cam ? t('call.cam.off') : t('call.cam.on'), 'video', async () => { c.cam = !c.cam; try { await c.room?.localParticipant.setCameraEnabled(c.cam); } catch { c.cam = false; } renderControls(); }, '.ghost') : null,
    c.group ? h('span.small.muted', t('call.voiceonly')) : null,
    c.group && c.host ? btn(t('call.endall'), 'x', async () => { try { await api('end', { call_id: c.id }); } catch (e) { toast(errText(e), true); } cleanup(t('call.ended')); }, '.danger') : null,
    btn(t('call.leave'), 'phone', async () => { try { await S.sb.rpc('call_hangup', { p_call: c.id }); } catch { /* ignore */ } cleanup(t('call.ended')); }),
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
  if (st.status === 'active' && c.room) setStatus(t('call.active'));
  renderControls();
}

// a LiveKit room for call c with token tok: media handlers, connect, microphone (+ camera only for an allowed 1:1 video
// call). Used for the first connection and for every rejoin (each with a NEW token - see rejoin()).
async function openRoom(c, LK, tok) {
  const room = new LK.Room({ adaptiveStream: true, dynacast: true, ...(prefs.speaker ? { audioOutput: { deviceId: prefs.speaker } } : {}) });
  c.room = room;
  room.on(LK.RoomEvent.TrackSubscribed, track => {
    if (!cur || cur !== c || c.room !== room) return;
    if (track.kind === 'audio') { const el = track.attach(); routeToSpeaker(el); c.ui.media.append(el); }
    else if (track.kind === 'video' && !c.group) { const el = track.attach(); el.playsInline = true; el.style.width = '100%'; c.ui.media.append(el); }
  });
  room.on(LK.RoomEvent.TrackUnsubscribed, track => { track.detach().forEach(el => el.remove()); });
  // a browser that blocks sound until the person taps (autoplay rule, mostly phones): one button turns the sound on
  room.on(LK.RoomEvent.AudioPlaybackStatusChanged, () => {
    if (!cur || cur !== c || c.room !== room) return;
    c.ui.media.querySelector('.call-sound')?.remove();
    if (!room.canPlaybackAudio) c.ui.media.prepend(h('button.btn.block.call-sound', { type: 'button', onclick: async e => { try { await room.startAudio(); } catch { /* ignore */ } e.target.remove(); } }, t('call.tapsound')));
  });
  room.on(LK.RoomEvent.Reconnecting, () => { if (c.room === room) setStatus(t('call.reconnecting')); });   // short network loss: the library resumes
  room.on(LK.RoomEvent.Reconnected, () => { if (c.room === room) setStatus(t('call.active')); });
  room.on(LK.RoomEvent.Disconnected, () => { if (cur === c && c.room === room) rejoin(c, LK); });
  await room.connect(tok.url, tok.token);
  await room.localParticipant.setMicrophoneEnabled(c.mic, c.mic ? captureOptions() : undefined);   // choices from /call-test (none: defaults)
  if (c.cam && c.cameraAllowed && !c.group) await room.localParticipant.setCameraEnabled(true);   // only an allowed 1:1 video call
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
  c.ui?.media?.querySelectorAll('audio,video').forEach(el => el.remove());
  let tok;
  try { tok = await api('token', { call_id: c.id }); }
  catch (e) { c.rejoining = false; if (cur === c) cleanup(e?.status === 403 || e?.status === 409 ? t('call.ended') : t('call.err.off')); return; }
  if (cur !== c) return;
  c.cameraAllowed = !!tok.camera_allowed && !c.group && !tok.group;
  if (!c.cameraAllowed) c.cam = false;
  try { await openRoom(c, LK, tok); c.rejoining = false; if (cur === c) { setStatus(t('call.active')); renderControls(); } }
  catch { c.rejoining = false; if (cur === c) cleanup(t('call.err.off')); }
}

// connect to the LiveKit room of call `id` (the database already allowed it: call_join inside /token)
async function connect(id, { title, fallback = null }) {
  if (cur) await cleanup();
  // LiveKit itself failed (not a refusal by the database): end the in-app call, then offer the booking's Jitsi room
  const mediaFailed = async () => {
    try { await S.sb.rpc('call_hangup', { p_call: id }); } catch { /* ignore */ }
    await cleanup();
    if (fallback && S.cfg?.FEATURES?.calls_fallback) offerFallback(fallback); else toast(t('call.err.off'), true);
  };
  cur = { id, timers: [], mic: true, cam: false, group: false, host: false, cameraAllowed: false };
  const c = cur;
  c.ui = overlay(); c.ui.title.textContent = title || t('call.active'); setStatus(t('call.connecting')); renderControls();
  let tok;
  try { tok = await api('token', { call_id: id }); }
  catch (e) { if (e?.status === 503 && /unavailable/.test(e.message)) return mediaFailed(); toast(errText(e), true); return cleanup(); }
  if (cur !== c) return;
  c.group = !!tok.group; c.cameraAllowed = !!tok.camera_allowed && !c.group; c.cam = c.cameraAllowed && !!tok.camera_on_start;
  let LK; try { LK = await loadLib(); } catch { return mediaFailed(); }
  if (cur !== c) return;
  try { await openRoom(c, LK, tok); }
  catch (e) {
    if (!/Permission|NotAllowed/i.test(e?.name || e?.message || '')) return mediaFailed();
    toast(t('call.err.mic'), true);
    try { await S.sb.rpc('call_hangup', { p_call: id }); } catch { /* ignore */ }
    return cleanup();
  }
  if (cur !== c) return;
  setStatus(t('call.calling')); renderControls(); refreshState().catch(() => {});
  every(3000, () => { refreshState().catch(() => {}); });   // offline for a moment: try again next time
}

// ---------------------------------------------------------------- entry points ------------------------------
// one-to-one call from a booking (kind audio -> voice; kind video -> voice or video)
let starting = false;   // one call_start at a time (a second tap while it runs does nothing)
export async function startCall(consultationId, video, title) {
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
  return connect(r.data, { title, fallback: { consultationId, video: !!video } });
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
let pollId = null, shown = new Set();
function incomingBox(call) {
  const box = h('div.card', { role: 'alertdialog', 'aria-label': t('call.incoming'),
    style: 'position:fixed;top:12px;left:12px;right:12px;max-width:420px;margin:0 auto;z-index:1001;box-shadow:0 8px 30px rgba(0,0,0,.4)' },
    h('strong', call.is_group ? t('call.incoming.group') : t('call.incoming')),
    h('div', call.is_group ? (call.title || '') : (call.caller_name || t('call.anon')), call.video ? ' · ' + t('call.video') : ' · ' + t('call.voice')),
    h('div.row', { style: 'gap:8px;margin-top:8px' },
      h('button.btn.sm', { type: 'button', onclick: async () => {
        box.remove();
        const r = await S.sb.rpc('call_answer', { p_call: call.call_id, p_accept: true });
        if (r.error || r.data === 'gone') { if (!call.is_group || r.error) return toast(t('call.missed'), true); }
        connect(call.call_id, { title: call.is_group ? call.title : call.caller_name });
      } }, icon('phone'), t('call.accept')),
      h('button.btn.ghost.sm', { type: 'button', onclick: async () => { box.remove(); await S.sb.rpc('call_answer', { p_call: call.call_id, p_accept: false }); } }, t('call.decline'))));
  document.body.append(box);
  setTimeout(() => box.remove(), 60_000);
}
async function pollIncoming() {
  if (!S.user || document.hidden || cur) return;
  const r = await S.sb.rpc('call_incoming');
  for (const c of r.data || []) if (!shown.has(c.call_id)) { shown.add(c.call_id); incomingBox(c); }
}
// started once after login; only when LiveKit calls are on
export function initCalls() {
  if (!callsOn() || pollId) return;
  pollId = setInterval(() => { pollIncoming().catch(() => {}); }, 4000);
  window.addEventListener('pagehide', () => { if (cur) cleanup(); });
}
