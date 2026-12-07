// Web Push without any npm package (Node 20+ crypto only).
//   * message encryption: RFC 8291 ("aes128gcm", RFC 8188), so only the member's own browser can read an alert
//   * sender identity: VAPID (RFC 8292), an ES256-signed token per push service
// The VAPID private key is VAPID_PRIVATE_KEY when set (base64url, 32 bytes); otherwise it is derived one-way from the
// service role key (HMAC-SHA256), so nothing new has to be configured. It never leaves this process; only the PUBLIC
// key is sent to browsers. Rotating the service role key changes the VAPID key: browsers notice the new public key and
// sign up again by themselves the next time the app is opened (public/js/push.js).
import crypto from 'node:crypto';

const b64u = buf => Buffer.from(buf).toString('base64url');
const unb64u = s => Buffer.from(String(s || '').replace(/=+$/, ''), 'base64url');
const N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');   // P-256 group order

function keyFromD(d) {
  const n = BigInt('0x' + d.toString('hex'));
  if (d.length !== 32 || n === 0n || n >= N) return null;
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey();                       // 65 bytes, uncompressed (0x04 | x | y)
  const key = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
  return { key, publicKey: b64u(pub) };
}

// -> { key: KeyObject (private), publicKey: base64url of the 65-byte public point } or null when it cannot be made
export function vapidKeys({ privateKey = '', serviceKey = '' } = {}) {
  if (privateKey) { try { return keyFromD(unb64u(privateKey)); } catch { return null; } }
  if (!serviceKey) return null;
  for (let i = 0; i < 4; i++) {        // a derived value outside the curve order is astronomically unlikely; try again anyway
    const d = crypto.createHmac('sha256', serviceKey).update('alfrzo-ilm web push vapid key v1' + (i ? '#' + i : '')).digest();
    const k = keyFromD(d); if (k) return k;
  }
  return null;
}

export function vapidHeader(endpoint, vapid, subject, nowSec = Math.floor(Date.now() / 1000)) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: subject }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: vapid.key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${vapid.publicKey}`;
}

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// RFC 8291: encrypt `plain` for one browser subscription. Returns the full aes128gcm body (one record).
export function encrypt(plain, { p256dh, auth }, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
  const uaPublic = unb64u(p256dh), authSecret = unb64u(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error('BAD_SUBSCRIPTION_KEYS');
  const as = ecdh || crypto.createECDH('prime256v1'); if (!ecdh) as.generateKeys();
  const asPublic = as.getPublicKey();
  const shared = as.computeSecret(uaPublic);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(plain), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([65]), asPublic, ct]);
}

// The push services the database accepts (migration 022, push_endpoint_ok) - checked here again before any request.
export const ENDPOINT_RE = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[A-Za-z0-9_:/.~%=+?&-]+$/;

// Send one alert. -> { status } (201 = delivered to the push service; 404 / 410 = this device is gone)
export async function sendPush(sub, payload, { vapid, subject, ttl = 3600, urgency = 'high', fetchImpl = fetch, allow = ENDPOINT_RE } = {}) {
  if (!allow.test(sub.endpoint) || sub.endpoint.length > 1000) return { status: 0, error: 'endpoint not allowed' };
  const body = encrypt(JSON.stringify(payload), sub);
  const res = await fetchImpl(sub.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: urgency,
      Authorization: vapidHeader(sub.endpoint, vapid, subject) },
    body,
  });
  try { await res.arrayBuffer(); } catch { /* body not needed */ }
  return { status: res.status };
}
