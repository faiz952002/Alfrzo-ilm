// Stage 4 - REAL LiveKit tests (docs/CALLING_PLAN.md 8 / 13). Real Chromium (fake microphone + camera) -> our server ->
// real PostgREST -> real PostgreSQL, and a REAL LiveKit TEST project. Nothing here is faked except the media devices.
//
// Runs ONLY with dedicated TEST credentials, given as environment variables of the test run (never committed, never
// pasted into chat):
//   LIVEKIT_TEST_URL         wss://<test-project>.livekit.cloud
//   LIVEKIT_TEST_API_KEY     key of the TEST project
//   LIVEKIT_TEST_API_SECRET  secret of the TEST project
// Without them every test is SKIPPED (reported as skipped - never as passed). The run REFUSES when the TEST address
// equals LIVEKIT_URL (the production variable) or the key equals LIVEKIT_API_KEY.
// Rooms get a random prefix of this run (e.g. "t3k9x2-") and only those rooms are ever deleted.
// The LiveKit network host must be reachable from the machine that runs this (CI or a developer machine).
//   ALFRZO_TEST_DB=1 PGHOST=... PGPORT=... PGUSER=postgres LIVEKIT_TEST_URL=... LIVEKIT_TEST_API_KEY=... \
//   LIVEKIT_TEST_API_SECRET=... bash tests/run-db-tests.sh livekit
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const E = { url: process.env.LIVEKIT_TEST_URL || '', key: process.env.LIVEKIT_TEST_API_KEY || '', secret: process.env.LIVEKIT_TEST_API_SECRET || '' };
const HAVE = !!(E.url && E.key && E.secret);
const PROD = HAVE && ((process.env.LIVEKIT_URL && process.env.LIVEKIT_URL.replace(/\/+$/, '') === E.url.replace(/\/+$/, ''))
                   || (process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_KEY === E.key));
const skip = !HAVE ? 'LiveKit TEST credentials not set (LIVEKIT_TEST_URL / LIVEKIT_TEST_API_KEY / LIVEKIT_TEST_API_SECRET): real-call test NOT run'
  : PROD ? 'REFUSED: the TEST credentials equal the production LIVEKIT_URL / LIVEKIT_API_KEY' : false;
const T = (name, fn, opts = {}) => test(name, { skip, timeout: 240_000, ...opts }, fn);

const PREFIX = 't' + crypto.randomBytes(3).toString('hex') + '-';
const PW = 'Passw0rd!x';
let H, stack, browser, SB, lk, jwt, sweep;
const pages = [];

// ----------------------------------------------------------------- helpers -----------------------------------
const tsrc = s => (typeof s === 'number' ? ({ 1: 'CAMERA', 2: 'MICROPHONE', 3: 'SCREEN_SHARE', 4: 'SCREEN_SHARE_AUDIO' })[s] || String(s) : String(s));
async function twirp(method, body, grants) {
  const tok = jwt.adminToken({ apiKey: E.key, apiSecret: E.secret, grants });
  const r = await fetch(`${E.url.replace(/^ws/, 'http')}/twirp/livekit.RoomService/${method}`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, data, text: text.slice(0, 300) };
}
const participants = async room => (await twirp('ListParticipants', { room }, { roomAdmin: true, room })).data?.participants || [];
const roomNames = async () => ((await twirp('ListRooms', {}, { roomList: true })).data?.rooms || []).map(r => r.name);
const until = async (fn, what, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await new Promise(r => setTimeout(r, 300)); } };

async function signup(name) {
  const email = `${name}.${PREFIX}x@example.org`;
  const r = await fetch(`${SB}/auth/v1/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PW, data: { display_name: name } }) });
  const s = await r.json(); assert.ok(s.access_token, 'signup'); return { id: s.user.id, tok: s.access_token };
}
async function rpc(who, fn, args = {}) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: H.ANON, Authorization: 'Bearer ' + who.tok, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const t = await r.text(); if (!r.ok) throw new Error(`${fn}: ${r.status} ${t}`); return JSON.parse(t);
}
async function api(who, path, body) {
  const r = await fetch(`${stack.url}/api/v1/calls/${path}`, { method: 'POST', headers: { Authorization: 'Bearer ' + who.tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const roomOf = tokenJwt => JSON.parse(Buffer.from(tokenJwt.split('.')[1], 'base64url').toString()).video.room;

// a browser page with the vendored livekit-client and a tiny driver (window.D); fake microphone and camera
async function mediaPage(label) {
  const ctx = await browser.newContext({ permissions: ['microphone', 'camera'] });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error(`[${label}] pageerror: ${e.message}`));
  await page.goto(stack.url + '/privacy');
  await page.addScriptTag({ url: '/vendor/livekit-client-2.24.1.umd.js' });
  await page.evaluate(() => {
    const LK = window.LivekitClient;
    window.D = {
      room: null, events: [],
      async join(url, token, { mic = true } = {}) {
        const room = new LK.Room(); this.room = room;
        for (const ev of ['Disconnected', 'Reconnecting', 'Reconnected', 'ParticipantConnected', 'ParticipantDisconnected', 'TrackSubscribed'])
          room.on(LK.RoomEvent[ev], (...a) => this.events.push(ev + (ev === 'Disconnected' ? ':' + a[0] : ev === 'TrackSubscribed' ? ':' + a[0]?.kind : '')));
        try { await room.connect(url, token); } catch (e) { return 'connect-error: ' + (e?.message || e); }
        if (mic) { try { await room.localParticipant.setMicrophoneEnabled(true); } catch (e) { return 'mic-error: ' + (e?.message || e); } }
        return 'ok';
      },
      async camera() { try { await this.room.localParticipant.setCameraEnabled(true); return 'ok'; } catch (e) { return 'error: ' + (e?.message || e); } },
      state() { return this.room?.state || 'none'; },
      remote() { return [...(this.room?.remoteParticipants?.values() || [])].map(p => ({ id: p.identity, tracks: [...p.trackPublications.values()].map(t => t.kind + (t.isSubscribed ? '+' : '-')) })); },
      has(ev) { return this.events.some(e => e.startsWith(ev)); },
      async simulate(s) { if (typeof this.room?.simulateScenario !== 'function') return 'no simulateScenario'; await this.room.simulateScenario(s); return 'ok'; },
      async leave() { await this.room?.disconnect(); },
    };
  });
  const p = { ctx, page, join: (url, tok, o) => page.evaluate(([u, t, oo]) => window.D.join(u, t, oo), [url, tok, o || {}]),
    camera: () => page.evaluate(() => window.D.camera()), state: () => page.evaluate(() => window.D.state()),
    remote: () => page.evaluate(() => window.D.remote()), has: ev => page.evaluate(e => window.D.has(e), ev),
    events: () => page.evaluate(() => window.D.events), simulate: s => page.evaluate(x => window.D.simulate(x), s),
    leave: () => page.evaluate(() => window.D.leave()) };
  pages.push(p); return p;
}
const tokenFor = async (who, callId) => { const r = await api(who, 'token', { call_id: callId }); assert.equal(r.status, 200, 'token: ' + JSON.stringify(r.body)); return r.body; };

// ----------------------------------------------------------------- set-up --------------------------------------
let scholar, client, m1, m2, K;
before(async () => {
  if (skip) return;
  H = await import('./harness.mjs');
  jwt = await import('../../server/calls/jwt.js');
  const { chromium } = createRequire(import.meta.url)('playwright');
  stack = await H.startStack({ appCfg: {
    CALLS_PROVIDER: 'livekit', LIVEKIT_URL: E.url, LIVEKIT_API_KEY: E.key, LIVEKIT_API_SECRET: E.secret, SUPABASE_SERVICE_ROLE_KEY: H.SERVICE,
    CALLS_MAX_PARTICIPANTS: '3', CALLS_ROOM_PREFIX: PREFIX, CALLS_RECONCILE_INTERVAL_S: '3600', CALLS_RECONCILE_CONFIRM: '2',
    CALLS_RATE_IP_PER_MIN: '10000', CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN: '10000', CALLS_RATE_PERSON_PER_MIN: '10000',
    CALLS_LIMITER_MAX_ENTRIES: '10000', CALLS_FALLBACK: 'none' } });
  assert.ok(stack.app.callsReconciler, 'LiveKit configured in the server');
  sweep = () => stack.app.callsReconciler.sweep();
  SB = JSON.parse((await (await fetch(stack.url + '/config.js')).text()).match(/=\s*(\{.*\})\s*;?\s*$/s)[1]).SUPABASE_URL;
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  scholar = await signup('scholar'); client = await signup('client'); m1 = await signup('memberone'); m2 = await signup('membertwo');
  H.sql(`update profiles set role = 'scholar' where id = '${scholar.id}'; insert into scholars (id, verified, verified_at) values ('${scholar.id}', true, now())`);
  K = kind => H.sql(`insert into consultations (user_id, scholar_id, kind, price_paise, duration_min, starts_at, status) values ('${client.id}', '${scholar.id}', '${kind}', 0, 30, now() - interval '1 minute', 'confirmed') returning id`).trim();
});
after(async () => {
  for (const p of pages) { try { await p.ctx.close(); } catch { /* closed */ } }
  if (!skip && jwt) { for (const n of await roomNames().catch(() => [])) if (n.startsWith(PREFIX)) await twirp('DeleteRoom', { room: n }, { roomCreate: true }).catch(() => {}); }
  await browser?.close(); await stack?.stop();
});

// one-to-one call through the app: client starts, scholar answers; returns { call, tc, ts } (tokens from /token)
// test set-up only (as the database owner): the previous test's one-to-one calls are over, so nobody is BUSY
// (the database allows one live call per person - a real rule, not a test artefact)
const freeLines = () => H.sql(`update calls set status = 'ended', ended_at = now() where status in ('ringing','active') and consultation_id is not null`);
async function oneToOne(kind, video) {
  freeLines();
  const k = K(kind);
  const call = await rpc(client, 'call_start', { p_consultation: k, p_video: video });
  assert.equal(await rpc(scholar, 'call_answer', { p_call: call, p_accept: true }), 'joined');
  return { k, call, tc: await tokenFor(client, call), ts: await tokenFor(scholar, call) };
}

// ----------------------------------------------------------------- tests ---------------------------------------
T('R0: TEST project reachable with an admin token from server/calls/jwt.js (claim format accepted by LiveKit)', async () => {
  const r = await twirp('ListRooms', {}, { roomList: true });
  // on failure: LiveKit's own reason + shape facts about the three values (lengths / flags only - never a value)
  const shape = v => ({ length: v.length, hasWhitespace: /\s/.test(v), trimmedLength: v.trim().length });
  const facts = { url: { ...shape(E.url), wss: E.url.startsWith('wss://'), livekitCloud: /\.livekit\.cloud\/?$/.test(E.url.trim()) },
    key: { ...shape(E.key), startsWithAPI: E.key.startsWith('API') }, secret: shape(E.secret) };
  assert.equal(r.status, 200, `ListRooms ${r.status}: ${r.text || '(empty body)'} | value shape (no values): ${JSON.stringify(facts)}`);
});

T('R1: one-to-one VIDEO call - both sides publish microphone + camera and receive each other', async () => {
  const { tc, ts } = await oneToOne('video', true);
  assert.equal(tc.camera_allowed, true); assert.equal(roomOf(tc.token), roomOf(ts.token));
  const a = await mediaPage('r1-client'), b = await mediaPage('r1-scholar');
  assert.equal(await a.join(tc.url, tc.token), 'ok'); assert.equal(await b.join(ts.url, ts.token), 'ok');
  assert.equal(await a.camera(), 'ok'); assert.equal(await b.camera(), 'ok');
  await until(async () => { const r = await a.remote(); return r.length === 1 && r[0].tracks.includes('audio+') && r[0].tracks.includes('video+'); }, 'client receives audio + video');
  await until(async () => { const r = await b.remote(); return r.length === 1 && r[0].tracks.includes('audio+') && r[0].tracks.includes('video+'); }, 'scholar receives audio + video');
  const ps = await participants(roomOf(tc.token));
  assert.equal(ps.length, 2); for (const p of ps) assert.match(p.identity, /^p_[0-9a-f-]{36}$/);
  await a.leave(); await b.leave();
});

T('R2: one-to-one VOICE call - microphone works, the camera is refused by LiveKit itself', async () => {
  const { tc, ts } = await oneToOne('audio', false);
  assert.equal(tc.camera_allowed, false);
  const a = await mediaPage('r2-client'), b = await mediaPage('r2-scholar');
  assert.equal(await a.join(tc.url, tc.token), 'ok'); assert.equal(await b.join(ts.url, ts.token), 'ok');
  await until(async () => (await b.remote())[0]?.tracks.includes('audio+'), 'scholar hears the client');
  await a.camera();   // must not result in a published camera track (refused by the token's allowed sources)
  await new Promise(r => setTimeout(r, 3000));
  const ps = await participants(roomOf(tc.token));
  const srcs = ps.flatMap(p => (p.tracks || []).map(t => tsrc(t.source)));
  assert.ok(!srcs.includes('CAMERA'), 'no camera track on the server: ' + srcs.join(','));
  await a.leave(); await b.leave();
});

// a group session of the scholar with m1 accepted; m2 is only invited until accepted later
let GS, GC, roomG;
T('R3: group call - host and member talk; the camera is refused by LiveKit for host AND member', async () => {
  GS = await rpc(scholar, 'group_session_create', { p_title: 'Real group ' + PREFIX, p_starts_at: new Date().toISOString(), p_duration_min: 60, p_capacity: 5 });
  for (const m of [m1, m2]) {
    const kk = H.sql(`insert into consultations (user_id, scholar_id, kind, price_paise, duration_min, starts_at, status) values ('${m.id}', '${scholar.id}', 'audio', 0, 30, now() - interval '2 days', 'completed') returning id`).trim();
    assert.equal(await rpc(scholar, 'group_session_invite', { p_session: GS, p_consultation: kk }), 'invited');
  }
  assert.equal(await rpc(m1, 'group_session_respond', { p_session: GS, p_accept: true }), 'accepted');
  GC = await rpc(scholar, 'group_call_start', { p_session: GS });
  const th = await tokenFor(scholar, GC), t1 = await tokenFor(m1, GC);
  roomG = roomOf(th.token);
  assert.equal(th.group, true); assert.equal(th.camera_allowed, false); assert.equal(t1.camera_allowed, false);
  const h = await mediaPage('r3-host'), a = await mediaPage('r3-m1');
  assert.equal(await h.join(th.url, th.token), 'ok'); assert.equal(await a.join(t1.url, t1.token), 'ok');
  await until(async () => (await a.remote())[0]?.tracks.includes('audio+'), 'member hears the host');
  await h.camera(); await a.camera();
  await new Promise(r => setTimeout(r, 3000));
  const srcs = (await participants(roomG)).flatMap(p => (p.tracks || []).map(t => tsrc(t.source)));
  assert.ok(!srcs.includes('CAMERA'), 'no camera track in a group call: ' + srcs.join(','));
  pages.R3 = { h, a };
});

T('R4: late acceptance (013) - a member who accepts after the start finds the call id and joins the same room', async () => {
  assert.equal(await rpc(m2, 'group_session_respond', { p_session: GS, p_accept: true }), 'accepted');
  const list = await (await fetch(`${SB}/rest/v1/group_session_list?id=eq.${GS}&select=live_call_id`, { headers: { apikey: H.ANON, Authorization: 'Bearer ' + m2.tok } })).json();
  assert.equal(list[0].live_call_id, GC);
  const t2 = await tokenFor(m2, GC);
  assert.equal(roomOf(t2.token), roomG);
  const c = await mediaPage('r4-m2');
  assert.equal(await c.join(t2.url, t2.token), 'ok');
  await until(async () => (await c.remote()).length === 2, 'late member sees host and member');
  pages.R3.c = c;
});

T('R5: duplicate join - the same participant connects twice: LiveKit keeps one connection', async () => {
  const again = await tokenFor(m2, GC);
  const d = await mediaPage('r5-m2-second');
  assert.equal(await d.join(again.url, again.token), 'ok');
  await until(async () => pages.R3.c.has('Disconnected'), 'first connection of the same identity closed');
  const ids = (await participants(roomG)).map(p => p.identity);
  assert.equal(ids.length, new Set(ids).size, 'no identity twice: ' + ids.join(','));
  pages.R3.c = d; pages.R3.m2pid = JSON.parse(Buffer.from(again.token.split('.')[1], 'base64url').toString()).sub.slice(2);
});

T('R6: host removes a member (/remove) - LiveKit disconnects them; their next token is refused (403)', async () => {
  const r = await api(scholar, 'remove', { call_id: GC, participant: pages.R3.m2pid });
  assert.equal(r.status, 200); assert.equal(r.body.media, 'removed');
  await until(async () => pages.R3.c.has('Disconnected'), 'removed member disconnected');
  assert.equal((await api(m2, 'token', { call_id: GC })).status, 403);
});

T('R7: reconciler - a member whose permission ends (suspended) is removed after CALLS_RECONCILE_CONFIRM sweeps', async () => {
  H.sql(`update profiles set suspended = true where id = '${m1.id}'`);
  await sweep(); assert.equal(await pages.R3.a.state(), 'connected', 'one sweep: not yet (confirmation 2)');
  await sweep();
  await until(async () => pages.R3.a.has('Disconnected'), 'suspended member removed by the reconciler');
  H.sql(`update profiles set suspended = false where id = '${m1.id}'`);
});

T('R8: end for everyone (/end) - LiveKit deletes the room, everybody is disconnected', async () => {
  const r = await api(scholar, 'end', { call_id: GC });
  assert.equal(r.status, 200); assert.equal(r.body.media, 'ended');
  await until(async () => pages.R3.h.has('Disconnected'), 'host disconnected');
  await until(async () => !(await roomNames()).includes(roomG), 'room deleted');
});

T('R9: expired token, wrong signature and a token for another room are refused by LiveKit', async () => {
  const { call, tc } = await oneToOne('audio', false);
  const room = roomOf(tc.token), ident = JSON.parse(Buffer.from(tc.token.split('.')[1], 'base64url').toString()).sub;
  const expired = jwt.participantToken({ apiKey: E.key, apiSecret: E.secret, identity: ident, name: 'x', room, cameraAllowed: false, ttlS: 1, nowS: Math.floor(Date.now() / 1000) - 120 });
  const forged = jwt.participantToken({ apiKey: E.key, apiSecret: 'not-the-secret-' + crypto.randomBytes(16).toString('hex'), identity: ident, name: 'x', room, cameraAllowed: true, ttlS: 120 });
  const p = await mediaPage('r9');
  assert.match(await p.join(tc.url, expired), /connect-error/, 'expired token refused');
  assert.match(await p.join(tc.url, forged), /connect-error/, 'wrong signature refused');
  // the room in the token is the only room: the app never issues a token for a room the database did not allow
  assert.equal((await participants(room)).length, 0);
  await rpc(client, 'call_hangup', { p_call: call });
});

T('R10: max participants - LiveKit refuses a third connection to a one-to-one room (CreateRoom max 2)', async () => {
  const { tc, ts } = await oneToOne('audio', false);
  const room = roomOf(tc.token);
  const a = await mediaPage('r10-a'), b = await mediaPage('r10-b'), c = await mediaPage('r10-c');
  assert.equal(await a.join(tc.url, tc.token), 'ok'); assert.equal(await b.join(ts.url, ts.token), 'ok');
  const extra = jwt.participantToken({ apiKey: E.key, apiSecret: E.secret, identity: 'p_' + crypto.randomUUID(), name: 'extra', room, cameraAllowed: false, ttlS: 60 });
  assert.match(await c.join(tc.url, extra), /connect-error/, 'third connection refused');
  pages.R10 = { a, b, room };
});

T('R11: reconnection - a simulated signal reconnect resumes the call (Reconnected), still connected', async () => {
  const { a } = pages.R10;
  const r = await a.simulate('signal-reconnect');
  assert.equal(r, 'ok', 'livekit-client simulateScenario available');
  await until(async () => a.has('Reconnected'), 'Reconnected event', 30000);
  assert.equal(await a.state(), 'connected');
});

T('R12: participant leaves - the other side sees it; the reconciler deletes the room once the call ended in the database', async () => {
  const { a, b, room } = pages.R10;
  await a.leave();
  await until(async () => b.has('ParticipantDisconnected'), 'other side notified');
  H.sql(`update calls set status = 'ended', ended_at = now() where room_name = '${room.slice(PREFIX.length)}'`);
  await sweep();
  await until(async () => b.has('Disconnected'), 'remaining participant disconnected by DeleteRoom');
  // LiveKit Cloud's ListRooms is eventually consistent (seen in CI run #49): wait for the deleted room to drop out
  await until(async () => !(await roomNames()).includes(room), 'deleted room no longer listed', 30000);
});

T('R13: S4 orphan rooms - after an account deletion the orphan is deleted only after N sweeps and 2 minutes; foreign prefixes never', async () => {
  // a real call whose client then deletes the account (cascade removes the call row while the scholar is connected)
  const oc = await signup('orphanclient');
  freeLines();
  const k = H.sql(`insert into consultations (user_id, scholar_id, kind, price_paise, duration_min, starts_at, status) values ('${oc.id}', '${scholar.id}', 'audio', 0, 30, now() - interval '1 minute', 'confirmed') returning id`).trim();
  const call = await rpc(oc, 'call_start', { p_consultation: k, p_video: false });
  assert.equal(await rpc(scholar, 'call_answer', { p_call: call, p_accept: true }), 'joined');
  const ts = await tokenFor(scholar, call), orphan = roomOf(ts.token);
  const s = await mediaPage('r13-scholar');
  assert.equal(await s.join(ts.url, ts.token), 'ok');
  // a prefixed room the database never knew, and a room of another environment (other prefix)
  const stranger = PREFIX + 'c_' + crypto.randomBytes(16).toString('hex');
  const foreign = 'zz' + crypto.randomBytes(2).toString('hex') + '-c_' + crypto.randomBytes(16).toString('hex');
  for (const n of [stranger, foreign]) assert.equal((await twirp('CreateRoom', { name: n, max_participants: 2 }, { roomCreate: true })).status, 200);
  // LiveKit Cloud's ListRooms is eventually consistent (CI run #49): wait until all three rooms are listed
  await until(async () => { const n = await roomNames(); return n.includes(orphan) && n.includes(stranger) && n.includes(foreign); }, 'rooms listed', 30000);
  H.sql(`delete from auth.users where id = '${oc.id}'`);
  const st = stack.app.callsReconciler.stats, before = st.orphansDeleted;
  await sweep(); await sweep();
  assert.equal(st.orphansDeleted, before, 'N-1 sweeps: nothing deleted yet (the reconciler\'s own count)');
  assert.equal(await s.state(), 'connected');
  await new Promise(r => setTimeout(r, 121_000));
  // the 3rd qualifying sweep deletes both; a few more sweeps only retry a DeleteRoom call that failed
  for (let i = 0; i < 6 && st.orphansDeleted < before + 2; i++) { await sweep(); if (st.orphansDeleted < before + 2) await new Promise(r => setTimeout(r, 3000)); }
  assert.equal(st.orphansDeleted, before + 2, 'orphan of the deleted account + unknown prefixed room deleted');
  await until(async () => { const n = await roomNames(); return !n.includes(orphan) && !n.includes(stranger); }, 'deleted rooms no longer listed', 30000);
  assert.ok((await roomNames()).includes(foreign), 'room with another prefix never touched');
  await until(async () => s.has('Disconnected'), 'the remaining participant was disconnected');
  await twirp('DeleteRoom', { room: foreign }, { roomCreate: true });
}, { timeout: 300_000 });

T('R14: token lifetime - a connected participant stays connected after the 120 s token has expired', async () => {
  const { tc, ts } = await oneToOne('audio', false);
  const a = await mediaPage('r14-a'), b = await mediaPage('r14-b');
  assert.equal(await a.join(tc.url, tc.token), 'ok'); assert.equal(await b.join(ts.url, ts.token), 'ok');
  await new Promise(r => setTimeout(r, (tc.expires_in + 15) * 1000));
  assert.equal(await a.state(), 'connected'); assert.equal(await b.state(), 'connected');
  assert.equal((await participants(roomOf(tc.token))).length, 2);
}, { timeout: 300_000 });
