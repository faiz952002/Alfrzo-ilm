# Production readiness checklist (Phases 1–8)

Site: https://alfrzo-ilm.onrender.com · Supabase project `cbnojnipxglvlbdmradg` · branch `main`

Rules that hold for every step: production SQL is run **only by the owner** in the Supabase SQL Editor; Render is
deployed **only by the owner** (or with the owner's explicit approval); payment credentials are changed **only by the
owner**; no production row is deleted without the owner's approval; secrets never go into chat, git or the browser.

Owner = you. Claude = the coding assistant (repository, tests, read-only checks).

## Status at a glance

| # | Item | Who | Status |
|---|---|---|---|
| 1 | Code for Phases 1–8 on `main`, CI green (PostgreSQL 16/17, server, browser) | Claude | done |
| 2 | Live site serves the `main` code; `/api/health` ok | owner deployed | done |
| 3 | Broken reel (database row, video file missing) hidden | owner (Admin → Reels → Hide) | open |
| 4 | Separate production LiveKit project | owner | open (live uses a TEST project) |
| 5 | Render settings + logs checked | owner | open |
| 6 | Migrations 017 → 021 on production, health check 32/32 | owner | open (production has 001–016) |
| 7 | Read-only smoke test after 6 | Claude, on your go-ahead | waiting for 6 |
| 8 | Signed-in flows with test accounts | owner | waiting for 6 |
| 9 | Payments (Razorpay live) | owner, separate approval | later |
| 10 | Render plan: free sleeps after ~15 min; Starter (paid) before launch | owner | your decision |

## 3. Broken reel

Seen on production: a published reel whose video file is not in storage (every visitor got a 400 for it).

* After this release the app shows "This video is not available right now" on that reel instead of an empty box.
* Admin → **Reels** now also lists the newest 50 **published** reels; a reel without a playable file is marked
  **File missing**. **Hide** takes it out of the public feed. Nothing is deleted; the scholar still sees it and can
  delete or re-upload it. (There is no "unhide" button; ask before hiding if unsure.)
* No SQL, no migration.

## 4. Production LiveKit

The live config currently connects browsers to `alfrzo-calling-test-….livekit.cloud`.

1. LiveKit Cloud → new project (for example `alfrzo-prod`). Keep the test project for the manual CI LiveKit job.
2. In the new project: Settings → Keys → create a key. Note the WebSocket URL (`wss://….livekit.cloud`).
3. Render → service → Environment: set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` to the new values.
   Nothing else: the Content-Security-Policy is built from `LIVEKIT_URL` automatically.
4. Deploy (your approval). Then `/call-test` and one real 1:1 call between two test accounts.
5. `node tools/live-smoke.mjs https://alfrzo-ilm.onrender.com` should no longer say "looks like a TEST project".

## 5. Render

Check in the Render dashboard (Claude has no Render access):

* Branch `main`; Auto-Deploy as you want it (`render.yaml` says off = Manual Deploy only).
* Build command `true`, start command `node server/server.js`, health check path `/api/health`, Node 22.
* Environment (names only): `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable / anon key - never the service-role
  key), `SITE_URL`, `CONTACT_EMAIL`, `TRUST_PROXY=1`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
  Payments only later: `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
* Logs after a deploy: the server prints each configuration problem at start as a `WARNING:` line; there should
  be none (also look for `error`).
* Plan: free sleeps after ~15 minutes without visitors (first visit ~1 minute). Starter is paid - your decision.

## 6. Supabase migrations 017 → 021 (owner, SQL Editor)

Files: `supabase/migrations/017_articles.sql`, `018_scholar_profile_reviews.sql`, `019_call_requests.sql`,
`020_dashboards.sql`, `021_search.sql`. Details per file: `docs/DATABASE_MIGRATIONS.md`.

1. Backup: Dashboard → Database → Backups (a recent one exists), or a manual backup.
2. Run `supabase/DATABASE_HEALTH_CHECK.sql` → expect **27 of 32** (rows 28–32 fail). Anything else: stop and send the
   failing row numbers.
3. Run the five files **one at a time, in order**, the whole file each time. Each is one transaction; if one stops
   with an error nothing of that file is applied - stop and send the error text (never a key).
   A file refuses with `MISSING_PREVIOUS` if the one before it is missing, `ALREADY_APPLIED` if it already ran.
4. Health check again → **32 of 32**.
5. Rollback only if needed, newest first: `supabase/rollback/021_revert_search.sql`, then 020, … (never automatic).

## 7. Read-only smoke test (after 6)

```
node tools/live-smoke.mjs https://alfrzo-ilm.onrender.com            # add --shots DIR for phone screenshots, --json for a report
```

Signed out, phone size; never signs in or changes anything. Checks health, security headers, that the browser key is
public, no secret in the public config, which LiveKit host is used, every public page (English) and search in
Hindi / Urdu / Arabic, sideways scrolling, reels without a video file, and which migrations the pages see
(017 / 018 / 019 / 021). Exit code 1 if a check fails. It is tested against the local test site in CI (`e2esmoke`).

## 8. Signed-in flows (owner, with test accounts - not real members)

| Flow | Expected |
|---|---|
| Sign up, log in, log out | works; `/hub` shows the member hub |
| Scholar: dashboard → Profile → City / State | saved; digits / links refused; scholar appears under the city in `/search` |
| Member reviews a finished consultation | stars on `/ulama` and the scholar page |
| Scholar dashboard Overview / Reviews / Earnings / Calls | own figures only |
| Admin: Overview, Analytics (CSV), Reels (pending + published), Articles | works; only for admins |
| Call Now: member → available scholar; scholar accepts | call opens; a declined / missed request notifies |
| Voice and video call, camera switch | audio + video both ways (after 4) |
| Global search: words in Hindi / Urdu / Arabic / English, Quran / Hadith tab, filters, city | public content only |
| Articles: write (scholar), publish, read, save | drafts never public |
| Notifications | new answer, missed call, review |

## 9. Payments (later, separate approval)

Code review (server/payments.js, unchanged): webhook signature = HMAC-SHA256 of the raw body with a timing-safe
compare; body limit 1 MB; the order's owner and purpose come from our database, never from the webhook body;
`verify` re-fetches the payment from Razorpay and checks order, amount and currency; Premium / booking activation and
refunds are idempotent (a repeated webhook changes nothing); the browser can never mark anything as paid. Covered by
`npm test` (incl. bad / missing signature, over-large body, signed non-JSON, wrong amount / currency, replays,
refunds, outages).

When you switch payments on:
1. Render env: `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   (a new long random webhook secret). Start with Razorpay **Test mode** keys.
2. Razorpay Dashboard → Webhooks → URL `https://alfrzo-ilm.onrender.com/api/payments/webhook`, events
   `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`, the same secret.
3. Deploy; `/api/health` shows `payments: true`. One test-mode Premium purchase, one consultation payment, one refund.
4. Only then Live mode keys (and a new webhook in Live mode).
