// Server configuration, read ONLY from environment variables (see .env.example).
// loadConfig()   -> everything the server needs, secrets included (never sent to a browser)
// publicConfig() -> the small, browser-safe subset served as /js/config.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCallsConfig, publicCalls } from './calls/config.js';
import { vapidKeys } from './push/webpush.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const str = v => (v == null ? '' : String(v).trim());
const int = (v, def, min, max) => { const n = Number.parseInt(str(v), 10); return Number.isFinite(n) && n >= min && n <= max ? n : def; };
const bool = v => /^(1|true|yes|on)$/i.test(str(v));

// Supabase keys: legacy JWT keys carry a "role" claim; new-style keys are sb_publishable_... / sb_secret_...
function keyRole(key) {
  if (!key) return '';
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  try { return JSON.parse(Buffer.from(key.split('.')[1] || '', 'base64url').toString('utf8')).role || ''; } catch { return ''; }
}
function httpUrl(v, { httpsOnly = false } = {}) {
  const s = str(v); if (!s) return '';
  try { const u = new URL(s); if (u.protocol === 'https:' || (!httpsOnly && u.protocol === 'http:')) return s.replace(/\/+$/, ''); } catch { /* invalid */ }
  return null;
}

export function loadConfig(env = process.env) {
  const problems = [];

  let supabaseUrl = httpUrl(env.SUPABASE_URL);
  if (supabaseUrl === null) { problems.push('SUPABASE_URL is not a valid http(s) URL'); supabaseUrl = ''; }

  let anonKey = str(env.SUPABASE_ANON_KEY);
  if (anonKey && keyRole(anonKey) === 'service_role') {
    problems.push('SUPABASE_ANON_KEY contains a service_role (secret) key. It was NOT used and NOT exposed. Put the public "anon" key there.');
    anonKey = '';
  }
  const serviceKey = str(env.SUPABASE_SERVICE_ROLE_KEY);
  if (serviceKey && keyRole(serviceKey) !== 'service_role') problems.push('SUPABASE_SERVICE_ROLE_KEY does not look like a service_role key');
  const supabaseReady = !!(supabaseUrl && anonKey);
  if (!supabaseReady) problems.push('Supabase is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY');

  let siteUrl = httpUrl(env.SITE_URL);
  if (siteUrl === null) { problems.push('SITE_URL is not a valid http(s) URL; ignored'); siteUrl = ''; }

  let meetingBase = httpUrl(env.MEETING_BASE_URL, { httpsOnly: true });
  if (meetingBase === null) { problems.push('MEETING_BASE_URL must be an https URL; using the default'); meetingBase = ''; }
  meetingBase = (meetingBase || 'https://meet.jit.si') + '/';

  const contactEmail = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(str(env.CONTACT_EMAIL)) ? str(env.CONTACT_EMAIL) : '';

  const razorpay = {
    keyId: str(env.RAZORPAY_KEY_ID), keySecret: str(env.RAZORPAY_KEY_SECRET), webhookSecret: str(env.RAZORPAY_WEBHOOK_SECRET),
    apiBase: httpUrl(env.RAZORPAY_API_BASE) || 'https://api.razorpay.com',
  };
  const paymentsReady = !!(supabaseReady && serviceKey && keyRole(serviceKey) === 'service_role' && razorpay.keyId && razorpay.keySecret);
  const webhookReady = !!(paymentsReady && razorpay.webhookSecret);
  if ((razorpay.keyId || razorpay.keySecret) && !paymentsReady) problems.push('Razorpay keys are set but payments stay OFF: SUPABASE_SERVICE_ROLE_KEY, RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are all required');
  if (paymentsReady && !webhookReady) problems.push('RAZORPAY_WEBHOOK_SECRET is not set: payments work, but a buyer who closes the page before returning is only confirmed after a retry');

  // calling (docs/CALLING_PLAN.md 4.3): LiveKit only when explicitly configured and complete; otherwise Jitsi as today
  const calls = loadCallsConfig(env, { supabaseReady, serviceKeyOk: !!(serviceKey && keyRole(serviceKey) === 'service_role') });
  problems.push(...calls.problems);

  // phone / desktop alerts (Web Push, migration 022): on when the server can reach the database as service role.
  // VAPID_PRIVATE_KEY is optional (otherwise derived from the service role key); PUSH_ENABLED=off switches alerts off.
  const serviceOk = !!(serviceKey && keyRole(serviceKey) === 'service_role');
  let vapid = null;
  if (supabaseReady && serviceOk && !/^(0|false|no|off)$/i.test(str(env.PUSH_ENABLED))) {
    vapid = vapidKeys({ privateKey: str(env.VAPID_PRIVATE_KEY), serviceKey });
    if (!vapid) problems.push('VAPID_PRIVATE_KEY is not a valid P-256 private key (base64url, 32 bytes); phone alerts are OFF');
  }
  const subj = str(env.VAPID_SUBJECT);
  const subject = /^(mailto:[^\s@<>"]+@[^\s@<>"]+|https:\/\/[^\s<>"]+)$/.test(subj) ? subj
    : siteUrl.startsWith('https://') ? siteUrl : contactEmail ? 'mailto:' + contactEmail : 'https://alfrzo-ilm.onrender.com';
  const push = { ready: !!vapid, vapid, subject };

  return {
    port: int(env.PORT, 3000, 1, 65535),
    publicDir: path.resolve(here, '..', 'public'),
    // all JavaScript as one file (server/bundle.js); JS_BUNDLE=0 turns it off and serves the separate files as before
    jsBundle: !/^(0|false|off|no)$/i.test(str(env.JS_BUNDLE)),
    // number of reverse proxies in front of the server (TRUST_PROXY=1 on Render; "true" also means 1; empty/0 = none)
    trustProxy: bool(env.TRUST_PROXY) && !/^\d+$/.test(str(env.TRUST_PROXY)) ? 1 : int(env.TRUST_PROXY, 0, 0, 10),
    siteUrl, contactEmail, meetingBase,
    supabaseUrl, anonKey, serviceKey, supabaseReady,
    razorpay, paymentsReady, webhookReady,
    amountPaise: int(env.PREMIUM_PRICE_PAISE, 9900, 100, 10_000_000),
    currency: 'INR',
    days: int(env.PREMIUM_DAYS, 30, 1, 366),
    calls,
    push,
    problems,
  };
}

// Browser-safe values only. Never add a secret (service key, Razorpay key/secret, webhook secret) here.
export function publicConfig(cfg) {
  return {
    SUPABASE_URL: cfg.supabaseReady ? cfg.supabaseUrl : '',
    SUPABASE_ANON_KEY: cfg.supabaseReady ? cfg.anonKey : '',
    PAYMENTS: { enabled: cfg.paymentsReady, amountPaise: cfg.amountPaise, days: cfg.days, currency: cfg.currency },
    MEETING_BASE: cfg.meetingBase,
    CONTACT_EMAIL: cfg.contactEmail,
    PUSH: { enabled: !!cfg.push?.ready, key: cfg.push?.ready ? cfg.push.vapid.publicKey : '' },   // the PUBLIC VAPID key only
    ...(cfg.calls ? publicCalls(cfg.calls) : {}),   // FEATURES + LIVEKIT_URL only - never the LiveKit key or secret
  };
}
