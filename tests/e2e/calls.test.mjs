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
  const rec = window.__lk = { connects: [], mic: [], micOpts: [], cam: [], camOpts: [], camNow: null, flips: [], disconnects: 0, rooms: [], stopped: 0, detached: 0, startAudio: 0 };
  const Source = { Microphone: 'microphone', Camera: 'camera', ScreenShare: 'screen_share' };
  const RoomEvent = { TrackSubscribed: 'ts', TrackUnsubscribed: 'tu', Reconnecting: 'rc', Reconnected: 'rd', Disconnected: 'dc',
    TrackMuted: 'tm', TrackUnmuted: 'tum', LocalTrackPublished: 'ltp', LocalTrackUnpublished: 'ltu', AudioPlaybackStatusChanged: 'aps', ConnectionQualityChanged: 'cq' };
  const room = () => rec.rooms.at(-1);
  const fire = (r, ev, ...a) => (r.h[ev] || []).slice().forEach(f => f(...a));
  // test hook: the connection is lost for good (what LiveKit reports with the Disconnected event)
  // like the real library: our tracks are unpublished first (LocalTrackUnpublished), then Disconnected
  rec.drop = () => { const r = room(), st = r.localParticipant.state; r.state = 'disconnected'; st.micPub = st.camPub = false;
    fire(r, RoomEvent.LocalTrackUnpublished, { source: Source.Microphone }, r.localParticipant); fire(r, RoomEvent.Disconnected); };
  // test hooks: the other participant's track arrives / is muted / unmuted
  rec.remote = (kind, id = 'r-' + kind) => {
    const r = room(); const p = r.remote; let t = p.tracks.get(id);
    if (!t) { t = { kind, sid: id, attachedElements: [], attach() { const el = document.createElement(kind); el.dataset.fake = id; this.attachedElements.push(el); return el; },
      detach() { rec.detached++; const els = this.attachedElements; this.attachedElements = []; return els; } };
      p.tracks.set(id, t); p.pubs.set(id, { source: kind === 'audio' ? Source.Microphone : /screen/.test(id) ? Source.ScreenShare : Source.Camera, kind, isMuted: false, track: t }); }
    fire(r, RoomEvent.TrackSubscribed, t, p.pubs.get(id), p);
  };
  rec.remoteMute = (muted, id = 'r-audio') => { const r = room(), p = r.remote, pub = p.pubs.get(id); pub.isMuted = muted; fire(r, muted ? RoomEvent.TrackMuted : RoomEvent.TrackUnmuted, pub, p); };
  // test hooks: whose network is weak; the other side shows a screen
  rec.quality = (q, who) => { const r = room(); fire(r, RoomEvent.ConnectionQualityChanged, q, who === 'me' ? r.localParticipant : r.remote); };
  rec.remoteScreen = () => { rec.remote('video', 'r-screen'); };
  // test hook: the phone itself pauses the microphone (another app, a phone call): LiveKit reports TrackMuted for our track
  rec.localPause = () => { const r = room(), lp = r.localParticipant; lp.state.micMuted = true; fire(r, RoomEvent.TrackMuted, { source: Source.Microphone }, lp); };
  class Room {
    constructor(opts) {
      rec.rooms.push(this); this.opts = opts; this.h = {}; this.canPlaybackAudio = true; this.state = 'disconnected';
      const state = { micPub: false, micMuted: false, camPub: false, camMuted: false };
      const remote = { identity: 'other', tracks: new Map(), pubs: new Map(), get audioTrackPublications() { return new Map([...this.pubs].filter(([, v]) => v.kind === 'audio')); },
        get trackPublications() { return this.pubs; }, getTrackPublication(src) { return [...this.pubs.values()].find(v => v.source === src); } };
      this.remote = remote; this.remoteParticipants = new Map([['other', remote]]);
      const pubs = new Map();
      this.localParticipant = { state,
        get trackPublications() { return pubs; },
        get isMicrophoneEnabled() { return state.micPub && !state.micMuted; },
        get isCameraEnabled() { return state.camPub && !state.camMuted; },
        // the camera track can be restarted with another camera (front / back switch)
        getTrackPublication: src => src === Source.Camera && state.camPub
          ? { videoTrack: {
            // window.__lkCams = a computer's cameras: [{ deviceId, label, busy }]; the browser starts with the first one
            get mediaStreamTrack() { const d = (window.__lkCams || []).find(x => x.deviceId === rec.camNow) || window.__lkCams?.[0]; return d && { label: d.label, getSettings: () => ({ deviceId: d.deviceId }) }; },
            restartTrack: async o => { if (window.__lkFlipError) throw new Error('flip failed'); const id = o?.deviceId?.exact;
              if (id && window.__lkCams?.find(x => x.deviceId === id)?.busy) throw Object.assign(new Error('in use'), { name: 'NotReadableError' });
              if (id) rec.camNow = id; rec.flips.push(id || o?.facingMode); } } } : undefined,
        setMicrophoneEnabled: async (v, o) => {
          rec.mic.push(v); rec.micOpts.push(o === undefined ? null : o);
          if (window.__lkMicError) { const e = new Error('mic failed'); e.name = window.__lkMicError; throw e; }
          if (v && !state.micPub) { state.micPub = true; pubs.set('mic', { track: { stop: () => { rec.stopped++; } } }); }
          state.micMuted = !v;
          (this.h[v ? RoomEvent.TrackUnmuted : RoomEvent.TrackMuted] || []).slice().forEach(f => f({ source: Source.Microphone }, this.localParticipant));
        },
        get isScreenShareEnabled() { return !!state.screen; },
        setScreenShareEnabled: async (v, o) => { (rec.screen ||= []).push([v, o]); if (window.__lkScreenError) throw Object.assign(new Error('x'), { name: window.__lkScreenError }); state.screen = v; },
        setCameraEnabled: async (v, o) => {
          rec.cam.push(v); rec.camOpts.push(o === undefined ? null : o);
          if (window.__lkCamError) { const e = new Error('camera failed'); e.name = window.__lkCamError; throw e; }
          const id = o?.deviceId?.exact, dev = window.__lkCams && (id ? window.__lkCams.find(x => x.deviceId === id) : window.__lkCams[0]);
          if (v && (id || !state.camPub) && dev?.busy) throw Object.assign(new Error('in use'), { name: 'NotReadableError' });
          if (v && id) rec.camNow = id;
          if (v && !state.camPub) { state.camPub = true; pubs.set('cam', { track: { stop: () => { rec.stopped++; } } }); }
          state.camMuted = !v;
        } };
    }
    on(ev, fn) { (this.h[ev] ||= []).push(fn); return this; }
    removeAllListeners() { this.h = {}; }
    async startAudio() { rec.startAudio++; this.canPlaybackAudio = true; }
    async connect(url, token) { if (window.__lkFail) throw new Error('could not establish signal connection'); rec.connects.push({ url, token }); this.state = 'connected'; }
    async disconnect() { rec.disconnects++; }
  }
  window.LivekitClient = { Room, RoomEvent, Track: { Source }, AudioPresets: { speech: { maxBitrate: 24000 } } };
})();`;

const claims = jwt => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
const mk = async who => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('askdeen.lang', 'en'); } catch {}
    // the screen lock of the phone: how many are held now, how often it was asked for
    window.__wake = { held: 0, asked: 0 }; try { Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wake.asked++; window.__wake.held++; const l = new EventTarget(); l.release = async () => { if (l.done) return; l.done = true; window.__wake.held--; l.dispatchEvent(new Event('release')); }; return l; } } }); } catch {}
    // what rings: loops playing now, and vibration
    window.__ring = { on: 0, all: 0, buzz: [] }; const P = AudioContext.prototype, make = P.createBufferSource; navigator.vibrate = x => { window.__ring.buzz.push(x); return true; };
    P.createBufferSource = function () { const n = make.call(this), start = n.start, stop = n.stop; n.start = function (...a) { if (this.loop) { window.__ring.on++; window.__ring.all++; window.__ring.len = this.buffer.duration; } return start.apply(this, a); }; n.stop = function (...a) { if (this.loop) window.__ring.on--; return stop.apply(this, a); }; return n; };
  });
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
  assert.deepEqual([...c.video.canPublishSources].sort(), ['camera', 'microphone', 'screen_share', 'screen_share_audio']);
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
  // it rings and vibrates until it is answered, and the tab says it
  await page.waitForFunction(() => window.__ring.on === 1 && window.__ring.buzz.length >= 1); await page.waitForFunction(() => /Incoming call/.test(document.title));
  // choices saved on /call-test (phone audio fix) are used by the real call on this device
  await page.evaluate(() => localStorage.setItem('askdeen.call.raw', '1'));
  await page.click('[role=alertdialog] button:has-text("Accept")');
  await page.waitForFunction(() => window.__lk?.connects?.length === 1);
  assert.deepEqual(await page.evaluate(() => [window.__ring.on, window.__ring.all, window.__ring.buzz.at(-1), /Incoming/.test(document.title)]), [0, 1, 0, false], 'silent once answered');
  assert.deepEqual((await rec(page)).micOpts, [{ echoCancellation: true, noiseSuppression: false, autoGainControl: false, voiceIsolation: false }]);
  const mine = claims((await rec(page)).connects[0].token), theirs = claims((await rec(client.page)).connects[0].token);
  assert.equal(mine.video.room, theirs.video.room); assert.notEqual(mine.sub, theirs.sub);
  await client.page.waitForFunction(() => /In call/.test(document.querySelector('[role=dialog]')?.textContent || ''), null, { timeout: 10000 });
});

// ---- audio regression (bug report 2026-12-04: "mute is reversed", "no voice in a video call") ----
// With the mocked library these check OUR code: what is asked of LiveKit, what the screen says, which elements exist.
// They do not prove that sound crosses a real network - see tests/e2e/calls-audio.test.mjs and docs/CALLING_DEVICE_TESTS.md.
const micBtn = page => page.locator('[role=dialog] button[data-mic]');
const micUi = page => page.evaluate(() => { const b = document.querySelector('[role=dialog] button[data-mic]'), lp = window.__lk.rooms.at(-1).localParticipant;
  return { btn: b?.dataset.mic, pressed: b?.getAttribute('aria-pressed'), label: b?.textContent.trim(), text: document.querySelector('[role=dialog] .call-mic')?.textContent, lk: lp.isMicrophoneEnabled }; });
const toastText = page => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | '));

test('audio 1-4: mic on is published; Mute stops ONLY my outgoing audio; Unmute brings it back; the other side is independent', async () => {
  const a = client.page, b = scholar.page;
  // 1. mic ON while in the call: LiveKit really has it enabled, and the screen says so
  let u = await micUi(a);
  assert.deepEqual(u, { btn: 'on', pressed: 'false', label: 'Mute', text: 'Your microphone is on', lk: true });
  // 2. Mute -> setMicrophoneEnabled(false), LiveKit reports it off, the screen says off
  await micBtn(a).click(); await a.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'off');
  u = await micUi(a);
  assert.deepEqual(u, { btn: 'off', pressed: 'true', label: 'Unmute', text: 'Your microphone is off (muted)', lk: false });
  assert.equal((await rec(a)).mic.at(-1), false, 'mute asks LiveKit to turn the microphone OFF (not on)');
  // 4. the other person's microphone is untouched by my mute
  assert.equal((await micUi(b)).lk, true, 'the other side is still sending');
  // 3. Unmute -> setMicrophoneEnabled(true) with the saved capture options, audio flows again
  await micBtn(a).click(); await a.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'on');
  const r = await rec(a); assert.equal(r.mic.at(-1), true); assert.equal(r.micOpts.at(-1), null);
  assert.equal((await micUi(a)).lk, true);
  // 4. the other side mutes and unmutes on its own; my microphone stays on
  await micBtn(b).click(); await b.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'off');
  assert.equal((await micUi(a)).lk, true);
  await micBtn(b).click(); await b.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'on');
  assert.deepEqual((await rec(b)).micOpts.at(-1), { echoCancellation: true, noiseSuppression: false, autoGainControl: false, voiceIsolation: false }, 'unmute keeps the phone audio fix');
  // speech settings for every call: voice isolation off, speech preset
  const o = (await rec(a)).rooms.at(-1).opts;
  assert.equal(o.audioCaptureDefaults.voiceIsolation, false); assert.equal(o.audioCaptureDefaults.echoCancellation, true);
  assert.equal(o.publishDefaults.audioPreset.maxBitrate, 24000);
});

test('audio: remote audio gets exactly one playing element (also when subscribed again); the other side\'s mute is shown', async () => {
  const b = scholar.page;
  await b.evaluate(() => window.__lk.remote('audio'));
  await b.waitForSelector('[role=dialog] audio[data-fake="r-audio"]', { state: 'attached' });
  assert.equal(await b.evaluate(() => document.querySelector('[role=dialog] audio').autoplay), true);
  await b.evaluate(() => window.__lk.remote('audio'));   // the same track subscribed again (short reconnect)
  assert.equal(await b.locator('[role=dialog] audio').count(), 1, 'no duplicate audio element (would echo / double the voice)');
  await b.evaluate(() => window.__lk.remoteMute(true));
  assert.equal(await b.locator('[role=dialog] .call-remote').innerText(), 'The other person has turned off their microphone');
  await b.evaluate(() => window.__lk.remoteMute(false));
  assert.equal(await b.locator('[role=dialog] .call-remote').innerText(), '');
});

test('audio 5-7: video call has two-way audio; camera OFF / ON never touches the microphone', async () => {
  const a = client.page;
  await a.evaluate(() => { window.__lk.remote('audio'); window.__lk.remote('video'); });
  await a.waitForSelector('[role=dialog] video[data-fake="r-video"]', { state: 'attached' });
  assert.equal(await a.locator('[role=dialog] audio').count(), 1, 'the video call plays the other side\'s voice');
  const micBefore = (await rec(a)).mic.length;
  await a.click('[role=dialog] button[data-cam="on"]'); await a.waitForSelector('[role=dialog] button[data-cam="off"]');
  assert.equal((await rec(a)).cam.at(-1), false);
  assert.equal((await rec(a)).mic.length, micBefore, 'camera off did not call the microphone');
  assert.equal((await micUi(a)).lk, true, 'still sending voice with the camera off');
  await a.click('[role=dialog] button[data-cam="off"]'); await a.waitForSelector('[role=dialog] button[data-cam="on"]');
  assert.equal((await rec(a)).cam.at(-1), true);
  assert.equal((await rec(a)).mic.length, micBefore); assert.equal((await micUi(a)).lk, true, 'still sending voice with the camera on');
  assert.equal(await a.locator('[role=dialog] audio').count(), 1);
  // the camera fails while switching: a message, and the microphone is left exactly as it was
  await a.evaluate(() => { window.__lkCamError = 'NotReadableError'; });
  await a.click('[role=dialog] button[data-cam="on"]');
  await a.waitForFunction(() => /camera could not start/.test(document.getElementById('toasts').textContent));
  assert.equal((await micUi(a)).lk, true); assert.equal((await rec(a)).mic.length, micBefore);
  assert.equal(await a.locator('[role=dialog] button[data-cam="on"]').count(), 1, 'the screen shows the real camera state');
  await a.evaluate(() => { window.__lkCamError = ''; });
});

test('video on a computer: a real camera instead of the phone that Windows offers; the switch goes through the cameras and is kept; no picture from the other side is said', async () => {
  // reported live on 2026-12-23: a laptop showed only a dark picture with a phone sign (Windows "connected camera")
  const a = client.page, pc = [{ deviceId: 'phone', label: 'My phone (Windows Virtual Camera)' }, { deviceId: 'web', label: 'HP Webcam' }, { deviceId: 'usb', label: 'USB Camera' }];
  await a.evaluate(cams => { window.__lkCams = cams; navigator.mediaDevices.enumerateDevices = async () => [...cams.map(c => ({ kind: 'videoinput', ...c })), { kind: 'audioinput' }]; }, pc);
  const now = async () => (await rec(a)).camNow, line = () => a.locator('[role=dialog] .call-cam').innerText();
  const camera = async want => { await a.click('[role=dialog] button[data-cam]'); await a.waitForSelector(`[role=dialog] button[data-cam="${want}"]`); };
  const mics = (await rec(a)).mic.length;
  await camera('off'); await camera('on');
  await a.waitForFunction(() => window.__lk.camNow === 'web'); await a.waitForFunction(() => /Your camera: HP Webcam/.test(document.querySelector('[role=dialog] .call-cam').textContent));
  // the button: the next camera by its exact id; one that another app uses is skipped
  await a.evaluate(() => { window.__lkCams[2].busy = true; });
  await a.click('[role=dialog] button[data-flip]'); await a.waitForFunction(() => window.__lk.camNow === 'phone');
  await a.waitForFunction(() => /Windows Virtual Camera/.test(document.querySelector('[role=dialog] .call-cam').textContent));
  assert.match(await line(), /This camera is your phone or an app\. If the picture stays dark, press "Switch camera"/);
  // chosen by the person: it stays the choice, also after off / on
  assert.equal(await a.evaluate(() => localStorage.getItem('askdeen.call.cam')), 'phone');
  await camera('off'); await camera('on'); await a.waitForTimeout(300);
  assert.equal(await now(), 'phone'); assert.deepEqual((await rec(a)).camOpts.at(-1), { deviceId: { exact: 'phone' } });
  await a.click('[role=dialog] button[data-flip]'); await a.waitForFunction(() => window.__lk.camNow === 'web');
  // the other side's camera goes off: no black box, and it is said
  assert.equal(await a.locator('[role=dialog] video[data-fake="r-video"]:visible').count(), await a.locator('[role=dialog] video[data-fake="r-video"]').count());
  await a.evaluate(() => window.__lk.remoteMute(true, 'r-video'));
  assert.equal(await a.evaluate(() => document.querySelector('[role=dialog] video[data-fake="r-video"]').style.display), 'none');
  await a.waitForFunction(() => /No picture from the other person/.test(document.querySelector('[role=dialog] .call-cam').textContent), null, { timeout: 12000 });
  await a.evaluate(() => window.__lk.remoteMute(false, 'r-video'));
  assert.equal(await a.evaluate(() => document.querySelector('[role=dialog] video[data-fake="r-video"]').style.display), '');
  assert.doesNotMatch(await line(), /No picture/);
  assert.equal((await rec(a)).mic.length, mics, 'the microphone was never touched');
  await a.evaluate(() => { localStorage.removeItem('askdeen.call.cam'); delete window.__lkCams; });
});

test('audio: a failed mic switch shows the reason and the screen keeps the REAL state; a mic paused by the phone is shown', async () => {
  const a = client.page;
  await micBtn(a).click(); await a.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'off');
  await a.evaluate(() => { window.__lkMicError = 'NotAllowedError'; });
  await micBtn(a).click();
  await a.waitForFunction(() => /Microphone access was not allowed/.test(document.getElementById('toasts').textContent));
  assert.equal((await micUi(a)).btn, 'off', 'not shown as on when LiveKit could not turn it on');
  await a.evaluate(() => { window.__lkMicError = ''; });
  await micBtn(a).click(); await a.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'on');
  // the phone pauses the microphone on its own (another app / a phone call): the screen must not say "on"
  await a.evaluate(() => window.__lk.localPause());
  await a.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'off');
  assert.match((await micUi(a)).text, /phone paused your microphone/);
  await micBtn(a).click(); await a.waitForFunction(() => document.querySelector('[role=dialog] button[data-mic]')?.dataset.mic === 'on');
  assert.equal((await micUi(a)).text, 'Your microphone is on');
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
  // 8. audio recovers: the microphone is published again in the new room, the old room's elements are gone
  assert.equal(r.mic.at(-1), true, 'microphone back on after the rejoin');
  assert.equal(await page.locator('[role=dialog] audio, [role=dialog] video').count(), 0, 'no element of the lost room left');
  await page.evaluate(() => window.__lk.remote('audio'));
  assert.equal(await page.locator('[role=dialog] audio').count(), 1, 'the new room\'s audio plays');
  await page.waitForFunction(() => /In call/.test(document.querySelector('[role=dialog]')?.textContent || ''));
});

test('during the call: the window gets small and the app can be used behind it, the screen stays on, weak network and a shared screen are shown', async () => {
  const { page } = client, box = page.locator('.call-box');
  assert.deepEqual(await page.evaluate(() => [window.__wake.held, window.__wake.asked]), [1, 1], 'the phone does not go dark');
  await page.waitForFunction(() => /^\d+:\d\d$/.test(document.querySelector('.call-time').textContent), null, { timeout: 8000 });
  // small: only the picture, the name, Mute and Leave; the page behind can be used and changed, the call goes on
  await page.click('.call-min'); assert.equal(await box.getAttribute('aria-modal'), 'false');
  const r = await box.boundingBox(); assert.ok(r.width <= 180 && r.height <= 260, JSON.stringify(r)); assert.ok(r.y + r.height <= 844 - 70, 'above the menu');
  assert.deepEqual(await page.locator('.call-box button:visible').evaluateAll(b => b.map(x => x.dataset.mic || ('leave' in x.dataset ? 'leave' : x.dataset.min))), ['on', 'on', 'leave']);
  const rooms = await page.evaluate(() => window.__lk.rooms.length);
  await page.locator('.bottomnav a[href="/quran"]').click(); await page.waitForFunction(() => location.pathname === '/quran'); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.__lk.rooms.length), rooms, 'the same connection'); assert.equal((await micUi(page)).lk, true); assert.ok(await box.isVisible());
  // moved to the other side with the finger; a tap makes it big again
  const at = await box.boundingBox(); await page.mouse.move(at.x + 60, at.y + 14); await page.mouse.down(); await page.mouse.move(70, 300, { steps: 6 }); await page.mouse.up();
  const to = await box.boundingBox(); assert.ok(to.x <= 12 && to.y < at.y, JSON.stringify([at, to])); assert.equal(await box.getAttribute('data-mini'), '', 'moving does not open it');
  await page.mouse.click(to.x + 60, to.y + 14); assert.equal(await box.getAttribute('data-mini'), null); assert.equal(await box.getAttribute('aria-modal'), 'true');
  // whose network is weak
  await page.evaluate(() => window.__lk.quality('poor', 'other')); assert.match(await page.locator('.call-net').innerText(), /other person's network is weak/);
  await page.evaluate(() => window.__lk.quality('lost', 'me')); assert.match(await page.locator('.call-net').innerText(), /Your network is weak/);
  await page.evaluate(() => { window.__lk.quality('good', 'me'); window.__lk.quality('excellent', 'other'); }); assert.equal(await page.locator('.call-net').innerText(), '');
  // the screen of a computer: shown and ended; a closed browser window says nothing; the other side's screen is large
  const scr = page.locator('.call-box [data-screen]'); await scr.click(); await page.waitForSelector('.call-box [data-screen=on]'); assert.match(await page.locator('.call-cam').innerText(), /You are showing your screen/);
  assert.deepEqual((await rec(page)).screen, [[true, { audio: true }]]); await scr.click(); await page.waitForSelector('.call-box [data-screen=off]');
  const before = await toastText(page); await page.evaluate(() => { window.__lkScreenError = 'NotAllowedError'; }); await scr.click(); await page.waitForTimeout(200); assert.equal(await toastText(page), before, 'the person changed their mind'); assert.equal(await scr.getAttribute('data-screen'), 'off');
  await page.evaluate(() => { window.__lkScreenError = 0; window.__lk.remoteScreen(); }); assert.equal(await page.locator('.call-box video[data-shared]').count(), 1); assert.equal((await micUi(page)).lk, true);
  assert.equal(await scholar.page.evaluate(() => !!document.querySelector('.call-box [data-screen]')), true, 'both may show their screen');
});

test('during the call: messages go into the chat of the consultation; a page of the app is sent with one tap; no phone numbers', async () => {
  const a = client.page, b = scholar.page;
  if (!sql(`select 1 from conversations where consultation_id='${K}'`).trim()) sql(`insert into conversations(consultation_id, user_id, scholar_id) select id, user_id, scholar_id from consultations where id='${K}'`);
  for (const p of [a, b]) await p.waitForSelector('.call-box [data-chat=shut]', { timeout: 15000 });
  await a.click('.call-box [data-chat]'); await a.fill('.cc-form input', 'my number is 9876543210'); await a.press('.cc-form input', 'Enter'); await a.waitForFunction(() => /phone/i.test(document.querySelector('#toasts')?.textContent || ''));
  assert.equal(await a.locator('.call-chat .bub').count(), 0, 'not sent');
  await a.fill('.cc-form input', 'Which surah did you say?'); await a.press('.cc-form input', 'Enter'); await a.waitForSelector('.call-chat .bub.me'); assert.equal(await a.inputValue('.cc-form input'), '');
  // the other side: a number on the button, then the message
  await b.waitForFunction(() => /\(1\)/.test(document.querySelector('.call-box [data-chat]')?.textContent || ''), null, { timeout: 15000 }); await b.click('.call-box [data-chat]');
  assert.match(await b.locator('.call-chat .bub').innerText(), /Which surah did you say/); assert.ok(!/\(1\)/.test(await b.locator('.call-box [data-chat]').innerText()));
  await b.locator('.call-chat .cc-page').click(); await b.waitForFunction(() => /Open a page of the Quran/.test(document.querySelector('#toasts')?.textContent || ''), null, { timeout: 5000 });
  await b.evaluate(() => { history.pushState({}, '', '/quran/2?v=255'); }); await b.locator('.call-chat .cc-page').click(); await b.waitForSelector('.call-chat .bub.me a[href="/quran/2?v=255"]');
  // a tap on it opens the page behind the call, which gets small
  const link = a.locator('.call-chat .bub a[href="/quran/2?v=255"]'); await link.waitFor({ timeout: 10000 }); await link.click(); await a.waitForFunction(() => location.pathname === '/quran/2'); assert.equal(await a.locator('.call-box[data-mini]').count(), 1); assert.equal((await micUi(a)).lk, true);
  await a.click('.call-min'); assert.equal(sql(`select count(*) from messages m join conversations c on c.id = m.conversation_id where c.consultation_id = '${K}'`).trim(), '2', 'kept in the chat');
});

test('leaving ends the 1:1 call for both: overlay gone, room disconnected', async () => {
  await client.page.click('[role=dialog] button:has-text("Leave")');
  await client.page.waitForFunction(() => !document.querySelector('[role=dialog]'));
  assert.ok((await rec(client.page)).disconnects >= 1);
  // 10. everything is cleaned up: local tracks stopped, remote tracks detached, no element left playing
  const r = await rec(client.page);
  assert.ok(r.stopped >= 1, 'local microphone/camera stopped'); assert.ok(r.detached >= 1, 'remote tracks detached');
  assert.equal(await client.page.locator('audio, video').count(), 0);
  await scholar.page.waitForFunction(() => !document.querySelector('.call-box'), null, { timeout: 10000 });
  assert.equal(sql(`select status from calls where consultation_id='${K}' order by created_at desc limit 1`).trim(), 'ended');
  const q = await rec(scholar.page);
  assert.ok(q.disconnects >= 1 && q.stopped >= 1 && q.detached >= 1, 'the other side cleaned up too');
  assert.equal(await scholar.page.locator('audio, video').count(), 0);
  assert.equal(await client.page.evaluate(() => window.__wake.held), 0, 'the phone may go dark again');
});

test('after the call the scholar writes a note (030): only the two of them read it, it can be changed; the member is told', async () => {
  const b = scholar.page, a = client.page;
  await b.waitForSelector('.cnote textarea', { timeout: 10000 }); assert.match(await b.locator('.cnote h2').innerText(), /Note for (Call Client|Anonymous)/);
  await b.fill('.cnote textarea', 'write to me: me@example.org'); await b.click('[data-note-save]'); assert.match(await b.locator('.cnote .err').innerText(), /phone/i);
  await b.fill('.cnote textarea', 'Make up the missed prayers in order.'); await b.click('[data-note-save]'); await b.waitForSelector('.cnote', { state: 'detached' });
  await go(a, '/notifications'); await a.waitForFunction(() => /The scholar wrote a note/.test(document.body.innerText));
  await go(a, '/consultations'); await a.waitForSelector('.cnote-card'); assert.match(await a.locator('.cnote-card').innerText(), /Note from the scholar\s+Make up the missed prayers in order\./); assert.equal(await a.locator('[data-note]').count(), 0, 'the member cannot change it');
  await go(b, '/dashboard?tab=consults'); if (!(await b.locator('[data-note]').count())) await b.locator('button[role=tab], .chip', { hasText: /Consult/ }).first().click(); await b.waitForSelector(`[data-note="${K}"]`);
  await b.click(`[data-note="${K}"]`); assert.equal(await b.inputValue('.cnote textarea'), 'Make up the missed prayers in order.'); await b.fill('.cnote textarea', 'Make up the missed prayers in order, then pray the present one.'); await b.click('[data-note-save]'); await b.waitForFunction(() => /then pray the present one/.test(document.querySelector('.cnote-card')?.textContent || ''));
  assert.equal(sql(`select count(*) from notifications where type='consult' and data->>'msg'='note'`).trim(), '1');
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

test('audio 9: microphone permission denied at the start: a clear message, the call is hung up, nothing left open', async () => {
  const { page } = client;
  await go(page, '/consultations'); await page.waitForSelector('button[data-call="voice"]');
  await page.evaluate(() => { window.__lkMicError = 'NotAllowedError'; });
  await page.click('button[data-call="voice"]');
  await page.waitForFunction(() => /Microphone access was not allowed/.test(document.getElementById('toasts').textContent));
  await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
  assert.equal(await page.locator('[data-call-fallback]').count(), 0, 'a permission problem is not a connection problem: no Jitsi offer');
  for (let i = 0; i < 20 && sql(`select count(*) from calls where consultation_id = '${K}' and status in ('ringing','active')`).trim() !== '0'; i++) await new Promise(r => setTimeout(r, 250));
  assert.equal(sql(`select count(*) from calls where consultation_id = '${K}' and status in ('ringing','active')`).trim(), '0', 'call hung up');
  await page.evaluate(() => { window.__lkMicError = ''; });
});

test('audio 6: the camera fails when a video call starts: the call goes on WITH voice', async () => {
  const { page } = client;
  await go(page, '/consultations'); await page.waitForSelector('button[data-call="video"]');
  await page.evaluate(() => { window.__lkCamError = 'NotReadableError'; });
  await page.click('button[data-call="video"]');
  await page.waitForFunction(() => /camera could not start/.test(document.getElementById('toasts').textContent));
  assert.equal(await page.locator('[role=dialog]').count(), 1, 'call still open');
  assert.deepEqual((await rec(page)).mic, [true]);
  assert.equal((await micUi(page)).lk, true, 'voice is sent');
  assert.equal(await page.locator('[role=dialog] button[data-cam="off"]').count(), 1, "shown as camera OFF - the real state");
  // the reason stays on the screen (the toast is gone after a moment), and is the right one
  const line = re => page.waitForFunction(x => new RegExp(x).test(document.querySelector('[role=dialog] .call-cam').textContent), re);
  await line('Your camera is off: another app or device is using it');
  await page.evaluate(() => { window.__lkCamError = 'NotAllowedError'; });
  await page.click('[role=dialog] button[data-cam="off"]'); await line('this site is not allowed to use it');
  // a computer whose first camera (the linked phone) cannot start: the next real one is used
  await page.evaluate(() => { window.__lkCamError = ''; window.__lkCams = [{ deviceId: 'phone', label: 'My phone (Windows Virtual Camera)', busy: true }, { deviceId: 'usb', label: 'USB Camera', busy: true }, { deviceId: 'web', label: 'HP Webcam' }];
    navigator.mediaDevices.enumerateDevices = async () => window.__lkCams.map(c => ({ kind: 'videoinput', ...c })); });
  await page.click('[role=dialog] button[data-cam="off"]'); await line('Your camera: HP Webcam');
  assert.equal(await page.locator('[role=dialog] button[data-cam="on"]').count(), 1);
  assert.doesNotMatch(await page.locator('[role=dialog] .call-cam').innerText(), /camera is off:/);
  await page.click('[role=dialog] button[data-cam="on"]'); await line('Your camera is off. Tap "Camera on"');   // switched off by the person
  assert.deepEqual((await rec(page)).mic, [true], 'the microphone was never touched');
  await page.evaluate(() => { delete window.__lkCams; });
  await page.click('[role=dialog] button:has-text("Leave")'); await page.waitForFunction(() => !document.querySelector('[role=dialog]'));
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

// ---- Phase 6: "call now" (migration 019), the camera switch and the missed-call notification ----
test('call now: a member asks an available scholar; ONE Accept starts the call; switch camera; a later call that is not answered -> missed-call notice', async () => {
  const C = uid('callclient@example.org'), H = uid('callscholar@example.org');
  // the earlier booking is over; the scholar offers a free 15-minute video call and switches "available now" on
  sql(`update calls set status = 'ended', ended_at = now() where status in ('ringing','active');
       update consultations set status = 'completed' where id = '${K}';
       insert into scholar_services (scholar_id, kind, price_paise, duration_min, active) values ('${H}', 'video', 0, 15, true)
         on conflict (scholar_id, kind) do update set price_paise = 0, duration_min = 15, active = true;
       update scholars set available_now = true where id = '${H}'`);
  const sp = scholar.page, cp = client.page;
  const missed = () => sql(`select count(*) from notifications where user_id='${H}' and type='call' and data->>'msg'='missed'`);
  const missed0 = Number(missed());
  await go(sp, '/dashboard');   // a fresh load: the scholar's "available now" is read again
  await go(cp, '/ulama'); await cp.waitForSelector(`button[data-callnow="${H}"]`);
  // this phone has a front and a back camera
  await cp.evaluate(() => { navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput' }, { kind: 'videoinput' }, { kind: 'audioinput' }]; });
  await cp.click(`button[data-callnow="${H}"]`);
  await cp.waitForSelector('.sheet [data-kind="video"][aria-checked="true"]');
  await cp.fill('.sheet textarea', 'A question about prayer times');
  await cp.click('.sheet [data-cn-send]');
  await cp.waitForSelector('.sheet [data-cn-state="waiting"]');
  assert.equal(sql(`select status||'|'||kind||'|'||topic from call_requests where user_id='${C}'`), 'pending|video|A question about prayer times');
  // the scholar sees the request (polled every 5 s) and accepts
  await sp.waitForSelector('.cn-in[role=alertdialog]', { timeout: 15000 });
  await sp.waitForFunction(() => window.__ring.on === 1);   // a request rings as well
  assert.match(await sp.locator('.cn-in').innerText(), /would like a video call now[\s\S]*Free[\s\S]*15 min[\s\S]*prayer times/);
  const before = (await rec(cp))?.connects.length || 0;
  await sp.evaluate(() => { window.__rangAgain = 0; new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => { if (n.classList?.contains('call-in')) window.__rangAgain++; }))).observe(document.body, { childList: true }); });
  await sp.click('.cn-in [data-answer="accept"]'); await sp.waitForSelector('.cn-in[data-due]:has-text("Connecting you with")');
  // the member's app starts the call by itself; the scholar's app takes it by itself: no second ring, no second Accept
  await cp.waitForFunction(n => (window.__lk?.connects?.length || 0) > n, before, { timeout: 15000 });
  assert.equal(sql(`select r.status||'|'||k.status||'|'||k.kind||'|'||k.price_paise from call_requests r join consultations k on k.id = r.consultation_id where r.user_id='${C}'`), 'accepted|confirmed|video|0');
  await sp.waitForSelector('[role=dialog] [data-mic="on"]', { timeout: 15000 }); await sp.waitForFunction(() => !document.querySelector('.cn-in'));
  assert.deepEqual(await sp.evaluate(() => [window.__rangAgain, window.__ring.on, window.__ring.all]), [0, 0, 1], 'it rang once, for the request');
  assert.equal(sql(`select c.status||'|'||c.video||'|'||(select count(*) from call_participants p where p.call_id = c.id and p.status = 'joined') from calls c order by created_at desc limit 1`), 'active|true|2');
  // switch camera: only the camera track is restarted, the microphone is not touched
  await cp.waitForSelector('[role=dialog] button[data-flip="user"]');
  const micBefore = (await rec(cp)).mic.length;
  await cp.click('[role=dialog] button[data-flip]');
  await cp.waitForSelector('[role=dialog] button[data-flip="environment"]');
  assert.deepEqual((await rec(cp)).flips, ['environment']);
  await cp.click('[role=dialog] button[data-flip]'); await cp.waitForSelector('[role=dialog] button[data-flip="user"]');
  assert.deepEqual((await rec(cp)).flips, ['environment', 'user']);
  assert.equal((await rec(cp)).mic.length, micBefore, 'the microphone was not touched');
  await cp.evaluate(() => { window.__lkFlipError = true; });
  await cp.click('[role=dialog] button[data-flip]');
  await cp.waitForFunction(() => /Could not switch the camera/.test(document.getElementById('toasts').textContent));
  assert.equal(await cp.locator('[role=dialog] button[data-flip="user"]').count(), 1, 'a failed switch keeps the camera it had');
  await cp.evaluate(() => { window.__lkFlipError = false; });
  await cp.click('[role=dialog] button:has-text("Leave")');
  for (const p of [cp, sp]) await p.waitForFunction(() => !document.querySelector('[role=dialog] [data-mic]'), null, { timeout: 12000 });
  assert.equal(Number(missed()), missed0, 'an answered call is not missed');
  // a later call in the same booking was not accepted before: it rings. The member hangs up first: the scholar is told about the missed call
  await go(cp, '/consultations'); await cp.waitForSelector('button[data-call]'); await cp.locator('button[data-call]').last().click(); await cp.waitForSelector('[role=dialog] [data-mic]');
  await sp.waitForSelector('[role=alertdialog]:has-text("Incoming call")', { timeout: 15000 }); await sp.waitForFunction(() => window.__ring.on === 1);
  await cp.click('[role=dialog] button:has-text("Leave")');
  await cp.waitForFunction(() => !document.querySelector('[role=dialog] [data-mic]'));
  assert.equal(Number(missed()), missed0 + 1, 'exactly one new missed-call notice');
  await sp.waitForFunction(() => !document.querySelector('[role=alertdialog]') && window.__ring.on === 0, null, { timeout: 12000 });   // the caller hung up: the ringing stops by itself
  await go(sp, '/notifications'); await sp.waitForSelector('a.notif');
  assert.match(await sp.locator('a.notif').first().innerText(), /Missed video call/);
});

test('call now: a declined request tells the member to try later', async () => {
  // Settings: 20 ringtones to listen to and to choose from; the scholar chooses another one and switches the vibration off
  const set = scholar.page; await go(set, '/settings'); await set.waitForSelector('#ringtone .rg-row'); assert.equal(await set.locator('#ringtone .rg-row').count(), 20);
  assert.equal(await set.locator('#ringtone input[value=classic]').isChecked(), true); await set.click('#ringtone [data-play=doorbell]'); await set.waitForFunction(() => window.__ring.on === 1); await set.click('#ringtone [data-play=doorbell]'); await set.waitForFunction(() => window.__ring.on === 0);
  await set.locator('#ringtone input[value=windchimes]').check(); await set.locator('#ringtone [data-ring=vib]').uncheck(); assert.deepEqual(await set.evaluate(() => JSON.parse(localStorage.getItem('alfrzo.ring'))), { id: 'windchimes', vol: 0.8, vib: false, on: true });
  await set.waitForFunction(() => window.__ring.on === 1 && window.__ring.len === 4);
  // the 100 Islamic ones: five groups beside the usual 20; one is heard, chosen, and its group is open after a new page load
  await set.click('#ringtone [data-play=windchimes]'); await set.waitForFunction(() => window.__ring.on === 0);
  assert.deepEqual(await set.locator('#ringtone .rg-tabs .chip').evaluateAll(l => l.map(b => b.dataset.group + b.querySelector('small').textContent)), ['usual20', 'daff20', 'voice30', 'ney20', 'oud20', 'nature10']);
  await set.click('#ringtone [data-group=voice]'); assert.equal(await set.locator('#ringtone .rg-row').count(), 30); assert.match(await set.locator('#ringtone .rg-note:not([hidden])').last().innerText(), /no instrument/);
  await set.locator('#ringtone input[value=i-fajr]').check(); await set.waitForFunction(() => window.__ring.on === 1 && window.__ring.len > 5); assert.equal(await set.evaluate(() => JSON.parse(localStorage.getItem('alfrzo.ring')).id), 'i-fajr');
  await go(set, '/settings'); await set.waitForSelector('#ringtone [data-group=voice][aria-pressed=true]'); assert.equal(await set.locator('#ringtone input[value=i-fajr]').isChecked(), true);
  await set.click('#ringtone [data-group=usual]'); assert.equal(await set.locator('#ringtone .rg-row').count(), 20);
  // an own ringtone from a file of the phone: the chosen piece of it, kept on the device only, and chosen at once
  const hz = 8000, sec = 50, wav = Buffer.alloc(44 + hz * sec); wav.write('RIFF', 0); wav.writeUInt32LE(36 + hz * sec, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(hz, 24); wav.writeUInt32LE(hz, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(hz * sec, 40);
  for (let i = 0; i < hz * sec; i++) wav[44 + i] = 128 + 30 * Math.sin((2 * Math.PI * (i < 20 * hz ? 300 : 700) * i) / hz);
  const sent = []; set.on('request', r => { if (r.method() !== 'GET' && !(/\/rpc\/call_(requests_)?incoming$/.test(r.url()) && (r.postDataBuffer()?.length || 0) < 100)) sent.push(r.url()); });   // the page goes on asking for calls
  await set.setInputFiles('#ringtone [data-ring=file]', { name: 'no sound.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('text') }); await set.waitForSelector('.rg-msg:not([hidden])'); assert.match(await set.locator('.rg-msg').innerText(), /could not be played/); assert.ok(await set.locator('.rg-sheet .btn.gold').isDisabled()); await set.keyboard.press('Escape');
  await set.setInputFiles('#ringtone [data-ring=file]', { name: 'My_naat.wav', mimeType: 'audio/wav', buffer: wav }); await set.waitForFunction(() => document.querySelector('.rg-sheet .btn.gold')?.disabled === false); assert.equal(await set.locator('[data-own=name]').inputValue(), 'My naat');
  await set.locator('[data-own=from]').fill('24'); await set.click('[data-own=on]'); assert.equal(await set.locator('.rg-at').innerText(), '0:25 to 0:50 (25 seconds)'); await set.click('.rg-sheet .btn.gold');
  await set.waitForSelector('.rg-own .rg-row'); assert.equal(await set.locator('.rg-own input').isChecked(), true); await set.waitForFunction(() => window.__ring.len === 25); assert.deepEqual(sent, [], 'nothing of it is sent');
  assert.equal(await set.evaluate(async () => { const id = JSON.parse(localStorage.getItem('alfrzo.ring')).id, d = await new Promise(r => { const q = indexedDB.open('alfrzo-ring', 1); q.onsuccess = () => { const g = q.result.transaction('data').objectStore('data').get(id); g.onsuccess = () => { q.result.close(); r(g.result); }; }; }); let n = 0; for (let i = 32001; i < 64001; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n > 690 && n < 710; }), true, 'the piece after 0:20');
  const C = uid('callclient@example.org'), H = uid('callscholar@example.org');
  sql(`update calls set status = 'ended', ended_at = now() where status in ('ringing','active');
       update consultations set status = 'completed' where scholar_id = '${H}' and status = 'confirmed'`);
  const sp = scholar.page, cp = client.page;
  await go(sp, '/dashboard');
  await go(cp, `/scholar/${H}`); await cp.waitForSelector('button.sp-callnow');
  await cp.click('button.sp-callnow'); await cp.click('.sheet [data-cn-send]');
  await cp.waitForSelector('.sheet [data-cn-state="waiting"]');
  await sp.waitForSelector('.cn-in[role=alertdialog]', { timeout: 15000 });
  await sp.waitForFunction(() => window.__ring.on === 1); assert.deepEqual(await sp.evaluate(() => [window.__ring.len, window.__ring.buzz.filter(Boolean).length]), [25, 0], 'the own ringtone, after a new page load, without vibration');
  await sp.click('.cn-in [data-answer="decline"]'); await sp.waitForFunction(() => window.__ring.on === 0);
  await cp.waitForSelector('.sheet [data-cn-state="declined"]', { timeout: 10000 });
  assert.match(await cp.locator('.sheet').innerText(), /cannot take a call right now/);
  assert.equal(await cp.locator(`.sheet a[href="/consult/${H}"]`).count(), 0, 'no booked times any more');
  // "tell me when free" (030): asked for here, seen on the profile when the scholar is away; told once when the scholar is back
  await cp.click('.sheet [data-free=off]'); await cp.waitForSelector('.sheet [data-free=on]'); await cp.waitForFunction(() => /as soon as Call Scholar is free/.test(document.querySelector('#toasts').textContent)); await cp.waitForTimeout(4500);
  assert.equal(sql(`select count(*) from notifications where data->>'msg'='scholar_free'`), '0', 'declined a moment ago: not yet'); sql(`update scholars set available_now = false where id = '${H}'`);
  await go(cp, `/scholar/${H}`); await cp.waitForSelector('.sp-actions [data-free=on]'); assert.equal(await cp.locator('button.sp-callnow').count(), 0);
  sql(`update scholars set available_now = true where id = '${H}'`); for (let i = 0; i < 40 && sql(`select count(*) from notifications where data->>'msg'='scholar_free'`) !== '1'; i++) await cp.waitForTimeout(250);
  await go(cp, '/notifications'); await cp.locator(`a.notif[href="/scholar/${H}"]`).waitFor(); assert.match(await cp.locator(`a.notif[href="/scholar/${H}"]`).innerText(), /Call Scholar is free for a call now/); assert.equal(sql('select count(*) from scholar_free_alerts'), '0'); sql(`delete from notifications where data->>'msg'='scholar_free'`);
  assert.equal(sql(`select status from call_requests where user_id='${C}' order by created_at desc limit 1`), 'declined');
  await go(cp, '/notifications'); await cp.waitForSelector('a.notif');
  assert.match(await cp.locator('a.notif').first().innerText(), /could not take your call now/);
  // the next test uses the earlier booking again
  sql(`update consultations set status = 'completed' where scholar_id = '${H}' and id <> '${K}' and status = 'confirmed';
       update consultations set status = 'confirmed' where id = '${K}'`);
});

test('call now: after Accept only the call of that member is taken by itself, anybody else rings; Cancel refuses it', async () => {
  const H = uid('callscholar@example.org'), sp = scholar.page, cp = client.page;
  sql(`update calls set status = 'ended', ended_at = now() where status in ('ringing','active'); update consultations set status = 'completed' where scholar_id = '${H}' and status = 'confirmed'; delete from call_requests; update calls set created_at = created_at - interval '1 hour'`);
  await go(sp, '/dashboard'); await go(cp, `/scholar/${H}`); await cp.waitForSelector('button.sp-callnow'); await cp.click('button.sp-callnow'); await cp.click('.sheet [data-cn-send]');
  await sp.waitForSelector('.cn-in[role=alertdialog]', { timeout: 15000 }); const name = await sp.locator('.cn-in').innerText();
  // another person's call comes first (a stand-in answer): it rings and nothing is opened by itself
  let go1; const held = new Promise(r => { go1 = r; }); await cp.route(/\/rpc\/call_start$/, async r => { await held; await r.fallback(); });   // the member's call waits for this test
  let first = true; await sp.route(/\/rpc\/call_incoming$/, r => { if (!first) return r.fallback(); first = false; return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ call_id: '99999999-9999-4999-8999-999999999999', video: true, is_group: false, caller_name: 'Somebody else', title: null }]) }); });
  await sp.click('.cn-in [data-answer="accept"]'); await sp.waitForSelector('.call-in:has-text("Somebody else")', { timeout: 8000 }); assert.equal(await sp.locator('[role=dialog] [data-mic]').count(), 0); assert.ok(!name.includes('Somebody else'));
  // the scholar changes their mind: the call is refused when it comes
  await sp.waitForFunction(() => !document.querySelector('.call-in')); await sp.click('.cn-in[data-due] [data-answer="stop"]'); assert.equal(await sp.locator('.cn-in').count(), 0); go1(); await cp.waitForSelector('[role=dialog]', { timeout: 15000 });
  const end = Date.now() + 12000, last = () => sql(`select status from calls order by created_at desc limit 1`); while (Date.now() < end && last() !== 'declined') await new Promise(r => setTimeout(r, 200));
  assert.equal(last(), 'declined'); assert.equal(await sp.locator('[role=dialog] [data-mic]').count(), 0); await cp.waitForFunction(() => !document.querySelector('[role=dialog] [data-mic]'), null, { timeout: 12000 }); await sp.unroute(/\/rpc\/call_incoming$/); await cp.unroute(/\/rpc\/call_start$/);
});

test('call now again: a short call does not block the scholar for the rest of the hour (029); before 029 the app uses the open time', async () => {
  const C = uid('callclient@example.org'), H = uid('callscholar@example.org'), sp = scholar.page, cp = client.page;
  sql(`update calls set status = 'ended', ended_at = now() where status in ('ringing','active'); update consultations set status = 'completed' where scholar_id = '${H}' and status = 'confirmed'; delete from call_requests`);
  sql(`update calls set created_at = created_at - interval '1 hour'`);   // the tests above used up the 6 calls a person may start in 10 minutes
  const calls = () => sql(`select count(*) from calls where consultation_id in (select consultation_id from call_requests where user_id = '${C}')`), last = () => sql(`select status from calls order by created_at desc limit 1`);
  const askNow = async () => { await go(cp, `/scholar/${H}`); await cp.waitForSelector('button.sp-callnow'); await cp.click('button.sp-callnow'); await cp.click('.sheet [data-cn-send]'); };
  const until = async (f, want, ms = 12000) => { const end = Date.now() + ms; while (Date.now() < end && f() !== want) await new Promise(r => setTimeout(r, 150)); return f(); };
  await go(sp, '/dashboard'); await askNow(); await cp.waitForSelector('.sheet [data-cn-state="waiting"]');
  await sp.click('.cn-in [data-answer="accept"]', { timeout: 15000 }); await sp.waitForSelector('[role=dialog] [data-mic]', { timeout: 15000 });
  await cp.waitForSelector('[role=dialog] [data-mic]'); assert.equal(await until(last, 'active'), 'active');
  assert.equal(await until(() => sql(`select count(*) from call_participants where seen_at is not null and status = 'joined'`), '2'), '2', 'the database sees both apps in the call');
  // the member closes the page in the middle of the call: the call ends for both
  await cp.goto(stack.url + '/robots.txt'); assert.equal(await until(last, 'ended'), 'ended', 'closing the page ends the call'); await sp.waitForFunction(() => !document.querySelector('[role=dialog] [data-mic]'), null, { timeout: 12000 });
  // with 029: the scholar can be asked again at once
  await askNow(); await cp.waitForSelector('.sheet [data-cn-state="waiting"]'); assert.equal(sql(`select count(*) from call_requests where user_id = '${C}' and status = 'pending'`), '1'); await cp.click('.sheet button:has-text("Cancel")');
  // a database without 029 still says BUSY: the app calls again in the time that is open
  await cp.route(/\/rpc\/call_request_create$/, r => r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"code":"P0001","message":"BUSY: the scholar is in another consultation"}' }));
  assert.equal(calls(), '1'); await askNow(); assert.equal(await until(calls, '2'), '2', 'the same consultation is used again');
  await sp.waitForSelector('.call-in', { timeout: 15000 }); await cp.waitForSelector('[role=dialog] [data-mic]'); await cp.click('[role=dialog] button:has-text("Leave")'); await cp.waitForFunction(() => !document.querySelector('[role=dialog] [data-mic]'));
  // no open time of my own: the scholar really is taken, and the message says so
  sql(`update consultations set status = 'completed' where user_id = '${C}' and status = 'confirmed'`); await askNow(); await cp.waitForFunction(() => /in another consultation/.test(document.querySelector('.sheet .err')?.textContent)); await cp.unroute(/\/rpc\/call_request_create$/);
  await sp.waitForFunction(() => !document.querySelector('.call-in'), null, { timeout: 12000 });
  sql(`delete from call_requests; update consultations set status = 'confirmed' where id = '${K}'`);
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
