# Alfrzo Ilm – Environment Variables

Taken from the code (`server/config.js`), not guessed. Set them in **Render → your service → Environment**.
Never put any of them into `public/js/config.js` – the server generates the browser config from them and only exposes public values.

## Required for the app to work
| Name | Where to find it | Example | Secret? |
|---|---|---|---|
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL | `https://abcdefghijklmnopqrst.supabase.co` (nothing after `.co`) | no |
| `SUPABASE_ANON_KEY` | Supabase → Project Settings → API Keys → **anon** (legacy, `eyJ…`) or **publishable** (`sb_publishable_…`) | – | no (public by design) |

If the secret `service_role` / `sb_secret_…` key is pasted here by mistake, the server **refuses** it and logs a warning.

## Recommended
| Name | Value | Purpose |
|---|---|---|
| `SITE_URL` | `https://alfrzo-ilm.onrender.com` (or your own domain) | canonical links, sitemap |
| `CONTACT_EMAIL` | your support email | shown on the privacy page |
| `TRUST_PROXY` | `1` on Render | number of proxies in front of the server (`0`/empty = none) |
| `NODE_VERSION` | `22` | Render's Node version |

Set automatically by Render – **do not add**: `PORT`.

## Optional
| Name | Default | Purpose |
|---|---|---|
| `MEETING_BASE_URL` | `https://meet.jit.si/` | address for audio/video consultation calls (must be https) |

## Only for payments (leave empty to keep payments OFF)
| Name | Secret? | Notes |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | **YES** | Supabase secret key. Server only. Needed for the 6 payment functions. |
| `RAZORPAY_KEY_ID` | no (but kept on the server) | |
| `RAZORPAY_KEY_SECRET` | **YES** | |
| `RAZORPAY_WEBHOOK_SECRET` | **YES** | webhook URL: `https://<your-site>/api/payments/webhook` |
| `PREMIUM_PRICE_PAISE` | no | default `9900` (= ₹99) |
| `PREMIUM_DAYS` | no | default `30` |
| `JS_BUNDLE` | no | default on. `0` serves the separate JavaScript files instead of the one-file bundle (server/bundle.js); only for trouble-shooting |
| `RAZORPAY_API_BASE` | no | tests only; default is Razorpay's real API |

Payments switch on only when `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are all set.

## Only for in-app calls with LiveKit (leave empty to keep today's Jitsi calls)
Calling stays on **Jitsi** unless `CALLS_PROVIDER=livekit` is set **and every** value below is valid. If one is
missing, LiveKit stays off and the server names the missing value at startup (`server/calls/config.js`). The numeric
values have **no defaults in the code** on purpose; the owner **approved** the values below on 2026-12-01
(`docs/CALLING_PLAN.md` 13.4). Approved means decided – they are set only when the owner enters them in Render.
Recommended values with reasons: `docs/CALLING_PLAN.md` section 13.4 (recommendations only – nothing is set until the owner
puts them into Render).

| Name | Secret? | Notes |
|---|---|---|
| `CALLS_PROVIDER` | no | `jitsi` (default, also when unset or unknown) or `livekit` |
| `LIVEKIT_URL` | no (public) | `wss://<project>.livekit.cloud` – the only LiveKit value the browser receives |
| `LIVEKIT_API_KEY` | **server only** | never sent to the browser |
| `LIVEKIT_API_SECRET` | **YES** | at least 32 characters; signs the 120-second call tokens |
| `SUPABASE_SERVICE_ROLE_KEY` | **YES** | also required for LiveKit: the room reconciler reads `call_room_status` (migration 012) |
| `CALLS_MAX_PARTICIPANTS` | no | 2–50, LiveKit room cap for group calls (the database also applies `groups.max_capacity`) – **approved: `50`** |
| `CALLS_ROOM_PREFIX` | no | per environment – **approved: `prod-` (production), `test-` (TEST / staging)**; the reconciler only ever touches rooms with this prefix |
| `CALLS_RECONCILE_INTERVAL_S` | no | seconds between reconciler sweeps – **approved: `30`** |
| `CALLS_RECONCILE_CONFIRM` | no | consecutive successful sweeps before a not-allowed participant is removed – **approved: `2`** |
| `CALLS_RATE_IP_PER_MIN` | no | calling requests per IP per minute (checked before the login) – **approved: `120`** |
| `CALLS_RATE_AUTH_FAIL_PER_IP_PER_MIN` | no | failed logins per IP per minute – **approved: `10`** |
| `CALLS_RATE_PERSON_PER_MIN` | no | requests per person and endpoint per minute – **approved: `20`** |
| `CALLS_LIMITER_MAX_ENTRIES` | no | size cap of the calling rate-limit table (≥ 100); when full, addresses share a coarser bucket – **approved: `50000`** |
| `CALLS_FALLBACK` | no | `jitsi` lets `/api/v1/calls/fallback` return the booking's Jitsi room (1:1 only); `none` or unset = off. **Approved: `jitsi`** |

## What the browser receives (`/js/config.js`)
Only: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `PAYMENTS {enabled, amountPaise, days, currency}`, `MEETING_BASE`, `CONTACT_EMAIL`,
`FEATURES {calls_provider, calls_fallback}` and `LIVEKIT_URL` (empty unless LiveKit is on).
No secret is ever included (covered by an automated test).

## Supabase settings that are not environment variables
* **Authentication → URL Configuration:** Site URL = your site; Redirect URLs: add `https://<your-site>/reset`.
* **Authentication → Email:** keep "Confirm email" on. For launch, set up custom SMTP (the built-in sender is rate-limited).

## Phone / desktop alerts (Web Push, migration 022) - optional

Alerts switch on by themselves when `SUPABASE_SERVICE_ROLE_KEY` is set (as it already is on Render) and migration 022 is
applied. Nothing else is required.

| Variable | Needed? | Meaning |
|---|---|---|
| `VAPID_PRIVATE_KEY` | no | Secret. P-256 private key, base64url (32 bytes). If empty, the server derives one from the service role key (one-way). Set it only if you want alerts to survive a rotation of the service role key. Never in git or chat. |
| `VAPID_SUBJECT` | no | `mailto:you@example.com` or an `https://` URL that push services can contact. Default: `SITE_URL`, else `mailto:` + `CONTACT_EMAIL`, else the site address. |
| `PUSH_ENABLED` | no | `off` switches alerts off (the Settings switch disappears). |

Only the **public** VAPID key is sent to browsers (`/js/config.js` → `PUSH.key`). On the free Render plan the server sleeps
after ~15 minutes without visitors; alerts queued then are sent when it wakes (alerts older than 15 minutes are dropped).
