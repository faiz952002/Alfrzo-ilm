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
| 3 | Reel warning from the first audit | - | resolved: not broken (see section 3) |
| 4 | Separate production LiveKit project | owner | open (live uses a TEST project) |
| 5 | Render settings + logs checked | owner | open |
| 6 | Migrations 015 → 021 on production, health check 32/32 | owner | done (2026-12-06: 015 → 021 applied, health check 32 of 32) |
| 7 | Read-only smoke test after 6 | Claude, on your go-ahead | done (36 ok, 0 failed; only warning: LiveKit TEST project, item 4) |
| 8 | Signed-in flows with test accounts | owner | open (ready to start) |
| 9 | Payments (Razorpay) | owner | on (2026-12-07): keys + webhook set in Render/Razorpay, `/api/health` payments=true, smoke 39 ok; first real Rs 99 Premium payment received. Razorpay KYC review still open; Terms / Refund / Contact pages are live (item 15) |
| 10 | Render plan: free sleeps after ~15 min; Starter (paid) before launch | owner | your decision |
| 11 | Phase 9: migration 022 (phone alerts) in the SQL Editor, then health check 33/33, then deploy | owner | done (2026-12-07) |
| 12 | Phase 10: migration 023 (scholar onboarding) in the SQL Editor **before** the deploy, then the short check (columns, triggers, approval copies the fields), then deploy | owner | done (2026-12-07) |
| 13 | Phase 11 (speed + SEO): deploy only, no SQL. Afterwards, optional: add the site in Google Search Console and submit `https://alfrzo-ilm.onrender.com/sitemap.xml` | owner | deployed (Search Console optional) |
| 14 | Speed 2 (all JavaScript as one file, kept by browsers for a year): deploy only, no SQL, no new setting. If anything looks wrong after the deploy, set `JS_BUNDLE=0` in Render and deploy again (the separate files come back as before) | owner | deployed (checked 2026-12-20: the live site loads `/js/app.bundle.js`) |
| 15 | Policy pages `/terms`, `/refund`, `/contact` (Razorpay needs them): deploy only, no SQL. Business: Alfrzo Ilm, Dhanbad, Jharkhand; email = `CONTACT_EMAIL`. Refund rules: Premium full refund within 7 days; consultation full refund if cancelled 2+ hours before, or if the scholar cancels / does not attend | owner | deployed (checked 2026-12-20: `/terms`, `/refund`, `/contact` open on the live site without errors) |
| 16 | Daily features (`/daily`, `/prayer`, `/calendar`, `/tasbeeh`, `/qibla`, `/zakat`): deploy only, no SQL | owner | deployed (checked 2026-12-20: all six pages open on the live site, phone and desktop, Hindi and English, no errors) |
| 17 | Prayer reminders: migration **024** in the SQL Editor (before or after the deploy; without it the reminder card simply does not show and the server logs one warning), then the health check (35/35 with the old file, 35/36 with the new one until 025 runs). Reminders need the server awake (UptimeRobot every 5 minutes, or the paid Render plan) | owner | done (2026-12-20; checked: RLS on, 2 policies, members only, visitors refused) |
| 18 | Tasbeeh sync: migration **025** in the SQL Editor (after 024; without it the tasbeeh simply stays on the device), then the health check (36/37 with the new file until 026 runs) | owner | done (2026-12-20; checked: RLS on, 2 policies, members only, visitors refused) |
| 19 | Bookmarks sync: migration **026** in the SQL Editor (after 025; without it Quran / hadith / dua bookmarks simply stay on the device), then the health check (37/38 with the new file until 027 runs) | owner | done (2026-12-20; checked: RLS on, 2 policies, members only, visitors refused) |
| 20 | Quran progress sync: migration **027** in the SQL Editor (after 026; without it "continue reading" and the khatam progress simply stay on the device), then the health check **38/38** | owner | done (2026-12-20; checked: RLS on, 2 policies, members only, visitors refused) |
| 21 | Popular / most read articles: migration **028** in the SQL Editor (after 027; without it the site simply shows no such lists), then the health check **39/39** | owner | done (2026-12-28; checked: the table is there and closed to visitors, `library_stats` answers; health check not run yet) |
| 22 | "The scholar is in another consultation" although the call is over: migration **029** in the SQL Editor (after 028), then the health check **40/40**. Without it the app helps only the same person (it calls again in the time that is still open); others wait until the hour is over | owner | done (2026-12-28; checked: the column `seen_at` is there, the table is closed to visitors; health check not run yet) |
| 23 | Notes after a call, "tell me when free", prayer / fasting record on every device: migration **030** in the SQL Editor (after 029), then the health check **41/41**. Without it these three stay hidden or on the device only; everything else works | owner | open |

## 3. Reels: the first audit's "broken reel" was a false alarm

The first audit saw a 400 when the app asked storage to sign a reel's video link and concluded the file was missing.
A later check showed the video plays: before migration **015** the reels bucket is public and has no rule to sign
with, so signing is refused and the app uses the public address (as designed). After 015 the bucket is private and
signing works for published reels of verified scholars. Nothing needs to be hidden.

Kept from that work (useful later): a reel whose file really is missing shows "This video is not available right
now", and Admin → Reels lists published reels with a **File missing** marker and **Hide** (nothing deleted).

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

## 6. Supabase migrations 015 → 021 (owner, SQL Editor)

**Done on 2026-12-06:** 015 → 021 applied one at a time in the SQL Editor; health check **32 of 32**. The steps below
stay as the reference for another project or a restore.

Files, in order: `supabase/migrations/015_trust_safety.sql`, `016_category_groups.sql`, `017_articles.sql`,
`018_scholar_profile_reviews.sql`, `019_call_requests.sql`, `020_dashboards.sql`, `021_search.sql`.
Details per file: `docs/DATABASE_MIGRATIONS.md` (015: admin two-step verification stays **off** by default, so no
admin is locked out; the reels bucket becomes private and published reels keep playing through signed links).

1. Backup: Dashboard → Database → Backups (a recent one exists), or a manual backup.
2. Run `supabase/DATABASE_HEALTH_CHECK.sql`. Expected with 001–014: **25 of 32** (rows 26–32 fail).
   With 001–016 it would be 27 of 32 (start at 017). Any other result: stop and send the failing row numbers.
3. Run the missing files **one at a time, in order**, the whole file each time. Each is one transaction; if one stops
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
(014 / 015 / 016 / 017 / 018 / 019 / 021). Exit code 1 if a check fails. It is tested against the local test site in CI (`e2esmoke`).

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
The payment screens are also tested in a real browser against a FAKE Razorpay (`tests/e2e/payments.test.mjs`, set `e2epay`,
in CI): Premium purchase, closed / failed / not-yet-captured checkout, the signed webhook, a paid consultation booking and
a forged confirmation. After the keys are set, `node tools/live-smoke.mjs <site>` also checks that the server, the browser
config and the page rules (CSP) agree that payments are on.

When you switch payments on:
1. Render env: `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   (a new long random webhook secret). Start with Razorpay **Test mode** keys.
2. Razorpay Dashboard → Webhooks → URL `https://alfrzo-ilm.onrender.com/api/payments/webhook`, events
   `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`, the same secret.
3. Deploy; `/api/health` shows `payments: true`. One test-mode Premium purchase, one consultation payment, one refund.
4. Only then Live mode keys (and a new webhook in Live mode).
