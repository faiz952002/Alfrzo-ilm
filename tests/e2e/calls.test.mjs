// Browser tests for in-app calls (Stage 3): real Chromium -> our server -> real PostgREST -> real PostgreSQL.
// LiveKit itself is NOT real here: the media library is replaced by a recording stand-in (window.LivekitClient) and
// the LiveKit RoomService API by a small local HTTP server. These tests prove the app's own behaviour only
// (which buttons appear, what the database allows, which token rights are asked for, cleanup); real media is
// Stage 4 and stays UNVERIFIED until LiveKit TEST keys exist.
// Run: bash tests/run-db-tests.sh e2ecalls
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { startStack, sql, SERVICE } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const PW = 'Passw0rd!x', SECRET = 'e2e-livekit-secret-0123456789abcdef0123';
let browser, stack, lkServer, lkPort; const lkCalls = []; const errors = [];

// stand-in for livekit-client: records what the app asks for; never touches a camera or microphone
const FAKE_LIB = `(() => {
  const rec = window.__lk = { connects: [], mic: [], micOpts: [], cam: [], disconnects: 0, rooms: [] };
  // test hook: the connection is lost for good (what LiveKit reports with the Disconnected event)
  rec.drop = () => { const r = rec.rooms.at(-1); (r.h.dc || []).slice().forEach(f => f()); };
  class Room {
    constructor(opts) { rec.rooms.push(this); this.opts = opts; this.h = {}; this.localParticipant = { trackPublications: new Map(),
      setMicrophoneEnabled: async (v, o) => { rec.mic.push(v); rec.micOpts.push(o === undefined ? null : o); }, setCameraEnabled: async v => { rec.cam.push(v); } }; }
    on(ev, fn) { (this.h[ev] ||= []).push(fn); return this; }
    removeAllListeners() { this.h = {}; }
    async connect(url, token) { if (window.__lkFail) throw new Error('could not establish signal connection'); rec.connects.push({ url, token }); }
    async disconnect() { rec.disconnects++; }
  }
  window.LivekitClient = { Room, RoomEvent: { TrackSubscribed: 'ts', TrackUnsubscribed: 'tu', Reconnecting: 'rc', Reconnected: 'rd', Disconnected: 'dc' } };
})();`;

const claims = jwt => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
const mk = async who => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  await ctx.route('**/vendor/livekit-client-*.umd.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE_LIB }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${who}] pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${who}] console: ${m.text()}`); });
  return { ctx, page };
};
const go = (page, p) => page.goto(stack.url + p);
const signup = async (page, name, email) => {
  await go(page, '/signup');
  await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
};
const uid = email => sql(`select id from auth.users where email='${email}'`);
const rec = page => page.evaluate(() => window.__lk || null);

const LK_ENV = port => ({
  CALLS_PROVIDER: 'livekit', LIVEKIT_URL: `ws://127.0.0.1:${port}`, LIVEKIT_API_KEY: 'APIe2etest', LIVEKIT_API_SECRET: SECRET,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE, CALLS_MAX_PARTICIPANTS: '10', CALLS_ROOM_PREFIX: 'e2e-', CALLS_RECONCILE_INTERVAL_S: '30',
  CALLS_RECONCILE_CONFIRM: '2', CALLS_RATE_IP_PER_MIN: '1000', CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN: '1000',
  CALLS_RATE_PERSON_PER_MIN: '1000', CALLS_LIMITER_MAX_ENTRIES: '1000', CALLS_FALLBACK: 'jitsi',
});

let client, scholar, K;   // K = confirmed video booking starting now

before(async () => {
  lkServer = http.createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
      const method = req.url.split('/').pop();
      lkCalls.push({ method, auth: req.headers.authorization || '', body: b ? JSON.parse(b) : {} });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(method === 'ListRooms' ? { rooms: [] } : method === 'ListParticipants' ? { participants: [] } : {}));
    });
  });
  lkPort = await new Promise(r => lkServer.listen(0, '127.0.0.1', () => r(lkServer.address().port)));
  stack = await startStack({ appCfg: LK_ENV(lkPort) });
  browser = await chromium.launch();
  client = await mk('client'); scholar = await mk('scholar');
  await signup(client.page, 'Call Client', 'callclient@example.org');
  await signup(scholar.page, 'Call Scholar', 'callscholar@example.org');
  const C = uid('callclient@example.org'), H = uid('callscholar@example.org');
  sql(`insert into scholars (id, verified, verified_at) values ('${H}', true, now()) on conflict (id) do update set verified = true`);
  sql(`update profiles set role = 'scholar' where id = '${H}'`);
  K = sql(`insert into consultations (user_id, scholar_id, kind, price_paise, duration_min, starts_at, status, meeting_room)
           values ('${C}', '${H}', 'video', 0, 30, now() - interval '1 minute', 'confirmed', '0e2e0000aaaa4bbbb8ccc0123456789d') returning id`).trim();
  // reload so loadProfile sees the scholar row
  await go(scholar.page, '/');
});
after(async () => { await browser?.close(); await stack?.stop(); lkServer?.close(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

test('calls on: the server tells the browser only the provider and the LiveKit address, never a key', async () => {
  const cfg = await (await fetch(stack.url + '/config.js')).text();
  assert.match(cfg, /"calls_provider":"livekit"/);
  assert.ok(cfg.includes(`ws://127.0.0.1:${lkPort}`));
  assert.ok(!cfg.includes(SECRET) && !cfg.includes('APIe2etest') && !cfg.includes(SERVICE), 'no LiveKit key, secret or service key in the browser config');
  const csp = (await fetch(stack.url + '/')).headers;
  assert.match(csp.get('permissions-policy') || '', /camera=\(self\)/);
});

test('a confirmed video booking shows in-app voice + video buttons instead of the Jitsi link; video asks for the camera', async () => {
  const { page } = client;
  await go(page, '/consultations'); await page.waitForSelector('button[data-call="video"]');
  assert.equal(await page.locator('button[data-call="voice"]').count(), 1);
  assert.equal(await page.locator('a[href*="alfrzo-ilm-0e2e0000aaaa4bbbb8ccc0123456789d"]').count(), 0, 'no Jitsi link while LiveKit is on');
  lkCalls.length = 0;
  await page.click('button[data-call="video"]');
  await page.waitForFunction(() => window.__lk?.cam?.includes(true));
  const r = await rec(page);
  assert.equal(r.connects.length, 1); assert.equal(r.connects[0].url, `ws://127.0.0.1:${lkPort}`);
  const c = claims(r.connects[0].token);
  assert.equal(c.iss, 'APIe2etest'); assert.match(c.sub, /^p_[0-9a-f-]{36}$/);
  assert.ok(c.exp - c.nbf <= 130, 'short-lived token');
  assert.match(c.video.room, /^e2e-c_[0-9a-f]{32}$/);
  assert.deepEqual([...c.video.canPublishSources].sort(), ['camera', 'microphone']);
  for (const k of ['roomAdmin', 'roomRecord', 'canPublishData', 'canUpdateOwnMetadata', 'hidden']) assert.ok(c.video[k] !== true, k + ' must not be granted');
  assert.deepEqual(r.mic, [true]);
  assert.deepEqual(r.micOpts, [null], 'nothing chosen on /call-test: the library defaults, exactly as before');
  assert.equal(r.rooms[0].opts.audioOutput, undefined);
  const cr = lkCalls.find(x => x.method === 'CreateRoom');
  assert.ok(cr, 'room created through the RoomService API'); assert.equal(cr.body.max_participants, 2); assert.equal(cr.body.name, c.video.room);
  assert.equal(await page.locator('[role=dialog] button', { hasText: 'Camera off' }).count(), 1, 'camera control for 1:1 video');
  assert.ok(!/\bnull\b/.test(await page.locator('[role=dialog]').innerText()), 'no stray "null" text in the call controls');
});

test('the other side sees the incoming call, accepts it and joins the same room', async () => {
  const { page } = scholar;
  await go(page, '/consultations');
  await page.waitForSelector('[role=alertdialog]', { timeout: 15000 });
  assert.match(await page.locator('[role=alertdialog]').innerText(), /Incoming call/);
  // choices saved on /call-test (phone audio fix) are used by the real call on this device
  await page.evaluate(() => localStorage.setItem('askdeen.call.raw', '1'));
  await page.click('[role=alertdialog] button:has-text("Accept")');
  await page.waitForFunction(() => window.__lk?.connects?.length === 1);
  assert.deepEqual((await rec(page)).micOpts, [{ echoCancellation: true, noiseSuppression: false, autoGainControl: false, voiceIsolation: false }]);
  const mine = claims((await rec(page)).connects[0].token), theirs = claims((await rec(client.page)).connects[0].token);
  assert.equal(mine.video.room, theirs.video.room); assert.notEqual(mine.sub, theirs.sub);
  await client.page.waitForFunction(() => /In call/.test(document.querySelector('[role=dialog]')?.textContent || ''), null, { timeout: 10000 });
});

test('connection lost for good: the app asks for a NEW token (database re-check) and rejoins the same room', async () => {
  const { page } = client;
  const before = (await rec(page)).connects.length;
  await page.evaluate(() => window.__lk.drop());
  await page.waitForFunction(n => window.__lk.connects.length === n + 1, before);
  const r = await rec(page);
  assert.equal(claims(r.connects.at(-1).token).video.room, claims(r.connects[0].token).video.room, 'same room');
  assert.equal(claims(r.connects.at(-1).token).sub, claims(r.connects[0].token).sub, 'same participant identity');
  assert.equal(r.rooms.length, 2, 'a fresh room object');
  assert.ok(r.cam.at(-1) === true, 'camera back on for the allowed 1:1 video call');
  await page.waitForFunction(() => /In call/.test(document.querySelector('[role=dialog]')?.textContent || ''));
});

test('leaving ends the 1:1 call for both: overlay gone, room disconnected', async () => {
  await client.page.click('[role=dialog] button:has-text("Leave")');
  await client.page.waitForFunction(() => !document.querySelector('[role=dialog]'));
  assert.ok((await rec(client.page)).disconnects >= 1);
  await scholar.page.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 10000 });
  assert.equal(sql(`select status from calls where consultation_id='${K}' order by created_at desc limit 1`).trim(), 'ended');
});

test('LiveKit fails to connect (1:1): the in-app call is hung up and the booking\'s Jitsi room is offered (CALLS_FALLBACK=jitsi)', async () => {
  const { page, ctx } = client;
  await ctx.route('https://meet.jit.si/**', r => r.fulfill({ contentType: 'text/html', body: '<title>jitsi stub</title>' }));
  await go(page, '/consultations'); await page.waitForSelector('button[data-call="voice"]');
  await page.evaluate(() => { window.__lkFail = true; });
  await page.click('button[data-call="voice"]');
  await page.waitForSelector('[data-call-fallback]');
  assert.equal(await page.locator('[role=dialog]').count(), 0, 'call overlay closed');
  assert.equal(sql(`select count(*) from calls where consultation_id = '${K}' and status in ('ringing','active')`).trim(), '0', 'no live in-app call left (hung up)');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-call-fallback] button:has-text("Open external call")')]);
  await popup.waitForURL(/meet\.jit\.si\/alfrzo-ilm-0e2e0000aaaa4bbbb8ccc0123456789d$/);
  assert.equal(await popup.evaluate(() => window.opener), null, 'no opener reference to the app');
  await popup.close();
  await page.evaluate(() => { window.__lkFail = false; });
});

test('a token for a call the database does not allow is refused with 403 and no database details', async () => {
  const tok = await client.page.evaluate(() => JSON.parse(localStorage.getItem('askdeen.session.v1')).access_token);
  const r = await fetch(stack.url + '/api/v1/calls/token', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ call_id: '00000000-0000-4000-8000-000000000000' }) });
  assert.equal(r.status, 403);
  const body = await r.text(); assert.ok(!/token|PGRST|SQL/i.test(body.replace('"error"', '')), 'no database details: ' + body);
});

test('group session: voice only for everyone - no camera right, no camera control, host can end for all', async () => {
  const S = scholar.page, C = client.page;
  await go(S, '/calls'); await S.waitForSelector('form.card');
  await S.fill('form.card input[maxlength="120"]', 'E2E group');
  const at = new Date(Date.now() + 60000); const local = new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await S.fill('form.card input[type=datetime-local]', local);
  await S.click('form.card button[type=submit]');
  await S.waitForSelector('.card select[aria-label]');
  await S.waitForFunction(() => document.querySelector('.card select[aria-label]').options.length > 1);
  await S.selectOption('.card select[aria-label]', K);
  await S.waitForSelector('.toast:has-text("Invitation sent")');
  await go(C, '/calls'); await C.click('button:has-text("Accept")');
  await C.waitForFunction(() => /accepted/.test(document.body.textContent));
  // the session was planned one minute ahead; move it to now so the host may start it (009 time window)
  sql(`update group_sessions set starts_at = now() - interval '1 minute' where title = 'E2E group'`);
  lkCalls.length = 0;
  await go(S, '/calls'); await S.click('button:has-text("Start call")');
  await S.waitForFunction(() => window.__lk?.connects?.length >= 1);
  const host = claims((await rec(S)).connects.at(-1).token);
  assert.deepEqual(host.video.canPublishSources, ['microphone'], 'host of a group gets the microphone only');
  assert.equal((await rec(S)).cam.length, 0, 'the camera is never switched on in a group');
  assert.equal(await S.locator('[role=dialog] button', { hasText: /Camera/ }).count(), 0);
  assert.match(await S.locator('[role=dialog]').innerText(), /voice only/);
  assert.ok(!/\bnull\b/.test(await S.locator('[role=dialog]').innerText()), 'no stray "null" text in the call controls');
  assert.equal(lkCalls.find(x => x.method === 'CreateRoom')?.body.max_participants, 10);
  await C.waitForSelector('[role=alertdialog]', { timeout: 15000 });
  await C.click('[role=alertdialog] button:has-text("Accept")');
  await C.waitForFunction(() => window.__lk?.connects?.length >= 1);
  const member = claims((await rec(C)).connects.at(-1).token);
  assert.deepEqual(member.video.canPublishSources, ['microphone']); assert.equal(member.video.room, host.video.room);
  assert.equal(await C.locator('[role=dialog] button', { hasText: /Camera|End for everyone/ }).count(), 0, 'members: no camera, no end-for-all');
  // host ends for everyone -> DeleteRoom, both overlays close
  await S.waitForSelector('[role=dialog] button:has-text("End for everyone")');
  await S.click('[role=dialog] button:has-text("End for everyone")');
  await S.waitForFunction(() => !document.querySelector('[role=dialog]'));
  assert.ok(lkCalls.some(x => x.method === 'DeleteRoom' && x.body.room === host.video.room));
  await C.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 10000 });
});

test('late acceptance (migration 013): a member who accepts after the host started finds the call and joins, voice only', async () => {
  const S = scholar.page, C = client.page;
  const H = uid('callscholar@example.org'), CL = uid('callclient@example.org');
  // set-up as the owner: a session that starts now, the client only INVITED (not accepted) when the call starts
  const GS = sql(`insert into group_sessions (host_id, title, starts_at, duration_min, capacity) values ('${H}', 'E2E late', now(), 60, 5) returning id`).trim();
  sql(`insert into group_session_members (session_id, user_id, status, responded_at) values ('${GS}', '${H}', 'accepted', now());
       insert into group_session_members (session_id, user_id, via_consultation) values ('${GS}', '${CL}', '${K}')`);
  const card = p => p.locator('.card', { hasText: 'E2E late' });
  await go(S, '/calls'); await card(S).locator('button:has-text("Start call")').click();
  await S.waitForFunction(() => window.__lk?.connects?.length >= 1);
  const host = claims((await rec(S)).connects.at(-1).token);
  await go(C, '/calls'); await card(C).waitFor();
  assert.equal(await card(C).locator('button:has-text("Join call")').count(), 0, 'invited only: no join button');
  await card(C).locator('button:has-text("Accept")').click();
  await card(C).locator('button:has-text("Join call")').waitFor({ timeout: 10000 });
  await card(C).locator('button:has-text("Join call")').click();
  await C.waitForFunction(() => window.__lk?.connects?.length >= 1);
  const member = claims((await rec(C)).connects.at(-1).token);
  assert.equal(member.video.room, host.video.room, 'the same room as the host');
  assert.deepEqual(member.video.canPublishSources, ['microphone'], 'late member: microphone only');
  assert.equal((await rec(C)).cam.length, 0);
  assert.equal(sql(`select count(*) from call_participants p join calls c on c.id = p.call_id where c.group_session_id = '${GS}' and p.user_id = '${CL}'`).trim(), '1');
  // removed by the host (database state), then the member's connection drops: the rejoin is refused, the call closes
  sql(`update call_participants set status = 'removed', left_at = now() where user_id = '${CL}' and call_id = (select id from calls where group_session_id = '${GS}')`);
  const n = (await rec(C)).connects.length;
  await C.evaluate(() => window.__lk.drop());
  await C.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 10000 });
  assert.equal((await rec(C)).connects.length, n, 'no new connection after the refused token');
  await S.click('[role=dialog] button:has-text("End for everyone")');
  await S.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 10000 });
});

test('call test screen: the microphone level moves, a recording plays back, choices are saved on this device only', async () => {
  // a separate Chromium with the built-in fake microphone (a beeping test signal) and the permission granted
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  try {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
    await ctx.grantPermissions(['microphone'], { origin: stack.url });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    const res = await page.goto(stack.url + '/call-test');
    assert.equal(res.status(), 200, 'a real route (no 404)');
    assert.match(res.headers()['permissions-policy'] || '', /microphone=\(self\)/);
    await page.waitForSelector('button.ct-start'); await page.click('button.ct-start');
    await page.waitForFunction(() => Number(document.querySelector('.ct-meter').getAttribute('aria-valuenow')) > 8, null, { timeout: 10000 });
    await page.waitForSelector('.ct-status.ok'); assert.match(await page.locator('.ct-status').innerText(), /microphone works/);
    assert.ok(await page.locator('#ctmic option').count() >= 2, 'the fake microphone is listed after permission');
    // record 5 s and play back
    await page.click('button.ct-rec'); await page.waitForSelector('audio.ct-play:not([hidden])', { timeout: 12000 });
    assert.ok(await page.evaluate(() => document.querySelector('audio.ct-play').src.startsWith('blob:')), 'the recording stays in the browser');
    // test tone
    await page.click('button.ct-tone'); await page.waitForFunction(() => /beep/.test(document.querySelector('.ct-status').textContent));
    // choices
    const micId = await page.locator('#ctmic option').nth(1).getAttribute('value');
    await page.selectOption('#ctmic', micId); await page.check('#ctraw');
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('askdeen.call.mic'), localStorage.getItem('askdeen.call.raw')]), [micId, '1']);
    assert.deepEqual(await page.evaluate(() => import('/js/audioprefs.js').then(m => m.captureOptions())),
      { deviceId: micId, echoCancellation: true, noiseSuppression: false, autoGainControl: false, voiceIsolation: false });
    // a saved microphone that disappeared: the default one is used again
    await page.evaluate(() => localStorage.setItem('askdeen.call.mic', 'gone-device'));
    await page.reload(); await page.click('button.ct-start'); await page.waitForSelector('.ct-status.ok', { timeout: 10000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('askdeen.call.mic')), null);
    await page.uncheck('#ctraw'); assert.equal(await page.evaluate(() => localStorage.getItem('askdeen.call.raw')), null);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
  // the link is on the calls page (signed in) and in the settings
  await go(client.page, '/calls'); await client.page.waitForSelector('a.ct-link[href="/call-test"]');
  await go(client.page, '/settings'); await client.page.waitForSelector('a.ct-link[href="/call-test"]');
});

test('calls off (default config): the same booking shows the unchanged Jitsi link, /calls says off, no library loaded', async () => {
  // the new server runs on another port (another browser origin): carry the signed-in session over
  const session = await client.page.evaluate(() => localStorage.getItem('askdeen.session.v1'));
  await client.ctx.close(); await scholar.ctx.close();
  await stack.stop();
  stack = await startStack();
  const { ctx, page } = await mk('off');
  await ctx.addInitScript(v => { try { localStorage.setItem('askdeen.session.v1', v); } catch {} }, session);
  await go(page, '/consultations'); await page.waitForSelector('a[href*="alfrzo-ilm-0e2e0000aaaa4bbbb8ccc0123456789d"]');
  assert.equal(await page.locator('button[data-call]').count(), 0);
  await go(page, '/calls'); await page.waitForSelector('p.muted');
  assert.match(await page.locator('main').innerText(), /not switched on/);
  assert.equal(await page.evaluate(() => !!window.LivekitClient), false);
  const h = (await fetch(stack.url + '/')).headers.get('permissions-policy') || '';
  assert.match(h, /camera=\(\)/);
  await ctx.close();
});

test('no uncaught JavaScript errors in the call flows', () => { assert.deepEqual(errors, []); });
