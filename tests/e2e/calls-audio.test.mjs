// Two-way AUDIO through the REAL app screens and a REAL LiveKit server (bug report 2026-12-04: "the other side hears me
// only when I press Mute", "no voice in a video call").
// Two Chromium browsers (Chrome's fake microphone: a beep, and fake camera) use the app exactly like people do: the
// client taps "Voice call" / "Video call", the scholar taps "Accept", then Mute / Unmute / Camera off / Leave. The test
// measures the sound each browser REALLY RECEIVES over WebRTC (inbound-rtp totalAudioEnergy of the peer connections),
// so it fails if audio is not published, not subscribed, or flows while muted.
//
// Needs a LiveKit TEST server (never production), given as environment variables of the run - no value is committed:
//   LIVEKIT_TEST_URL / LIVEKIT_TEST_API_KEY / LIVEKIT_TEST_API_SECRET
// A local server works: `livekit-server --dev` (ws://127.0.0.1:7880, key "devkey"). Without the values every test is
// SKIPPED (shown as skipped, never as passed). The run refuses when they equal LIVEKIT_URL / LIVEKIT_API_KEY.
//   ALFRZO_TEST_DB=1 PGHOST=... PGPORT=... PGUSER=postgres LIVEKIT_TEST_URL=ws://127.0.0.1:7880 \
//   LIVEKIT_TEST_API_KEY=devkey LIVEKIT_TEST_API_SECRET=... bash tests/run-db-tests.sh calls-audio
// This still does NOT replace the phone checks in docs/CALLING_DEVICE_TESTS.md (real microphones, Android, autoplay).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const E = { url: process.env.LIVEKIT_TEST_URL || '', key: process.env.LIVEKIT_TEST_API_KEY || '', secret: process.env.LIVEKIT_TEST_API_SECRET || '' };
const HAVE = !!(E.url && E.key && E.secret);
const PROD = HAVE && ((process.env.LIVEKIT_URL && process.env.LIVEKIT_URL.replace(/\/+$/, '') === E.url.replace(/\/+$/, ''))
                   || (process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_KEY === E.key));
const skip = !HAVE ? 'LiveKit TEST server not set (LIVEKIT_TEST_URL / LIVEKIT_TEST_API_KEY / LIVEKIT_TEST_API_SECRET): real audio test NOT run'
  : PROD ? 'REFUSED: the TEST values equal the production LIVEKIT_URL / LIVEKIT_API_KEY' : false;
const T = (name, fn) => test(name, { skip, timeout: 120_000 }, fn);

const PREFIX = 'a' + crypto.randomBytes(3).toString('hex') + '-';
const PW = 'Passw0rd!x';
let H, jwt, stack, browser, client, scholar, K;
const errors = [];

// every RTCPeerConnection and every captured track of the page is recorded, so the test can read what is really
// received and check that everything is closed after Leave
const PROBE = () => {
  const O = window.RTCPeerConnection; window.__pcs = []; window.__tracks = [];
  window.RTCPeerConnection = class extends O { constructor(...a) { super(...a); window.__pcs.push(this); } };
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async c => { const s = await gum(c); window.__tracks.push(...s.getTracks()); return s; };
};
async function mk(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone', 'camera'] });
  await ctx.addInitScript(() => { try { localStorage.setItem('askdeen.lang', 'en'); } catch {} });
  await ctx.addInitScript(PROBE);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`[${who}] pageerror: ${e.message}`));
  return { ctx, page };
}
const go = (page, p) => page.goto(stack.url + p);
async function signup(page, name, email) {
  await go(page, '/signup');
  await page.fill('#nm', name); await page.fill('#em', email); await page.fill('#pw', PW); await page.check('#ag');
  await page.click('form button[type=submit]'); await page.waitForFunction(() => location.pathname === '/', null, { timeout: 8000 });
}
// sound energy received by this page so far (all inbound audio of all its peer connections)
const energy = page => page.evaluate(async () => {
  let e = 0;
  for (const pc of window.__pcs) { if (pc.connectionState === 'closed') continue; (await pc.getStats()).forEach(s => { if (s.type === 'inbound-rtp' && s.kind === 'audio') e += s.totalAudioEnergy || 0; }); }
  return e;
});
const videoFrames = page => page.evaluate(async () => {
  let f = 0;
  for (const pc of window.__pcs) { if (pc.connectionState === 'closed') continue; (await pc.getStats()).forEach(s => { if (s.type === 'inbound-rtp' && s.kind === 'video') f += s.framesDecoded || 0; }); }
  return f;
});
// what each side hears during the next `ms` milliseconds
async function hears(ms = 3000) {
  await new Promise(r => setTimeout(r, 800));   // let audio already on the way (jitter buffer) play out
  const a0 = await energy(client.page), b0 = await energy(scholar.page);
  await new Promise(r => setTimeout(r, ms));
  return { client: (await energy(client.page)) - a0, scholar: (await energy(scholar.page)) - b0 };
}
const until = async (fn, what, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout: ' + what); await new Promise(r => setTimeout(r, 300)); } };
// "hears" = the fake microphone's beep (measured ~0.5-1.0 per 3 s); "silent" = under 1 % of that. A muted microphone
// measured 0-0.002 on a local server: only what was already buffered when Mute was pressed (hears() waits it out).
const LOUD = 0.05, QUIET = 0.005;
// the audio has to actually PLAY: the app's <audio> element for the other side exists and is not paused/muted
const playing = page => page.evaluate(() => [...document.querySelectorAll('[role=dialog] audio')].map(a => ({ paused: a.paused, muted: a.muted, live: !!a.srcObject })));
const micBtn = page => page.locator('[role=dialog] button[data-mic]');
const micIs = (page, v) => page.waitForFunction(x => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === x, v);

async function startCall(kind) {
  H.sql(`update calls set status = 'ended', ended_at = now() where status in ('ringing','active')`);
  await go(scholar.page, '/consultations');
  await go(client.page, '/consultations'); await client.page.waitForSelector(`button[data-call="${kind}"]`);
  await client.page.click(`button[data-call="${kind}"]`);
  await scholar.page.waitForSelector('[role=alertdialog]', { timeout: 20000 });
  await scholar.page.click('[role=alertdialog] button:has-text("Accept")');
  for (const p of [client.page, scholar.page]) {
    await p.waitForFunction(() => /In call/.test(document.querySelector('[role=dialog]')?.textContent || ''), null, { timeout: 20000 });
    await until(async () => (await playing(p)).some(a => a.live), 'the other side\'s audio element');
  }
}

before(async () => {
  if (skip) return;
  H = await import('./harness.mjs');
  jwt = await import('../../server/calls/jwt.js');
  const { chromium } = createRequire(import.meta.url)('playwright');
  stack = await H.startStack({ appCfg: {
    CALLS_PROVIDER: 'livekit', LIVEKIT_URL: E.url, LIVEKIT_API_KEY: E.key, LIVEKIT_API_SECRET: E.secret, SUPABASE_SERVICE_ROLE_KEY: H.SERVICE,
    CALLS_MAX_PARTICIPANTS: '10', CALLS_ROOM_PREFIX: PREFIX, CALLS_RECONCILE_INTERVAL_S: '3600', CALLS_RECONCILE_CONFIRM: '2',
    CALLS_RATE_IP_PER_MIN: '10000', CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN: '10000', CALLS_RATE_PERSON_PER_MIN: '10000',
    CALLS_LIMITER_MAX_ENTRIES: '10000', CALLS_FALLBACK: 'none' } });
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  client = await mk('client'); scholar = await mk('scholar');
  await signup(client.page, 'Audio Client', `aclient.${PREFIX}x@example.org`);
  await signup(scholar.page, 'Audio Scholar', `ascholar.${PREFIX}x@example.org`);
  const uid = e => H.sql(`select id from auth.users where email='${e}'`).trim();
  const C = uid(`aclient.${PREFIX}x@example.org`), S = uid(`ascholar.${PREFIX}x@example.org`);
  H.sql(`insert into scholars (id, verified, verified_at) values ('${S}', true, now()) on conflict (id) do update set verified = true`);
  H.sql(`update profiles set role = 'scholar' where id = '${S}'`);
  K = H.sql(`insert into consultations (user_id, scholar_id, kind, price_paise, duration_min, starts_at, status)
             values ('${C}', '${S}', 'video', 0, 60, now() - interval '1 minute', 'confirmed') returning id`).trim();
  await go(scholar.page, '/');
});
after(async () => { await browser?.close(); await stack?.stop(); if (errors.length) console.log('ERRORS SEEN:\n' + errors.join('\n')); });

T('A1-A4: voice call - both hear each other; Mute silences ONLY my outgoing audio; Unmute restores it; each side independent', async () => {
  await startCall('voice');
  let s = await hears();
  assert.ok(s.scholar > LOUD, `1. client mic ON -> scholar hears (${s.scholar})`);
  assert.ok(s.client > LOUD, `scholar mic ON -> client hears (${s.client})`);
  for (const p of [client.page, scholar.page]) assert.ok((await playing(p)).every(a => !a.paused && !a.muted), 'remote audio element plays');

  await micBtn(client.page).click(); await micIs(client.page, 'off');
  s = await hears();
  assert.ok(s.scholar < QUIET, `2. client muted -> scholar hears nothing (${s.scholar})`);
  assert.ok(s.client > LOUD, `client muted -> client still hears the scholar (${s.client})`);

  await micBtn(client.page).click(); await micIs(client.page, 'on');
  s = await hears();
  assert.ok(s.scholar > LOUD, `3. client unmuted -> scholar hears again (${s.scholar})`);

  await micBtn(scholar.page).click(); await micIs(scholar.page, 'off');
  s = await hears();
  assert.ok(s.client < QUIET, `4. scholar muted -> client hears nothing (${s.client})`);
  assert.ok(s.scholar > LOUD, `scholar muted -> scholar still hears the client (${s.scholar})`);
  await micBtn(scholar.page).click(); await micIs(scholar.page, 'on');
  s = await hears();
  assert.ok(s.client > LOUD && s.scholar > LOUD, `both unmuted -> two-way audio (${JSON.stringify(s)})`);
  // the other side's mute is shown: told apart from "I hear nothing"
  await micBtn(scholar.page).click(); await micIs(scholar.page, 'off');
  await client.page.waitForFunction(() => /turned off their microphone/.test(document.querySelector('[role=dialog] .call-remote')?.textContent || ''));
  await micBtn(scholar.page).click(); await micIs(scholar.page, 'on');
  await client.page.waitForFunction(() => (document.querySelector('[role=dialog] .call-remote')?.textContent || '') === '');
});

T('A8: connection lost for good (LiveKit removes the participant): the app rejoins and audio flows again both ways', async () => {
  const room = H.sql(`select room_name from calls where consultation_id = '${K}' and status = 'active' order by created_at desc limit 1`).trim();
  const fullRoom = PREFIX + room;
  const id = 'p_' + H.sql(`select id from call_participants where call_id = (select id from calls where consultation_id = '${K}' and status = 'active' order by created_at desc limit 1) and user_id = (select user_id from consultations where id = '${K}')`).trim();
  const tok = jwt.adminToken({ apiKey: E.key, apiSecret: E.secret, grants: { roomAdmin: true, room: fullRoom } });
  const r = await fetch(`${E.url.replace(/^ws/, 'http')}/twirp/livekit.RoomService/RemoveParticipant`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify({ room: fullRoom, identity: id }) });
  assert.equal(r.status, 200, 'RemoveParticipant: ' + (await r.text()).slice(0, 200));
  await client.page.waitForFunction(() => /Reconnecting/.test(document.querySelector('[role=dialog]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  await client.page.waitForFunction(() => /In call/.test(document.querySelector('[role=dialog]')?.textContent || ''), null, { timeout: 30000 });
  await until(async () => (await hears(2000)).scholar > LOUD, 'scholar hears the client after the rejoin', 30000);
  await until(async () => (await hears(2000)).client > LOUD, 'client hears the scholar after the rejoin', 30000);
  assert.equal(await client.page.locator('[role=dialog] audio').count(), 1, 'one audio element after the rejoin (no duplicate)');
});

T('A10 (voice): Leave - both sides close every connection and stop the microphone', async () => {
  await client.page.click('[role=dialog] button:has-text("Leave")');
  for (const p of [client.page, scholar.page]) {
    await p.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 15000 });
    await until(() => p.evaluate(() => window.__pcs.every(pc => pc.connectionState === 'closed' || pc.signalingState === 'closed')), 'all peer connections closed');
    assert.ok(await p.evaluate(() => window.__tracks.length > 0 && window.__tracks.every(t => t.readyState === 'ended')), 'microphone (and camera) released');
    assert.equal(await p.locator('audio, video').count(), 0, 'no media element left');
  }
});

T('A5-A7: video call - two-way audio WITH video; camera OFF and ON again never interrupt the audio', async () => {
  await startCall('video');
  await until(async () => (await videoFrames(scholar.page)) > 10, 'scholar sees the client', 20000);
  let s = await hears();
  assert.ok(s.scholar > LOUD && s.client > LOUD, `5. video call: two-way audio (${JSON.stringify(s)})`);
  await client.page.click('[role=dialog] button[data-cam="on"]'); await client.page.waitForSelector('[role=dialog] button[data-cam="off"]');
  s = await hears();
  assert.ok(s.scholar > LOUD, `6. camera OFF -> audio continues (${s.scholar})`);
  await client.page.click('[role=dialog] button[data-cam="off"]'); await client.page.waitForSelector('[role=dialog] button[data-cam="on"]');
  const f0 = await videoFrames(scholar.page);
  await until(async () => (await videoFrames(scholar.page)) > f0 + 10, 'video back', 20000);
  s = await hears();
  assert.ok(s.scholar > LOUD, `7. camera ON again -> audio continues (${s.scholar})`);
  // mute in a VIDEO call is the same: only the outgoing microphone
  await micBtn(client.page).click(); await micIs(client.page, 'off');
  s = await hears();
  assert.ok(s.scholar < QUIET && s.client > LOUD, `video call muted -> silent one way only (${JSON.stringify(s)})`);
  const f1 = await videoFrames(scholar.page);
  await until(async () => (await videoFrames(scholar.page)) > f1 + 10, 'video goes on while muted', 20000);
  await micBtn(client.page).click(); await micIs(client.page, 'on');
  s = await hears();
  assert.ok(s.scholar > LOUD, `video call unmuted -> heard again (${s.scholar})`);
});

T('A10 (video): Leave - everything closed and released on both sides', async () => {
  await scholar.page.click('[role=dialog] button:has-text("Leave")');
  for (const p of [client.page, scholar.page]) {
    await p.waitForFunction(() => !document.querySelector('[role=dialog]'), null, { timeout: 15000 });
    await until(() => p.evaluate(() => window.__pcs.every(pc => pc.connectionState === 'closed' || pc.signalingState === 'closed')), 'all peer connections closed');
    assert.ok(await p.evaluate(() => window.__tracks.every(t => t.readyState === 'ended')), 'microphone and camera released');
  }
});

T('no uncaught JavaScript errors', () => { assert.deepEqual(errors, []); });
