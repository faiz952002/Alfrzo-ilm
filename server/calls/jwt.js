// LiveKit access tokens: HS256 JWTs signed with node:crypto (no npm package).
// Claim names follow LiveKit's access-token format as understood from its public SDKs - UNVERIFIED against the
// pinned server version until the Stage 4 tests with the LiveKit TEST project (docs/CALLING_PLAN.md 4.7).
// Every permission is written explicitly; nothing relies on a default for a missing field.
import crypto from 'node:crypto';

const b64 = buf => Buffer.from(buf).toString('base64url');

export function signJwt(payload, secret) {
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

// verifies signature and expiry (used by the tests and by the local mock); returns the payload or null
export function verifyJwt(token, secret, nowS = Math.floor(Date.now() / 1000)) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const want = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const got = Buffer.from(parts[2], 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  let p; try { p = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
  if (typeof p.exp !== 'number' || p.exp <= nowS || (typeof p.nbf === 'number' && p.nbf > nowS + 5)) return null;
  return p;
}

// a participant token: exactly one room, microphone always, camera and screen only when the database allowed video (1:1)
export function participantToken({ apiKey, apiSecret, identity, name, room, cameraAllowed, ttlS, nowS = Math.floor(Date.now() / 1000) }) {
  const sources = cameraAllowed ? ['microphone', 'camera', 'screen_share', 'screen_share_audio'] : ['microphone'];
  return signJwt({
    iss: apiKey, sub: identity, nbf: nowS, exp: nowS + ttlS,
    name: String(name || ''), metadata: '',
    video: {
      room, roomJoin: true,
      canPublish: true, canPublishSources: sources, canSubscribe: true,
      canPublishData: false, canUpdateOwnMetadata: false, hidden: false, recorder: false,
      roomCreate: false, roomList: false, roomRecord: false, roomAdmin: false, ingressAdmin: false, agent: false,
    },
  }, apiSecret);
}

// a short server token for the RoomService API; grants only what that one API call needs
export function adminToken({ apiKey, apiSecret, grants, ttlS = 60, nowS = Math.floor(Date.now() / 1000) }) {
  return signJwt({ iss: apiKey, sub: 'alfrzo-server', nbf: nowS, exp: nowS + ttlS, video: grants }, apiSecret);
}
