// TEST-ONLY harness: real PostgreSQL (schema.sql + patches) + real PostgREST + tiny Supabase Auth and Storage look-alikes.
// It exists so the browser flows can run against real RLS. It is never used in production.
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

import { sqlSync, guard, GUARD } from '../lib/db.mjs';
// The browser tests use the same guarded disposable test database as every other test (tests/lib/db-guard.sh).
export const PG = { host: process.env.PGHOST, port: process.env.PGPORT, get db() { return guard('name'); } };
const JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export const sign = claims => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64(claims); return `${h}.${p}.${crypto.createHmac('sha256', JWT_SECRET).update(h + '.' + p).digest('base64url')}`; };
export const ANON = sign({ role: 'anon' }), SERVICE = sign({ role: 'service_role' });
const lit = s => `'${String(s).replace(/'/g, "''")}'`;
// RFC 6238 TOTP (SHA-1, 6 digits, 30 s) - the same codes an authenticator app shows; used by the MFA look-alike and the tests
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32decode = str => { let bits = ''; for (const c of str.replace(/=+$/, '')) bits += B32.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2))); };
export function totp(secret, at = Date.now(), step = 0) {
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(at / 30000) + step));
  const d = crypto.createHmac('sha1', b32decode(secret)).update(ctr).digest(), o = d[19] & 15;
  return String((d.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const mfaFactors = new Map();   // user id -> [{ id, secret, status, friendly_name, factor_type }]

export function sql(q) { return sqlSync(q + ';'); }

// Runs SQL as a logged-in user so Row Level Security applies exactly as it does for the browser.
function asUser(uid, q) {
  // uid null = a signed-out visitor (anon key only), as Supabase Storage runs such a request with role anon
  const full = uid ? `begin; set local role authenticated; select set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: uid, role: 'authenticated' }))}, true); ${q}; commit;`
                   : `begin; set local role anon; ${q}; commit;`;
  return sqlSync(full).split('\n').pop();
}
const files = new Map();   // "bucket/path" -> { type, buf }
const fileToken = key => crypto.createHmac('sha256', JWT_SECRET).update('file:' + key).digest('hex');
export const storedFiles = files;

function authShim(pgrstPort) {
  const pw = new Map(), refresh = new Map();   // email -> scrypt hash, refresh token -> user id
  const hash = p => crypto.scryptSync(p, 'salt', 32).toString('hex');
  // like Supabase Auth: the password gives level aal1, the authenticator code aal2 (kept when the session is refreshed)
  const pub = id => (mfaFactors.get(id) || []).map(({ secret, ...f }) => f);
  const session = (id, email, aal = 'aal1') => { const rt = crypto.randomUUID(); refresh.set(rt, { id, aal }); return { access_token: sign({ sub: id, role: 'authenticated', aud: 'authenticated', aal, exp: Math.floor(Date.now() / 1000) + 3600 }), refresh_token: rt, expires_in: 3600, token_type: 'bearer', user: { id, email, factors: pub(id) } }; };
  const bearerClaims = req => { try { const t = (req.headers.authorization || '').replace('Bearer ', '').split('.'); const [h, p, s] = t; if (crypto.createHmac('sha256', JWT_SECRET).update(h + '.' + p).digest('base64url') !== s) return null; const c = JSON.parse(Buffer.from(p, 'base64url')); return c.sub && c.exp > Date.now() / 1000 ? c : null; } catch { return null; } };
  const bearerUser = req => bearerClaims(req)?.sub || null;
  const challenges = new Map();   // challenge id -> factor id
  return http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c); const raw = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x'); const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(o === undefined ? '' : JSON.stringify(o)); };
    const body = () => { try { return JSON.parse(raw.toString() || '{}'); } catch { return {}; } };
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }); return res.end(); }
    const p = url.pathname;
    if (p === '/auth/v1/signup') {
      const { email, password, data } = body();
      if (!email || !password || password.length < 8) return send(422, { code: 422, msg: 'Password should be at least 8 characters.' });
      if (sql(`select 1 from auth.users where lower(email)=lower(${lit(email)})`)) return send(422, { code: 422, msg: 'User already registered' });
      const id = sql(`insert into auth.users (email, raw_user_meta_data) values (${lit(email)}, ${lit(JSON.stringify(data || {}))}::jsonb) returning id`).split('\n')[0];
      pw.set(email.toLowerCase(), hash(password)); return send(200, session(id, email));
    }
    if (p === '/auth/v1/token') {
      const g = url.searchParams.get('grant_type');
      if (g === 'password') { const { email, password } = body(); const id = sql(`select id from auth.users where lower(email)=lower(${lit(email || '')})`); if (!id || pw.get(email.toLowerCase()) !== hash(password || '')) return send(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' }); return send(200, session(id, email)); }
      if (g === 'refresh_token') { const r = refresh.get(body().refresh_token); if (!r) return send(400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' }); return send(200, session(r.id, sql(`select email from auth.users where id=${lit(r.id)}`), r.aal)); }
    }
    if (p === '/auth/v1/user') {
      const id = bearerUser(req); if (!id) return send(401, { msg: 'invalid JWT' });
      const email = sql(`select email from auth.users where id=${lit(id)}`); if (!email) return send(401, { msg: 'user not found' });
      if (req.method === 'PUT') { const { password } = body(); if (password) { if (password.length < 8) return send(422, { msg: 'Password should be at least 8 characters.' }); pw.set(email.toLowerCase(), hash(password)); } }
      return send(200, { id, email, factors: pub(id) });
    }
    // ---- Supabase Auth MFA look-alike (TOTP): enroll, challenge, verify, unenroll ----
    const fm = /^\/auth\/v1\/factors(?:\/([^/]+))?(?:\/(challenge|verify))?$/.exec(p);
    if (fm) {
      const c = bearerClaims(req); if (!c) return send(401, { msg: 'invalid JWT' });
      const list = mfaFactors.get(c.sub) || []; mfaFactors.set(c.sub, list);
      const hasVerified = list.some(f => f.status === 'verified');
      if (!fm[1] && req.method === 'POST') {
        if (hasVerified && c.aal !== 'aal2') return send(403, { code: 'insufficient_aal', msg: 'AAL2 required to enroll a new factor' });
        const secret = [...crypto.randomBytes(20)].map(b => B32[b % 32]).join('');
        const f = { id: crypto.randomUUID(), secret, status: 'unverified', factor_type: 'totp', friendly_name: body().friendly_name || '' }; list.push(f);
        return send(200, { id: f.id, type: 'totp', totp: { secret, uri: `otpauth://totp/Test:${c.sub}?secret=${secret}`, qr_code: 'data:image/svg+xml;utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>') } });
      }
      const f = list.find(x => x.id === fm[1]); if (!f) return send(404, { code: 'mfa_factor_not_found', msg: 'Factor not found' });
      if (fm[2] === 'challenge') { const id = crypto.randomUUID(); challenges.set(id, f.id); return send(200, { id, expires_at: Math.floor(Date.now() / 1000) + 300 }); }
      if (fm[2] === 'verify') {
        const { challenge_id, code } = body();
        if (challenges.get(challenge_id) !== f.id) return send(422, { code: 'mfa_challenge_expired', msg: 'Challenge not found' });
        challenges.delete(challenge_id);
        if (![-1, 0, 1].some(k => totp(f.secret, Date.now(), k) === String(code))) return send(422, { code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
        f.status = 'verified';
        return send(200, session(c.sub, sql(`select email from auth.users where id=${lit(c.sub)}`), 'aal2'));
      }
      if (req.method === 'DELETE') {
        if (f.status === 'verified' && c.aal !== 'aal2') return send(403, { code: 'insufficient_aal', msg: 'AAL2 required to unenroll a verified factor' });
        list.splice(list.indexOf(f), 1); return send(200, { id: f.id });
      }
    }
    if (p === '/auth/v1/logout') return send(204);
    if (p === '/auth/v1/resend') return send(200, {});
    if (p.startsWith('/rest/v1/')) {   // proxy to the real PostgREST
      const headers = { ...req.headers, host: `127.0.0.1:${pgrstPort}` }; delete headers.apikey; delete headers.origin; delete headers.referer;
      const up = http.request({ host: '127.0.0.1', port: pgrstPort, path: p.replace('/rest/v1', '') + url.search, method: req.method, headers }, r => { res.writeHead(r.statusCode, { ...r.headers, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*' }); r.pipe(res); });
      up.on('error', () => send(502, { message: 'postgrest down' })); return up.end(raw);
    }
    // ---- Supabase Storage look-alike: bytes kept in memory, access decided by the REAL storage.objects RLS policies ----
    if (p.startsWith('/storage/v1/object/')) {
      const rest = decodeURIComponent(p.slice('/storage/v1/object/'.length));
      const cors = { 'Access-Control-Allow-Origin': '*' };
      if (req.method === 'GET' && /^(public|signed)\//.test(rest)) {
        const key = rest.replace(/^(public|signed)\//, ''), bucket = key.split('/')[0];
        if (rest.startsWith('public/') && sql(`select public from storage.buckets where id=${lit(bucket)}`) !== 't') return send(400, { message: 'Bucket is not public' });
        if (rest.startsWith('signed/') && url.searchParams.get('token') !== fileToken(key)) return send(400, { message: 'Invalid signature' });
        const f = files.get(key); if (!f) return send(404, { message: 'Object not found' });
        res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': f.buf.length, ...cors }); return res.end(f.buf);
      }
      const me = bearerUser(req);
      // signing a link also works for a signed-out visitor; the anon role's storage policies decide (014: scholar photos)
      if (req.method === 'POST' && rest.startsWith('sign/')) {
        const key = rest.slice(5), [bucket, ...pp] = key.split('/');
        if (asUser(me, `select count(*) from storage.objects where bucket_id=${lit(bucket)} and name=${lit(pp.join('/'))}`) !== '1') return send(400, { message: 'Object not found' });
        return send(200, { signedURL: `/object/signed/${key}?token=${fileToken(key)}` });
      }
      if (!me) return send(401, { message: 'Unauthorized' });
      if (req.method === 'POST') {
        const [bucket, ...pp] = rest.split('/'), name = pp.join('/'), type = String(req.headers['content-type'] || '').split(';')[0];
        const b = sql(`select coalesce(file_size_limit,0) || '|' || coalesce(array_to_string(allowed_mime_types, ','), '') from storage.buckets where id=${lit(bucket)}`);
        if (!b) return send(400, { message: 'Bucket not found' });
        const [lim, mimes] = b.split('|');
        if (Number(lim) && raw.length > Number(lim)) return send(413, { message: 'The object exceeded the maximum allowed size' });
        if (mimes && !mimes.split(',').includes(type)) return send(415, { message: 'mime type ' + type + ' is not supported' });
        try { asUser(me, `insert into storage.objects(bucket_id,name,owner) values (${lit(bucket)},${lit(name)},${lit(me)})`); } catch { return send(403, { message: 'new row violates row-level security policy' }); }
        files.set(rest, { type, buf: raw }); return send(200, { Key: rest });
      }
      if (req.method === 'DELETE') {
        const out = [];
        for (const name of body().prefixes || []) {
          const n = asUser(me, `with d as (delete from storage.objects where bucket_id=${lit(rest)} and name=${lit(name)} returning 1) select count(*) from d`);
          if (n === '1') { files.delete(`${rest}/${name}`); out.push({ name }); }
        }
        return send(200, out);
      }
    }
    send(404, { message: 'not found: ' + p });
  });
}

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
export async function startStack({ appCfg = {} } = {}) {
  const pgrstPort = 3010 + Math.floor(Math.random() * 500);
  sql(`do $$ begin if not exists (select 1 from pg_roles where rolname='authenticator') then create role authenticator noinherit login; end if; end $$; grant anon, authenticated, service_role to authenticator;`);
  // PostgREST (the server under test) is started BY THE GUARD: it verifies the disposable database, writes the only
  // allowed configuration (exact database URI) and starts PostgREST with a clean environment. The JWT test secret goes
  // through stdin. Stopping kills the whole process group (guard + PostgREST); the guard then deletes its config.
  const pgrst = spawn('bash', [GUARD, 'postgrest', 'main', String(pgrstPort)], { detached: true, stdio: ['pipe', 'ignore', 'inherit'],
    // local mode only: runs as root start PostgREST as the unprivileged 'claude' user. In CI mode (ALFRZO_CI_TEST_DB set)
    // nothing is added - the guard refuses ALFRZO_PGRST_RUNAS there, and a value set by the caller is passed on unchanged
    // so that refusal still happens.
    env: process.env.ALFRZO_CI_TEST_DB
      ? { ...process.env }
      : { ...process.env, ALFRZO_PGRST_RUNAS: process.env.ALFRZO_PGRST_RUNAS ?? (process.getuid?.() === 0 ? 'claude' : '') } });
  pgrst.stdin.end(JWT_SECRET + '\n');
  const shim = authShim(pgrstPort); const shimPort = await listen(shim);
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${pgrstPort}/categories?select=id&limit=1`, { headers: { Authorization: 'Bearer ' + ANON } })).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
  const { loadConfig } = await import('../../server/config.js'); const { createServer } = await import('../../server/server.js');
  const cfg = loadConfig({ SUPABASE_URL: `http://127.0.0.1:${shimPort}`, SUPABASE_ANON_KEY: ANON, CONTACT_EMAIL: 'help@example.org', ...(process.env.JS_BUNDLE ? { JS_BUNDLE: process.env.JS_BUNDLE } : {}), ...appCfg });
  const app = createServer(cfg, { error() {}, warn() {}, log() {} }); const appPort = await listen(app);
  return { url: `http://127.0.0.1:${appPort}`, app, cfg, async stop() { app.close(); app.closeAllConnections?.(); shim.close(); try { process.kill(-pgrst.pid, 'SIGTERM'); } catch { /* already stopped */ } } };
}
