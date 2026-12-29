// The six calling endpoints (D3): POST /api/v1/calls/token | end | remove | fallback | ring | leave.
// * The person is verified with Supabase Auth; every database call runs WITH THE PERSON'S OWN TOKEN (RLS /
//   auth.uid()), never with the service key - except one read of a room name after the person's own call_remove
//   succeeded (the call tables are closed to clients), and who is to be rung on a closed phone (ring.js).
// * Nothing from the browser decides a room, identity or permission. Body <= 4 KB, ids must be UUIDs.
// * Rate limits (values from configuration, no defaults): per IP before anything else, failed logins per IP,
//   and per person and endpoint after the login check.
// * Never logged: tokens, keys, secrets. Refusals are 4xx without database details.
import { participantToken } from './jwt.js';
import { ipKeys, BoundedLimiter } from './limiter.js';
import { ringer } from './ring.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY = 4096;
const TIMEOUT = 8000;
const MINUTE = 60_000;
const SETTLE = 5000;

const refusal = { CALL_NOT_ALLOWED: [403, 'not allowed'], FORBIDDEN: [403, 'not allowed'], SESSION_FULL: [409, 'session full'],
  NOT_AUTHENTICATED: [401, 'login required'] };

export function callsApi(cfg, { lk, log = console }) {
  const calls = cfg.calls;
  const limiter = new BoundedLimiter(calls.limits.maxEntries || 1000);
  const base = cfg.supabaseUrl;

  async function sbFetch(path, { method = 'GET', token, body, service = false } = {}) {
    const headers = { Accept: 'application/json', apikey: service ? cfg.serviceKey : cfg.anonKey,
      Authorization: `Bearer ${service ? cfg.serviceKey : token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
    const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { ok: res.ok, status: res.status, data };
  }
  const rpcAs = (token, fn, args) => sbFetch(`/rest/v1/rpc/${fn}`, { method: 'POST', token, body: args });

  const send = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  async function readJson(req) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > MAX_BODY) return { tooLarge: true }; chunks.push(c); }
    try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? { body: v } : { bad: true }; }
    catch { return { bad: true }; }
  }
  // maps a database refusal to a response; a missing function (no migration 009/011 on this database) = calls off
  function dbRefusal(res, r) {
    if (r.status === 404 || r.data?.code === 'PGRST202' || r.data?.code === '42883') return send(res, 503, { error: 'calls off' });
    const known = refusal[String(r.data?.message || '').trim()];
    if (known) return send(res, known[0], { error: known[1] });
    return send(res, r.status >= 500 ? 503 : 403, { error: 'not allowed' });
  }

  // common front part of every endpoint: method, rate limits, login, body. Returns { user, token, body } or null.
  async function front(req, res, endpoint, ip) {
    if (req.method !== 'POST') { send(res, 405, { error: 'Use POST' }); return null; }
    const { key, coarse } = ipKeys(ip);
    if (!limiter.take('ip:' + key, coarse, calls.limits.ipPerMin, MINUTE)) { send(res, 429, { error: 'Too many requests' }); return null; }
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const failKey = 'authfail:' + key;                                         // failed logins from this address
    if (limiter.count(failKey) >= calls.limits.authFailPerIpPerMin) { send(res, 429, { error: 'Too many requests' }); return null; }
    const user = token ? await authUser(token) : null;
    if (!user) { limiter.take(failKey, coarse, calls.limits.authFailPerIpPerMin, MINUTE); send(res, 401, { error: 'login required' }); return null; }
    if (!limiter.take(`person:${endpoint}:${user}`, `person:${endpoint}`, calls.limits.personPerMin, MINUTE)) { send(res, 429, { error: 'Too many requests' }); return null; }
    const b = await readJson(req);
    if (b.tooLarge) { send(res, 413, { error: 'Request too large' }); return null; }
    if (b.bad) { send(res, 400, { error: 'Bad request' }); return null; }
    return { user, token, body: b.body };
  }
  async function authUser(token) {
    try { const r = await sbFetch('/auth/v1/user', { token }); return r.ok && UUID.test(String(r.data?.id || '')) ? r.data.id : null; }
    catch { return null; }
  }
  // phones whose app is closed (ring.js); the answer to the person who calls never waits for it
  const phones = ringer(cfg, { log, read: async path => { const r = await sbFetch(path, { service: true }); if (!r.ok || !Array.isArray(r.data)) throw Object.assign(new Error('read'), { status: r.status }); return r.data; } });
  const ringing = async id => { const r = await sbFetch(`/rest/v1/call_participants?call_id=eq.${id}&status=eq.ringing&select=user_id`, { service: true }); return r.ok && Array.isArray(r.data) ? r.data.map(x => x.user_id) : []; };
  // "call now": the scholar pressed Accept a moment ago and their app takes the call by itself. Their devices are alerted only
  // if that did not happen (the browser may say so: it can only make its own call ring later)
  const stillRinging = async id => { await new Promise(r => setTimeout(r, calls.settleMs ?? SETTLE)); return ringing(id); };
  const livekitRoom = room => calls.roomPrefix + room;

  // POST /api/v1/calls/token {call_id} - first token and every renewal: call_join again as the person (D2)
  async function token(req, res, ip) {
    if (!calls.livekitReady) return send(res, 503, { error: 'calls off' });
    const f = await front(req, res, 'token', ip); if (!f) return;
    if (!UUID.test(String(f.body.call_id || ''))) return send(res, 400, { error: 'Bad request' });
    let r; try { r = await rpcAs(f.token, 'call_join', { p_call: f.body.call_id }); } catch { return send(res, 503, { error: 'calls unavailable' }); }
    if (!r.ok) return dbRefusal(res, r);
    const j = r.data || {};
    if (!/^c_[0-9a-f]{32}$/.test(String(j.room || '')) || !UUID.test(String(j.participant || ''))) return send(res, 503, { error: 'calls unavailable' });
    const group = j.group === true;
    const cameraAllowed = j.camera_allowed === true && !group;                // never a camera in a group call (safeguard 1)
    const room = livekitRoom(j.room);
    try { await lk.createRoom(room, group ? calls.maxParticipants : 2); }
    catch (e) { log.warn?.('calls: LiveKit room could not be prepared', e?.status || ''); return send(res, 503, { error: 'calls unavailable' }); }
    const tok = participantToken({ apiKey: calls.livekit.apiKey, apiSecret: calls.livekit.apiSecret, identity: 'p_' + j.participant,
      name: j.name, room, cameraAllowed, ttlS: calls.tokenTtlS });
    if (j.host === true) phones.ring({ id: f.body.call_id, what: group ? 'group' : j.video === true ? 'video' : 'audio', name: j.name,
      users: () => (f.body.accepted === true && !group ? stillRinging : ringing)(f.body.call_id), seconds: 45 });
    return send(res, 200, { url: calls.livekit.url, token: tok, expires_in: calls.tokenTtlS, group, camera_allowed: cameraAllowed,
      camera_on_start: cameraAllowed && j.camera_on_start === true });
  }

  // POST /api/v1/calls/end {call_id} - host only (call_end_all), then LiveKit DeleteRoom
  async function end(req, res, ip) {
    if (!calls.livekitReady) return send(res, 503, { error: 'calls off' });
    const f = await front(req, res, 'end', ip); if (!f) return;
    if (!UUID.test(String(f.body.call_id || ''))) return send(res, 400, { error: 'Bad request' });
    let r; try { r = await rpcAs(f.token, 'call_end_all', { p_call: f.body.call_id }); } catch { return send(res, 503, { error: 'calls unavailable' }); }
    if (!r.ok) return dbRefusal(res, r);
    const room = String(r.data || '');
    let media = 'ended';
    if (/^c_[0-9a-f]{32}$/.test(room)) { try { await lk.deleteRoom(livekitRoom(room)); } catch { media = 'pending'; } }   // the reconciler retries
    return send(res, 200, { ok: true, media });
  }

  // POST /api/v1/calls/remove {call_id, participant} - host only (call_remove), then LiveKit RemoveParticipant
  async function remove(req, res, ip) {
    if (!calls.livekitReady) return send(res, 503, { error: 'calls off' });
    const f = await front(req, res, 'remove', ip); if (!f) return;
    const { call_id: callId, participant } = f.body;
    if (!UUID.test(String(callId || '')) || !UUID.test(String(participant || ''))) return send(res, 400, { error: 'Bad request' });
    let r; try { r = await rpcAs(f.token, 'call_remove', { p_call: callId, p_participant: participant }); } catch { return send(res, 503, { error: 'calls unavailable' }); }
    if (!r.ok) return dbRefusal(res, r);
    let media = 'removed';
    try {
      const q = await sbFetch(`/rest/v1/calls?id=eq.${callId}&select=room_name`, { service: true });
      const room = q.ok && Array.isArray(q.data) ? String(q.data[0]?.room_name || '') : '';
      if (/^c_[0-9a-f]{32}$/.test(room)) await lk.removeParticipant(livekitRoom(room), 'p_' + participant); else media = 'pending';
    } catch { media = 'pending'; }                                              // the reconciler removes them
    return send(res, 200, { ok: true, media });
  }

  // POST /api/v1/calls/fallback {consultation_id, video} - the booking's Jitsi room, same rules as a call; 1:1 only
  async function fallback(req, res, ip) {
    if (!calls.fallbackReady) return send(res, 503, { error: 'fallback off' });
    const f = await front(req, res, 'fallback', ip); if (!f) return;
    if (!UUID.test(String(f.body.consultation_id || '')) || typeof (f.body.video ?? false) !== 'boolean') return send(res, 400, { error: 'Bad request' });
    let r; try { r = await rpcAs(f.token, 'call_fallback_room', { p_consultation: f.body.consultation_id, p_video: f.body.video === true }); }
    catch { return send(res, 503, { error: 'calls unavailable' }); }
    if (!r.ok) return dbRefusal(res, r);
    const room = String(r.data || '');
    if (!/^[0-9a-f]{32}$/.test(room)) return send(res, 503, { error: 'calls unavailable' });
    return send(res, 200, { url: `${cfg.meetingBase}alfrzo-ilm-${room}` });
  }

  // POST /api/v1/calls/ring {request_id} - "call now" (019): the scholar's phone rings; only for the asker's own waiting request
  async function ring(req, res, ip) {
    const f = await front(req, res, 'ring', ip); if (!f) return;
    if (!UUID.test(String(f.body.request_id || ''))) return send(res, 400, { error: 'Bad request' });
    let r; try { r = await sbFetch(`/rest/v1/call_requests?id=eq.${f.body.request_id}&user_id=eq.${f.user}&status=eq.pending&select=id,scholar_id`, { token: f.token }); } catch { return send(res, 503, { error: 'calls unavailable' }); }
    const q = r.ok && Array.isArray(r.data) ? r.data[0] : null; if (!q || !UUID.test(String(q.scholar_id || ''))) return send(res, 403, { error: 'not allowed' });
    phones.ring({ id: q.id, what: 'request', users: [q.scholar_id], seconds: 110 });
    return send(res, 200, { ok: true });
  }

  // POST /api/v1/calls/leave {call_id} - the page is being closed during a call: call_hangup as the person. The app hangs up
  // at the database itself; a page that is closing cannot (another site needs a question first, and nobody waits for it)
  async function leave(req, res, ip) {
    const f = await front(req, res, 'leave', ip); if (!f) return;
    if (!UUID.test(String(f.body.call_id || ''))) return send(res, 400, { error: 'Bad request' });
    let r; try { r = await rpcAs(f.token, 'call_hangup', { p_call: f.body.call_id }); } catch { return send(res, 503, { error: 'calls unavailable' }); }
    if (!r.ok) return dbRefusal(res, r);
    return send(res, 200, { ok: true });
  }

  return { token, end, remove, fallback, ring, leave, phones, limiter, stop: () => limiter.stop() };
}
