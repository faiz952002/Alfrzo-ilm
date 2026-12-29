// Unit tests for phone / desktop alerts on the server (server/push/*): message encryption against the official
// RFC 8291 example, VAPID tokens, the push-service allowlist, the alert texts and links, the worker loop
// (gone devices removed, migration 022 missing -> quiet back-off) and that only the PUBLIC key reaches browsers.
// No network, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { vapidKeys, vapidHeader, encrypt, sendPush, ENDPOINT_RE } from '../server/push/webpush.js';
import { alertText, alertLink, alertPayload } from '../server/push/text.js';
import { pushWorker } from '../server/push/worker.js';
import { loadConfig, publicConfig } from '../server/config.js';

const u = s => Buffer.from(s, 'base64url');
const SERVICE = 'x.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.sig';
const ANON = 'x.' + Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url') + '.sig';

// RFC 8291 Appendix A
const RFC = {
  plain: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

// what a browser does with the alert (RFC 8291 receiver side) - an independent implementation for the round trip
function decrypt(body, uaPrivate, uaPublic, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], asPublic = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ua = crypto.createECDH('prime256v1'); ua.setPrivateKey(uaPrivate);
  const ecdh = ua.computeSecret(asPublic);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdh, auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const out = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.equal(out[out.length - 1], 2, 'last-record delimiter');
  return out.subarray(0, out.length - 1).toString();
}

test('W1: encryption matches the RFC 8291 example byte for byte', () => {
  const as = crypto.createECDH('prime256v1'); as.setPrivateKey(u(RFC.asPrivate));
  const body = encrypt(RFC.plain, { p256dh: RFC.uaPublic, auth: RFC.auth }, { salt: u(RFC.salt), ecdh: as });
  assert.equal(body.toString('base64url'), RFC.body);
});

test('W2: a fresh alert decrypts on the receiving side; every alert uses new keys', () => {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const sub = { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
  const msg = JSON.stringify({ title: 'Alfrzo Ilm', body: 'नया संदेश' });
  const a = encrypt(msg, sub), b = encrypt(msg, sub);
  assert.notEqual(a.toString('hex'), b.toString('hex'));
  assert.equal(decrypt(a, ua.getPrivateKey(), ua.getPublicKey(), auth), msg);
  assert.throws(() => encrypt('x', { p256dh: 'AAAA', auth: sub.auth }), /BAD_SUBSCRIPTION_KEYS/);
});

test('W3: VAPID key - derived one-way from the service key (stable), or taken from VAPID_PRIVATE_KEY', () => {
  const a = vapidKeys({ serviceKey: 'svc-1' }), a2 = vapidKeys({ serviceKey: 'svc-1' }), b = vapidKeys({ serviceKey: 'svc-2' });
  assert.equal(a.publicKey, a2.publicKey); assert.notEqual(a.publicKey, b.publicKey);
  assert.equal(u(a.publicKey).length, 65); assert.equal(u(a.publicKey)[0], 4);
  const d = crypto.randomBytes(32).toString('base64url');
  const e = vapidKeys({ privateKey: d, serviceKey: 'svc-1' });
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(u(d));
  assert.equal(e.publicKey, ecdh.getPublicKey().toString('base64url'), 'the explicit key wins');
  assert.equal(vapidKeys({ privateKey: 'not-a-key' }), null);
  assert.equal(vapidKeys({}), null);
});

test('W4: VAPID token - ES256 signature that verifies, audience = push service origin, 12 h expiry, subject', () => {
  const v = vapidKeys({ serviceKey: 'svc-1' });
  const hdr = vapidHeader('https://fcm.googleapis.com/fcm/send/abc', v, 'https://alfrzo.example', 1_700_000_000);
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(hdr); assert.ok(m, hdr);
  assert.equal(m[4], v.publicKey);
  const claims = JSON.parse(u(m[2]).toString());
  assert.deepEqual(claims, { aud: 'https://fcm.googleapis.com', exp: 1_700_000_000 + 43200, sub: 'https://alfrzo.example' });
  assert.deepEqual(JSON.parse(u(m[1]).toString()), { typ: 'JWT', alg: 'ES256' });
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: u(v.publicKey).subarray(1, 33).toString('base64url'), y: u(v.publicKey).subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: 'ieee-p1363' }, u(m[3])));
});

test('W5: alerts go only to the browsers\' push services; request headers are right', async () => {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const keys = { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
  const calls = []; const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 201 }); };
  const vapid = vapidKeys({ serviceKey: 'svc-1' });
  for (const bad of ['https://example.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://169.254.169.254/latest', 'https://evil.example/fcm.googleapis.com/x'])
    assert.deepEqual(await sendPush({ endpoint: bad, ...keys }, {}, { vapid, subject: 'mailto:a@b.c', fetchImpl }), { status: 0, error: 'endpoint not allowed' });
  assert.equal(calls.length, 0, 'nothing was requested');
  for (const ok of ['https://fcm.googleapis.com/fcm/send/a:b', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/QG', 'https://wns2-pn1p.notify.windows.com/w/?token=AB%3d'])
    assert.ok(ENDPOINT_RE.test(ok), ok);
  const r = await sendPush({ endpoint: 'https://fcm.googleapis.com/fcm/send/a:b', ...keys }, { title: 'T', body: 'B' }, { vapid, subject: 'mailto:a@b.c', fetchImpl, urgency: 'normal' });
  assert.equal(r.status, 201);
  const { init } = calls[0];
  assert.equal(init.method, 'POST'); assert.equal(init.redirect, 'error');
  assert.equal(init.headers['Content-Encoding'], 'aes128gcm'); assert.equal(init.headers.TTL, '3600'); assert.equal(init.headers.Urgency, 'normal');
  assert.match(init.headers.Authorization, /^vapid t=.+, k=/);
  assert.equal(decrypt(init.body, ua.getPrivateKey(), ua.getPublicKey(), auth), JSON.stringify({ title: 'T', body: 'B' }));
});

test('W6: alert words are the app\'s own sentences in the member\'s language (Hindi when it is not known); links stay on this site', () => {
  assert.equal(alertText({ type: 'answer', data: { scholar: 'Mufti Z' } }, 'en'), 'Mufti Z answered your question.');
  assert.equal(alertText({ type: 'answer', data: { scholar: 'Mufti Z' } }, 'hi'), 'Mufti Z ने आपके सवाल का जवाब दिया।');
  assert.equal(alertText({ type: 'message', data: {} }, 'ur'), 'آپ کے لیے ایک نیا پیغام ہے۔'); assert.equal(alertText({ type: 'message', data: {} }, 'ar'), 'لديك رسالة جديدة.');
  assert.equal(alertText({ type: 'answer', data: { scholar: 'Mufti Z' } }, 'ur'), '\u2068Mufti Z\u2069 نے آپ کے سوال کا جواب دیا۔');
  for (const l of ['xx', null, '__proto__']) assert.equal(alertText({ type: 'message', data: {} }, l), 'आपके लिए नया संदेश आया है।', String(l));
  assert.equal(alertText({ type: 'call', data: { msg: 'missed', name: 'Ali', video: true } }, 'en'), 'Missed video call from Ali');
  assert.equal(alertText({ type: 'call', data: { msg: 'request_accepted', name: 'Ali', paid: true } }, 'en'), 'Ali accepted your call request - pay to start the call');
  assert.equal(alertText({ type: 'consult', data: { msg: 'booked' } }, 'en'), 'A new consultation was booked with you.');
  assert.equal(alertText({ type: 'status', data: { status: '<script>' } }, 'en'), 'Your question was approved and is now public.');
  assert.equal(alertText({ type: 'system', data: { msg: 'scholar_approved' } }, 'en'), 'Congratulations! Your scholar account is verified.');
  assert.equal(alertText({ type: 'system', data: null }, 'en'), 'A notice from Alfrzo Ilm.');
  assert.ok(alertText({ type: 'answer', data: { scholar: 'x'.repeat(500) } }, 'en').length < 120, 'long names are cut');
  assert.equal(alertLink('#/q/12ab'), '/q/12ab');
  assert.equal(alertLink('/messages/5'), '/messages/5');
  for (const bad of ['https://evil.example', '//evil.example/x', 'javascript:alert(1)', '/a/../../x', null, '/x"onload'])
    assert.equal(alertLink(bad), '/notifications', String(bad));
  assert.equal(alertText({ type: 'call', data: { msg: 'scholar_free', name: 'Mufti Z' } }, 'en'), 'Mufti Z is free for a call now'); assert.match(alertText({ type: 'call', data: { msg: 'scholar_free', name: 'Mufti Z' } }, 'ar'), /متفرّغ للمكالمة الآن/);
  assert.equal(alertText({ type: 'consult', data: { msg: 'note' } }, 'en'), 'The scholar wrote a note about your consultation.'); assert.match(alertText({ type: 'consult', data: { msg: 'note' } }, 'ur'), /عالم نے/);
  assert.deepEqual(alertPayload({ notification_id: 'n1', type: 'message', data: {}, link: '#/messages/9' }, 'en'),
    { title: 'Alfrzo Ilm', body: 'You have a new message.', url: '/messages/9', tag: 'n-n1' });
});

test('W7: worker - sends each alert to every device, removes devices that are gone, never twice at once', async () => {
  const rpcs = [], sent = [];
  const rows = [{ notification_id: 'n1', type: 'message', data: {}, link: '/messages/1', language: 'en', devices: [{ id: 'd1', endpoint: 'e1' }, { id: 'd2', endpoint: 'e2' }] },
    { notification_id: 'n2', type: 'system', data: {}, link: null, language: 'hi', devices: [{ id: 'd3', endpoint: 'e3' }] }];
  const sb = { rpc: async (fn, args) => { rpcs.push([fn, args]); return fn === 'push_claim' ? { ok: true, status: 200, data: rows } : { ok: true, status: 200, data: 1 }; } };
  const send = async (dev, payload, opts) => { sent.push([dev.id, payload.body, opts.urgency, opts.subject]); return { status: dev.id === 'd2' ? 410 : dev.id === 'd3' ? 500 : 201 }; };
  const w = pushWorker({ push: { subject: 'https://s.example' } }, { sb, vapid: {}, send, log: { warn() {} } });
  const [s1] = await Promise.all([w.round(), w.round()]);
  assert.deepEqual(sent, [['d1', 'You have a new message.', 'high', 'https://s.example'], ['d2', 'You have a new message.', 'high', 'https://s.example'],
    ['d3', 'Alfrzo Ilm की तरफ़ से सूचना।', 'normal', 'https://s.example']]);
  assert.deepEqual(rpcs, [['push_claim', { p_limit: 50 }], ['push_drop', { p_ids: ['d2'] }]], 'one claim (second round skipped while running); only the 410 device dropped');
  assert.equal(s1.sent, 1); assert.equal(s1.failed, 2); assert.equal(s1.dropped, 1);
});

test('W8: worker - migration 022 missing: one warning, then quiet back-off; a send that throws does not stop the round', async () => {
  const warns = []; let claims = 0;
  const sb = { rpc: async () => { claims++; return { ok: false, status: 404, data: { code: 'PGRST202' } }; } };
  const w = pushWorker({ push: { subject: 's' } }, { sb, vapid: {}, send: async () => ({ status: 201 }), log: { warn: m => warns.push(m) } });
  await w.round(); await w.round(); await w.round();
  assert.equal(claims, 1, 'no hammering of the database'); assert.equal(warns.length, 1);
  const sb2 = { rpc: async fn => fn === 'push_claim' ? { ok: true, data: [{ notification_id: 'n', type: 'x', data: {}, devices: [{ id: 'a' }, { id: 'b' }] }] } : { ok: true, data: 0 } };
  let n = 0; const w2 = pushWorker({ push: { subject: 's' } }, { sb: sb2, vapid: {}, send: async () => { if (n++ === 0) throw new Error('timeout'); return { status: 201 }; }, log: {} });
  const st = await w2.round(); assert.equal(st.sent, 1); assert.equal(st.failed, 1);
});

test('W9: config - alerts on only with a service role key; browsers get the PUBLIC key only; PUSH_ENABLED=off', () => {
  const base = { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_ANON_KEY: ANON };
  const off = loadConfig(base);
  assert.equal(off.push.ready, false); assert.deepEqual(publicConfig(off).PUSH, { enabled: false, key: '' });
  const on = loadConfig({ ...base, SUPABASE_SERVICE_ROLE_KEY: SERVICE, SITE_URL: 'https://alfrzo.example' });
  assert.equal(on.push.ready, true); assert.equal(on.push.subject, 'https://alfrzo.example');
  const pub = JSON.stringify(publicConfig(on));
  assert.equal(publicConfig(on).PUSH.key, on.push.vapid.publicKey);
  const d = on.push.vapid.key.export({ format: 'jwk' }).d;
  assert.ok(!pub.includes(d), 'private key never sent'); assert.ok(!pub.includes(SERVICE), 'service key never sent');
  assert.equal(loadConfig({ ...base, SUPABASE_SERVICE_ROLE_KEY: SERVICE, PUSH_ENABLED: 'off' }).push.ready, false);
  const bad = loadConfig({ ...base, SUPABASE_SERVICE_ROLE_KEY: SERVICE, VAPID_PRIVATE_KEY: 'zz' });
  assert.equal(bad.push.ready, false); assert.ok(bad.problems.some(p => /VAPID_PRIVATE_KEY/.test(p)));
  assert.equal(loadConfig({ ...base, SUPABASE_SERVICE_ROLE_KEY: SERVICE, VAPID_SUBJECT: 'mailto:help@alfrzo.example' }).push.subject, 'mailto:help@alfrzo.example');
});
