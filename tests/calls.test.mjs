// Stage 2 server tests for the calling endpoints (docs/CALLING_PLAN.md 4.5): LiveKit and Supabase are replaced by
// small local fakes - nothing connects to LiveKit. Covers A1-A12 (no A9), H, R and the reconciler / limiter rules.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loadConfig } from '../server/config.js';
import { createServer } from '../server/server.js';
import { verifyJwt, participantToken } from '../server/calls/jwt.js';
import { ipKeys, BoundedLimiter } from '../server/calls/limiter.js';
import { reconciler, UNKNOWN_SWEEPS, UNKNOWN_MIN_AGE_MS } from '../server/calls/reconciler.js';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const ANON = `${b64({ alg: 'HS256' })}.${b64({ role: 'anon' })}.sig`, SERVICE = `${b64({ alg: 'HS256' })}.${b64({ role: 'service_role' })}.sig`;
const LK_KEY = 'APItestkey', LK_SECRET = 'test-livekit-secret-0123456789abcdef0123456789';
const USER = { 'tok.ali': '11111111-1111-4111-8111-111111111111', 'tok.host': '22222222-2222-4222-8222-222222222222' };
const CALL = '33333333-3333-4333-8333-333333333333', GCALL = '44444444-4444-4444-8444-444444444444';
const PID = '55555555-5555-4555-8555-555555555555', ROOM = 'c_' + 'a'.repeat(32), GROOM = 'c_' + 'b'.repeat(32);
const BOOKING = '66666666-6666-4666-8666-666666666666', MEETING = 'f'.repeat(32);

// ---------------- fakes ----------------
const sbState = { reads: [], calls: [], authCalls: 0, joinResult: null, fail: null, missingFn: false };
function fakeSupabase() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'); let body = ''; for await (const c of req) body += c;
    const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const tok = String(req.headers.authorization || '').replace('Bearer ', '');
    if (url.pathname === '/auth/v1/user') { sbState.authCalls++; return USER[tok] ? send(200, { id: USER[tok] }) : send(401, { msg: 'bad' }); }
    const service = tok === SERVICE;
    if (url.pathname === '/rest/v1/calls') return service ? send(200, [{ room_name: GROOM }]) : send(401, {});
    // read for the phone alert of a call (server/calls/ring.js); no device is signed up here, so nothing is sent
    if (['/rest/v1/call_participants', '/rest/v1/profiles', '/rest/v1/push_subscriptions'].includes(url.pathname)) { sbState.reads.push(url.pathname.slice(9) + url.search); return service ? send(200, url.pathname.endsWith('call_participants') ? [{ user_id: USER['tok.ali'] }] : []) : send(401, {}); }
    if (url.pathname === '/rest/v1/call_requests') { sbState.reads.push((service ? 'service' : USER[tok]) + ' ' + url.search); return send(200, url.search.includes(`id=eq.${BOOKING}&user_id=eq.${USER['tok.ali']}&status=eq.pending`) ? [{ id: BOOKING, scholar_id: USER['tok.host'] }] : []); }
    const fn = url.pathname.replace('/rest/v1/rpc/', ''), a = JSON.parse(body || '{}');
    sbState.calls.push({ fn, a, as: service ? 'service' : USER[tok] || 'anon', apikey: req.headers.apikey });
    if (sbState.missingFn) return send(404, { code: 'PGRST202', message: 'Could not find the function' });
    if (sbState.fail) return send(400, { code: 'P0001', message: sbState.fail });
    if (fn === 'call_join') return send(200, sbState.joinResult);
    if (fn === 'call_end_all') return send(200, GROOM); if (fn === 'call_hangup') return send(200, 'ended');
    if (fn === 'call_remove') return send(200, a.p_participant);
    if (fn === 'call_fallback_room') return send(200, MEETING);
    if (fn === 'call_room_status') return send(200, []);
    send(404, {});
  });
}
const lkState = { ops: [], failDelete: false };
function fakeLiveKit() {
  return http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const claims = verifyJwt(String(req.headers.authorization || '').replace('Bearer ', ''), LK_SECRET);
    const method = req.url.split('/').pop();
    if (!claims) return send(401, { code: 'unauthenticated' });
    lkState.ops.push({ method, body: JSON.parse(body || '{}'), grants: claims.video });
    if (method === 'DeleteRoom' && lkState.failDelete) return send(503, { code: 'unavailable' });
    if (method === 'ListRooms') return send(200, { rooms: [] });
    send(200, {});
  });
}

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const logs = [];
const logSink = { error: (...a) => logs.push(a.join(' ')), warn: (...a) => logs.push(a.join(' ')), log: (...a) => logs.push(a.join(' ')) };
let sbS, lkS, sbPort, lkPort;
const servers = [];
const LIMITS = { CALLS_RATE_IP_PER_MIN: '1000', CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN: '1000', CALLS_RATE_PERSON_PER_MIN: '1000', CALLS_LIMITER_MAX_ENTRIES: '10000' };
const fullEnv = extra => ({
  SUPABASE_URL: `http://127.0.0.1:${sbPort}`, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE,
  CALLS_PROVIDER: 'livekit', LIVEKIT_URL: `ws://127.0.0.1:${lkPort}`, LIVEKIT_API_KEY: LK_KEY, LIVEKIT_API_SECRET: LK_SECRET,
  CALLS_MAX_PARTICIPANTS: '8', CALLS_RECONCILE_INTERVAL_S: '30', CALLS_RECONCILE_CONFIRM: '2', CALLS_ROOM_PREFIX: 'test-', CALLS_FALLBACK: 'jitsi',
  ...LIMITS, ...extra,
});
async function app(env) {
  const cfg = loadConfig(env); const s = createServer(cfg, logSink); servers.push(s);
  const base = 'http://127.0.0.1:' + await listen(s);
  const post = (path, { token, json, raw, method = 'POST', headers = {} } = {}) => fetch(base + path, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', ...headers },
    body: method === 'GET' ? undefined : (raw ?? JSON.stringify(json ?? {})) });
  return { cfg, base, post, get: p => fetch(base + p) };
}
const reset = () => { sbState.reads = []; sbState.calls = []; sbState.authCalls = 0; sbState.fail = null; sbState.missingFn = false; lkState.ops = []; lkState.failDelete = false;
  sbState.joinResult = { room: ROOM, participant: PID, video: false, host: false, group: false, camera_allowed: false, camera_on_start: false, name: 'Ali' }; };

before(async () => { sbS = fakeSupabase(); lkS = fakeLiveKit(); [sbPort, lkPort] = await Promise.all([listen(sbS), listen(lkS)]); });
after(() => { for (const s of [...servers, sbS, lkS]) { s.close(); s.closeAllConnections?.(); } });

// ---------------- configuration, browser config, headers ----------------
test('D4 / safeguard 3: default is Jitsi - no calling variables -> calls off, config.js and headers exactly as before', async () => {
  const a = await app({ SUPABASE_URL: `http://127.0.0.1:${sbPort}`, SUPABASE_ANON_KEY: ANON });
  const js = await (await a.get('/js/config.js')).text();
  assert.match(js, /"FEATURES":\{"calls_provider":"jitsi","calls_fallback":false\}/);
  assert.match(js, /"LIVEKIT_URL":""/);
  const h = (await a.get('/')).headers;
  assert.equal(h.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(self), payment=(self)');
  assert.ok(!h.get('content-security-policy').includes('127.0.0.1:' + lkPort));
  for (const ep of ['token', 'end', 'remove', 'fallback', 'ring', 'leave']) assert.equal((await a.post('/api/v1/calls/' + ep, { token: 'tok.ali', json: {} })).status, 503, ep);
});

test('R / D4: CALLS_PROVIDER=livekit but a required value missing -> LiveKit stays off, the reason is listed, no value invented', async () => {
  for (const missing of ['CALLS_MAX_PARTICIPANTS', 'CALLS_RATE_PERSON_PER_MIN', 'CALLS_ROOM_PREFIX', 'LIVEKIT_API_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']) {
    const env = fullEnv({}); delete env[missing];
    const cfg = loadConfig(env);
    assert.equal(cfg.calls.livekitReady, false, missing);
    assert.ok(cfg.problems.some(p => p.includes(missing)), `${missing} named in the problems`);
    assert.ok(!cfg.problems.join(' ').includes(LK_SECRET), 'no secret in the problems');
  }
  assert.equal(loadConfig(fullEnv({ LIVEKIT_URL: 'ws://livekit.example.com' })).calls.livekitReady, false, 'plain ws only for localhost');
  assert.equal(loadConfig(fullEnv({ CALLS_PROVIDER: 'something' })).calls.provider, 'jitsi', 'unknown provider = jitsi');
  const fb = loadConfig(fullEnv({ CALLS_FALLBACK: '' }));
  assert.equal(fb.calls.fallbackReady, false, 'fallback default not chosen: unset = off');
});

test('A7 + H: with LiveKit on, config.js has only FEATURES + LIVEKIT_URL, never the key or secret; headers allow mic/camera for self', async () => {
  const a = await app(fullEnv());
  const js = await (await a.get('/js/config.js')).text();
  assert.match(js, /"FEATURES":\{"calls_provider":"livekit","calls_fallback":true\}/);
  assert.ok(js.includes(`"LIVEKIT_URL":"ws://127.0.0.1:${lkPort}"`));
  assert.ok(!js.includes(LK_SECRET) && !js.includes(LK_KEY) && !js.includes(SERVICE), 'no key, secret or service key');
  const h = (await a.get('/')).headers;
  assert.equal(h.get('permissions-policy'), 'camera=(self), microphone=(self), geolocation=(self), payment=(self)');
  assert.ok(h.get('content-security-policy').includes(`ws://127.0.0.1:${lkPort} http://127.0.0.1:${lkPort}`));
});

// ---------------- token ----------------
test('A3 / A4 / A12: token - one room, app identity, 120 s, microphone only for voice; browser fields ignored', async () => {
  reset(); const a = await app(fullEnv());
  const r = await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL, room: 'c_' + '0'.repeat(32), identity: 'admin', canPublishSources: ['screen_share'], roomAdmin: true } });
  assert.equal(r.status, 200); const b = await r.json();
  assert.deepEqual(Object.keys(b).sort(), ['camera_allowed', 'camera_on_start', 'expires_in', 'group', 'token', 'url']);
  const c = verifyJwt(b.token, LK_SECRET);
  assert.ok(c, 'signed with the LiveKit secret');
  assert.equal(c.exp - c.nbf, 120); assert.equal(b.expires_in, 120);
  assert.equal(c.iss, LK_KEY); assert.equal(c.sub, 'p_' + PID); assert.equal(c.name, 'Ali');
  assert.deepEqual(c.video, { room: 'test-' + ROOM, roomJoin: true, canPublish: true, canPublishSources: ['microphone'], canSubscribe: true,
    canPublishData: false, canUpdateOwnMetadata: false, hidden: false, recorder: false, roomCreate: false, roomList: false, roomRecord: false,
    roomAdmin: false, ingressAdmin: false, agent: false });
  assert.deepEqual(sbState.calls[0], { fn: 'call_join', a: { p_call: CALL }, as: USER['tok.ali'], apikey: ANON }, 'call_join as the person, anon apikey, only call_id');
  assert.deepEqual(lkState.ops[0], { method: 'CreateRoom', body: { name: 'test-' + ROOM, max_participants: 2 }, grants: { roomCreate: true } });
  // 1:1 video booking: camera allowed
  sbState.joinResult = { ...sbState.joinResult, video: true, camera_allowed: true, camera_on_start: true };
  const v = verifyJwt((await (await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).json()).token, LK_SECRET);
  assert.deepEqual(v.video.canPublishSources, ['microphone', 'camera', 'screen_share', 'screen_share_audio']);
});

test('A11 / safeguard 1: a group token never has camera permission - even if the database said so - host included', async () => {
  reset(); const a = await app(fullEnv());
  sbState.joinResult = { room: GROOM, participant: PID, video: false, host: true, group: true, camera_allowed: true, camera_on_start: true, name: 'Host' };
  const b = await (await a.post('/api/v1/calls/token', { token: 'tok.host', json: { call_id: GCALL } })).json();
  const c = verifyJwt(b.token, LK_SECRET);
  assert.deepEqual(c.video.canPublishSources, ['microphone']);
  assert.equal(b.camera_allowed, false); assert.equal(b.camera_on_start, false);
  assert.deepEqual(lkState.ops[0].body, { name: 'test-' + GROOM, max_participants: 8 }, 'group room capped by CALLS_MAX_PARTICIPANTS');
});

test('A5 / A6 / R: refusals - login, method, body, ids, database refusals, missing 009, expired token', async () => {
  reset(); const a = await app(fullEnv());
  assert.equal((await a.post('/api/v1/calls/token', { json: { call_id: CALL } })).status, 401, 'no login');
  assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.unknown', json: { call_id: CALL } })).status, 401, 'bad login');
  assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.ali', method: 'GET' })).status, 405);
  assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: 'not-a-uuid' } })).status, 400);
  assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.ali', raw: '{bad' })).status, 400);
  assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.ali', raw: JSON.stringify({ call_id: CALL, pad: 'x'.repeat(5000) }) })).status, 413);
  sbState.fail = 'CALL_NOT_ALLOWED';
  const r = await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } });
  assert.equal(r.status, 403); assert.deepEqual(await r.json(), { error: 'not allowed' }, 'no database details');
  sbState.fail = 'SESSION_FULL'; assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).status, 409);
  sbState.fail = null; sbState.missingFn = true;
  const off = await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } });
  assert.equal(off.status, 503); assert.deepEqual(await off.json(), { error: 'calls off' }, 'database without 009 -> calls off');
  assert.equal(lkState.ops.length, 0, 'LiveKit never asked for a refused request');
  // A6: an expired token is not valid
  const old = participantToken({ apiKey: LK_KEY, apiSecret: LK_SECRET, identity: 'p_' + PID, name: '', room: 'test-' + ROOM, cameraAllowed: false, ttlS: 120, nowS: 1000 });
  assert.equal(verifyJwt(old, LK_SECRET), null);
  assert.equal(verifyJwt(old.slice(0, -2) + 'xx', LK_SECRET, 1001), null, 'tampered signature');
});

// ---------------- end / remove / fallback ----------------
test('phone alert: rung when the host gets the token (once per call), never for the other side; "call now" only for one\'s own waiting request', async () => {
  reset(); const a = await app(fullEnv()), tok = () => a.post('/api/v1/calls/token', { token: 'tok.host', json: { call_id: CALL } }), later = () => new Promise(r => setTimeout(r, 120));
  assert.equal((await tok()).status, 200); await later(); assert.deepEqual(sbState.reads, [], 'the one who answers rings nobody');
  sbState.joinResult = { ...sbState.joinResult, host: true, video: true, camera_allowed: true };
  assert.equal((await tok()).status, 200); await later();
  assert.equal(sbState.reads[0], `call_participants?call_id=eq.${CALL}&status=eq.ringing&select=user_id`); assert.equal(sbState.reads.length, 3); assert.ok(sbState.reads.slice(1).every(x => x.includes(USER['tok.ali']) && !x.includes(USER['tok.host'])));
  assert.equal((await tok()).status, 200); await later(); assert.equal(sbState.reads.length, 3, 'a renewed token does not ring again');
  // "call now" just accepted: the scholar's app takes the call by itself, so the devices are asked for a little later
  const S2 = '88888888-8888-4888-8888-888888888888'; a.cfg.calls.settleMs = 300; sbState.reads = []; assert.equal((await a.post('/api/v1/calls/token', { token: 'tok.host', json: { call_id: S2, accepted: true } })).status, 200); await later(); assert.deepEqual(sbState.reads, []); await later(); await later(); await later();
  assert.equal(sbState.reads[0], `call_participants?call_id=eq.${S2}&status=eq.ringing&select=user_id`, 'still ringing: the devices are alerted');
  reset(); const ring = (token, id) => a.post('/api/v1/calls/ring', { token, json: { request_id: id } });
  assert.equal((await ring('tok.host', BOOKING)).status, 403, 'not their request'); assert.equal((await ring('tok.ali', CALL)).status, 403); assert.equal((await ring('tok.ali', 'x')).status, 400); assert.equal((await ring('bad', BOOKING)).status, 401);
  assert.ok(sbState.reads.every(x => x.startsWith(USER['tok.ali']) || x.startsWith(USER['tok.host'])), 'the request is read as the person, never with the service key');
  sbState.reads = []; assert.deepEqual([(await ring('tok.ali', BOOKING)).status], [200]); await later(); assert.ok(sbState.reads.slice(1).every(x => x.includes(USER['tok.host'])) && sbState.reads.length === 3, 'the scholar is rung');
});

test('end and remove: host database functions as the person, then LiveKit; a LiveKit failure leaves it to the reconciler', async () => {
  reset(); const a = await app(fullEnv());
  let r = await a.post('/api/v1/calls/end', { token: 'tok.host', json: { call_id: GCALL } });
  assert.deepEqual(await r.json(), { ok: true, media: 'ended' });
  assert.deepEqual(sbState.calls[0], { fn: 'call_end_all', a: { p_call: GCALL }, as: USER['tok.host'], apikey: ANON });
  assert.deepEqual(lkState.ops.at(-1), { method: 'DeleteRoom', body: { room: 'test-' + GROOM }, grants: { roomCreate: true } });
  lkState.failDelete = true;
  r = await a.post('/api/v1/calls/end', { token: 'tok.host', json: { call_id: GCALL } });
  assert.deepEqual(await r.json(), { ok: true, media: 'pending' });
  reset();
  r = await a.post('/api/v1/calls/remove', { token: 'tok.host', json: { call_id: GCALL, participant: PID } });
  assert.deepEqual(await r.json(), { ok: true, media: 'removed' });
  assert.deepEqual(sbState.calls[0], { fn: 'call_remove', a: { p_call: GCALL, p_participant: PID }, as: USER['tok.host'], apikey: ANON });
  assert.deepEqual(lkState.ops.at(-1), { method: 'RemoveParticipant', body: { room: 'test-' + GROOM, identity: 'p_' + PID }, grants: { roomAdmin: true, room: 'test-' + GROOM } });
  sbState.fail = 'FORBIDDEN'; lkState.ops = [];
  assert.equal((await a.post('/api/v1/calls/remove', { token: 'tok.ali', json: { call_id: GCALL, participant: PID } })).status, 403);
  assert.equal(lkState.ops.length, 0, 'a refused remove never reaches LiveKit');
});

test('A8: fallback - only with CALLS_FALLBACK=jitsi, same booking rules, only a Jitsi room of this booking', async () => {
  reset(); const a = await app(fullEnv());
  const r = await a.post('/api/v1/calls/fallback', { token: 'tok.ali', json: { consultation_id: BOOKING, video: false } });
  assert.deepEqual(await r.json(), { url: `https://meet.jit.si/alfrzo-ilm-${MEETING}` });
  assert.deepEqual(sbState.calls[0], { fn: 'call_fallback_room', a: { p_consultation: BOOKING, p_video: false }, as: USER['tok.ali'], apikey: ANON });
  assert.equal((await a.post('/api/v1/calls/fallback', { token: 'tok.ali', json: { consultation_id: BOOKING, video: 'yes' } })).status, 400);
  sbState.fail = 'CALL_NOT_ALLOWED';
  assert.equal((await a.post('/api/v1/calls/fallback', { token: 'tok.ali', json: { consultation_id: BOOKING } })).status, 403);
  const none = await app(fullEnv({ CALLS_FALLBACK: 'none' }));
  assert.equal((await none.post('/api/v1/calls/fallback', { token: 'tok.ali', json: { consultation_id: BOOKING } })).status, 503);
});

test('A10: with only the Jitsi fallback configured, token / end / remove stay off', async () => {
  reset(); const a = await app({ SUPABASE_URL: `http://127.0.0.1:${sbPort}`, SUPABASE_ANON_KEY: ANON, CALLS_FALLBACK: 'jitsi', ...LIMITS });
  for (const ep of ['token', 'end', 'remove']) assert.equal((await a.post('/api/v1/calls/' + ep, { token: 'tok.ali', json: { call_id: CALL } })).status, 503, ep);
  assert.equal((await a.post('/api/v1/calls/fallback', { token: 'tok.ali', json: { consultation_id: BOOKING } })).status, 200);
});

// ---------------- rate limits ----------------
test('R: per-IP limit before the login check, failed-login limit, per-person limit', async () => {
  reset();
  const ipApp = await app(fullEnv({ CALLS_RATE_IP_PER_MIN: '3' }));
  for (let i = 0; i < 3; i++) await ipApp.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } });
  const before = sbState.authCalls;
  assert.equal((await ipApp.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).status, 429);
  assert.equal(sbState.authCalls, before, 'refused before Supabase is asked');
  reset();
  const failApp = await app(fullEnv({ CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN: '2' }));
  for (let i = 0; i < 2; i++) assert.equal((await failApp.post('/api/v1/calls/token', { token: 'tok.bad', json: {} })).status, 401);
  assert.equal((await failApp.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).status, 429, 'after 2 failed logins');
  reset();
  const pApp = await app(fullEnv({ CALLS_RATE_PERSON_PER_MIN: '2' }));
  for (let i = 0; i < 2; i++) assert.equal((await pApp.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).status, 200);
  assert.equal((await pApp.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).status, 429);
  assert.equal((await pApp.post('/api/v1/calls/end', { token: 'tok.ali', json: { call_id: CALL } })).status, 200, 'per endpoint');
});

test('limiter: IPv4-mapped and compressed IPv6 normalised, /64 grouping, bounded size with coarse overflow', () => {
  assert.equal(ipKeys('::ffff:203.0.113.7').key, 'v4:203.0.113.7');
  assert.equal(ipKeys('2001:db8:1:2:aaaa::1').key, ipKeys('2001:0db8:0001:0002:ffff:ffff:ffff:ffff').key, 'same /64');
  assert.notEqual(ipKeys('2001:db8:1:2::1').key, ipKeys('2001:db8:1:3::1').key);
  assert.equal(ipKeys('2001:db8:1:2::1').coarse, ipKeys('2001:db8:1:3::1').coarse, 'same /48');
  const l = new BoundedLimiter(100);
  for (let i = 0; i < 1000; i++) l.take(`v6:2001:db8:${i}`, 'v6n:2001:db8', 1000000, 60000);
  assert.ok(l.size <= 101, `bounded: ${l.size}`);
  l.stop();
});

// ---------------- secrets in logs ----------------
test('A7: no LiveKit secret, API key, service key or issued token appears in any log line', async () => {
  reset(); logs.length = 0; const a = await app(fullEnv());
  lkState.failDelete = true;
  const t = await (await a.post('/api/v1/calls/token', { token: 'tok.ali', json: { call_id: CALL } })).json();
  await a.post('/api/v1/calls/end', { token: 'tok.host', json: { call_id: GCALL } });
  const all = logs.join('\n');
  for (const s of [LK_SECRET, SERVICE, t.token, 'tok.ali', 'tok.host']) assert.ok(!all.includes(s), 'not logged');
});

// ---------------- reconciler ----------------
function fakeLk(rooms) {
  const ops = [];
  return { ops, listRooms: async () => Object.keys(rooms), listParticipants: async r => rooms[r],
    deleteRoom: async r => { ops.push(['delete', r]); }, removeParticipant: async (r, i) => { ops.push(['remove', r, i]); } };
}
const recCfg = { calls: { roomPrefix: 'test-', reconcileConfirm: 2, reconcileIntervalS: 30 } };
test('reconciler: prefix isolation, unknown untouched (first sweeps), ended rooms deleted, removal only after the confirmation count', async () => {
  const live = 'test-' + ROOM, ended = 'test-' + GROOM, unknown = 'test-c_' + 'c'.repeat(32), foreign = 'prod-c_' + 'd'.repeat(32), odd = 'test-other';
  const lk = fakeLk({ [live]: ['p_' + PID, 'p_' + CALL, 'intruder'], [ended]: ['p_' + PID], [unknown]: ['p_' + PID], [foreign]: ['p_' + PID], [odd]: ['x'] });
  const asked = [];
  const status = async names => { asked.push(names); return [
    { room: ROOM, known: true, live: true, seconds_remaining: 600, allowed_participants: [PID] },
    { room: GROOM, known: true, live: false, seconds_remaining: 0, allowed_participants: [] },
    { room: 'c_' + 'c'.repeat(32), known: false, live: false, seconds_remaining: null, allowed_participants: [] }]; };
  const rec = reconciler(recCfg, { lk, roomStatus: status, log: logSink });
  await rec.sweep();
  assert.deepEqual(asked[0].sort(), [GROOM, ROOM, 'c_' + 'c'.repeat(32)].sort(), 'only this environment\'s rooms, without prefix');
  assert.deepEqual(lk.ops.sort(), [['delete', ended], ['remove', live, 'intruder']].sort(), 'first sweep: ended room + foreign identity only');
  lk.ops.length = 0; await rec.sweep();
  assert.ok(lk.ops.some(o => o[0] === 'remove' && o[2] === 'p_' + CALL), 'not-allowed participant removed after 2 confirmations');
  assert.ok(!lk.ops.some(o => o[1] === unknown || o[1] === foreign || o[1] === odd), 'unknown (2 sweeps < N), foreign and odd rooms not touched');
  assert.ok(!lk.ops.some(o => o[2] === 'p_' + PID), 'allowed participant never removed');
});

test('reconciler: database outage removes nobody; only known deadlines are enforced; recovery', async () => {
  const live = 'test-' + ROOM;
  const lk = fakeLk({ [live]: ['p_' + PID, 'p_' + CALL] });
  let t = 0, db = 'ok';
  const status = async () => { if (db === 'down') throw new Error('down'); return [{ room: ROOM, known: true, live: true, seconds_remaining: 60, allowed_participants: [PID] }]; };
  const rec = reconciler(recCfg, { lk, roomStatus: status, log: logSink, now: () => t });
  await rec.sweep();                                    // deadline known: t + 60 s; p_CALL missed once
  db = 'down'; t = 30_000; await rec.sweep();
  assert.deepEqual(lk.ops, [], 'outage before the deadline: nothing removed or deleted');
  t = 61_000; await rec.sweep();
  assert.deepEqual(lk.ops, [['delete', live]], 'outage after the known deadline: room ended');
  db = 'ok'; lk.ops.length = 0; t = 62_000; await rec.sweep(); await rec.sweep();
  assert.ok(lk.ops.some(o => o[2] === 'p_' + CALL), 'after recovery the not-allowed participant is removed (confirmations count only successful sweeps)');
  assert.ok(rec.stats.dbFailures >= 2);
});

test('reconciler: one sweep at a time', async () => {
  let release; const gate = new Promise(r => (release = r));
  const lk = { listRooms: async () => { await gate; return []; }, listParticipants: async () => [], deleteRoom: async () => {}, removeParticipant: async () => {} };
  const rec = reconciler(recCfg, { lk, roomStatus: async () => [], log: logSink });
  const first = rec.sweep(); await rec.sweep();
  assert.equal(rec.stats.skipped, 1); release(); await first;
});

// ---------------- S4: orphan rooms (call row gone, e.g. account deletion cascade) ----------------
const ORPHAN = 'c_' + 'e'.repeat(32), LIVE2 = 'c_' + '9'.repeat(32);
// a controllable world: LiveKit rooms, the database answer, and the monotonic clock
function orphanWorld() {
  const w = { t: 0, db: 'ok', rows: null, lkList: 'ok', failParts: new Set(), ops: [] };
  w.rooms = { ['test-' + ORPHAN]: ['p_' + PID], ['test-' + LIVE2]: ['p_' + CALL], ['prod-' + ORPHAN]: ['p_' + PID], ['test-c_short']: [] };
  w.lk = { listRooms: async () => { if (w.lkList !== 'ok') throw new Error('lk'); return Object.keys(w.rooms); },
    listParticipants: async r => { if (w.failParts.has(r)) throw new Error('lk'); return w.rooms[r]; },
    deleteRoom: async r => { w.ops.push(['delete', r]); delete w.rooms[r]; }, removeParticipant: async (r, i) => { w.ops.push(['remove', r, i]); } };
  w.status = async names => {
    if (w.db === 'down') throw new Error('db down');
    if (w.rows) return w.rows(names);
    return names.map(n => n === LIVE2 ? { room: n, known: true, live: true, seconds_remaining: 3600, allowed_participants: [CALL] }
                                      : { room: n, known: false, live: false, seconds_remaining: null, allowed_participants: [] });
  };
  w.rec = reconciler(recCfg, { lk: w.lk, roomStatus: w.status, log: logSink, now: () => w.t });
  w.step = async (dt = 60_000) => { w.t += dt; await w.rec.sweep(); };
  w.deleted = r => w.ops.some(o => o[0] === 'delete' && o[1] === r);
  return w;
}

test('S4: N and the time floor are as documented (3 sweeps, 2 minutes)', () => {
  assert.equal(UNKNOWN_SWEEPS, 3); assert.equal(UNKNOWN_MIN_AGE_MS, 120_000);
});

test('S4: first unknown sweep and N-1 sweeps delete nothing; the Nth qualifying sweep deletes the orphan only', async () => {
  const w = orphanWorld();
  await w.step(0);               assert.equal(w.ops.length, 0, 'sweep 1');
  await w.step();                assert.equal(w.ops.length, 0, `sweep 2 = N-1`);
  await w.step();
  assert.deepEqual(w.ops, [['delete', 'test-' + ORPHAN]], 'sweep 3 (N), 120 s after the first: only the orphan');
  assert.ok(!w.deleted('prod-' + ORPHAN), 'another environment\'s prefix: never');
  assert.ok(!w.deleted('test-c_short'), 'a name outside the room format: never');
  assert.ok(!w.deleted('test-' + LIVE2), 'known live room: never');
  assert.equal(w.rec.stats.orphansDeleted, 1);
});

test('S4: N sweeps faster than the 2-minute floor are not enough', async () => {
  const w = orphanWorld();
  await w.step(0); await w.step(10_000); await w.step(10_000); await w.step(10_000);
  assert.equal(w.ops.length, 0, '4 sweeps within 30 s: still waiting');
  await w.step(91_000);
  assert.ok(w.deleted('test-' + ORPHAN), 'deleted once 2 minutes have passed since the first report');
});

test('S4: a database outage between sweeps resets the count (never a confirmation)', async () => {
  const w = orphanWorld();
  await w.step(0); await w.step();
  w.db = 'down'; await w.step(); await w.step();
  assert.equal(w.ops.length, 0, 'during the outage nothing is deleted');
  w.db = 'ok'; await w.step(); await w.step();
  assert.equal(w.ops.length, 0, 'after recovery the count starts again: 2 sweeps < N');
  await w.step();
  assert.ok(w.deleted('test-' + ORPHAN), 'recovery: deleted after N new qualifying sweeps');
});

test('S4: incomplete or malformed snapshots reset the count', async () => {
  for (const bad of [
    names => names.filter(n => n !== ORPHAN).map(n => ({ room: n, known: true, live: true, seconds_remaining: 60, allowed_participants: [CALL] })),   // row missing
    names => names.map(n => ({ room: n, known: n === LIVE2 ? true : null, live: false, allowed_participants: [] })),                                       // known not boolean
    names => [...names, names[0]].map(n => ({ room: n, known: false })),                                                                                     // duplicate rows
    names => names.map(n => ({ room: n.toUpperCase(), known: false })),                                                                                      // rows for other names
  ]) {
    const w = orphanWorld();
    await w.step(0); await w.step();
    w.rows = bad; await w.step(); await w.step();
    w.rows = null; await w.step(); await w.step();
    assert.ok(!w.deleted('test-' + ORPHAN), 'no deletion: the bad snapshot broke the series');
    assert.ok(w.rec.stats.incomplete >= 1 || w.rec.stats.dbFailures >= 1);
    await w.step();
    assert.ok(w.deleted('test-' + ORPHAN), 'N fresh qualifying sweeps afterwards: deleted');
  }
});

test('S4: a failed LiveKit listing resets the count; a known room is never an orphan; deletion is idempotent', async () => {
  const w = orphanWorld();
  await w.step(0); await w.step();
  w.lkList = 'down'; await w.step();                                  // rooms could not be listed
  w.lkList = 'ok'; w.failParts.add('test-' + ORPHAN); await w.step();   // this room's participants could not be listed
  w.failParts.clear(); await w.step(); await w.step();
  assert.equal(w.ops.length, 0, 'series restarted twice');
  // the call row comes back (known): the series is dropped for good
  w.rows = names => names.map(n => ({ room: n, known: true, live: true, seconds_remaining: 600, allowed_participants: [PID, CALL] }));
  await w.step(); w.rows = null; await w.step(); await w.step();
  assert.equal(w.ops.length, 0, 'known in between: count reset again');
  await w.step();
  assert.deepEqual(w.ops, [['delete', 'test-' + ORPHAN]]);
  await w.step(); await w.step(); await w.step(); await w.step();
  assert.equal(w.ops.length, 1, 'repeated reconciliation: the gone room is not touched again, nothing else deleted');
  assert.ok(!w.ops.some(o => o[0] === 'remove'), 'never removes the allowed participant of the known room');
});

test('S4: a DeleteRoom failure is retried only on a later qualifying sweep', async () => {
  const w = orphanWorld();
  let fail = true; const del = w.lk.deleteRoom;
  w.lk.deleteRoom = async r => { if (fail) throw new Error('lk 503'); return del(r); };
  await w.step(0); await w.step(); await w.step();
  assert.equal(w.ops.length, 0, 'delete failed');
  w.db = 'down'; await w.step(); w.db = 'ok';
  fail = false; await w.step();
  assert.equal(w.ops.length, 0, 'the outage reset the series: no retry on the first sweep after it');
  await w.step(); await w.step();
  assert.ok(w.deleted('test-' + ORPHAN));
});

test('leave: a page that is closed during a call hangs up with the login of that person; nothing else is asked or told', async () => {
  reset(); const a = await app(fullEnv());
  const r = await a.post('/api/v1/calls/leave', { token: 'tok.ali', json: { call_id: CALL } }); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true });
  assert.deepEqual(sbState.calls, [{ fn: 'call_hangup', a: { p_call: CALL }, as: USER['tok.ali'], apikey: ANON }]); assert.deepEqual(lkState.ops, []);
  assert.equal((await a.post('/api/v1/calls/leave', { json: { call_id: CALL } })).status, 401); assert.equal((await a.post('/api/v1/calls/leave', { token: 'tok.ali', json: { call_id: 'x' } })).status, 400);
  assert.equal((await a.post('/api/v1/calls/leave', { token: 'tok.ali', method: 'GET' })).status, 405); assert.equal(sbState.calls.length, 1);
});
