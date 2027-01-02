# Alfrzo Ilm – Database Migrations

All database setup lives in `supabase/migrations/`. Run the files **in number order, each once**.

| # | File | What it does | Re-run behaviour |
|---|---|---|---|
| 000 | `000_preflight_check.sql` | **Read-only.** Shows what already exists. For a new project every number must be `0`. | always safe |
| 001 | `001_base_schema.sql` | Base tables, security rules (RLS), triggers, views, 10 categories, `question-images` bucket | refuses: `ALREADY_APPLIED` (nothing changed) |
| 002 | `002_suspension_and_admin_tools.sql` | Fixes, account suspension, Premium priority, admin tools | refuses: `ALREADY_APPLIED`; refuses `MISSING_PREVIOUS` if 001 is missing |
| 003 | `003_scholar_applications_and_payments.sql` | Scholar applications, server-only payment functions, abuse limits | safe to re-run; refuses if 002 is missing |
| 004 | `004_private_questions_consultations_chat_reels.sql` | Private questions, consultations, chat, reels, `reels` bucket | safe to re-run; refuses if 003 is missing |
| 005 | `005_security_hardening.sql` | **New.** Exact permissions, function allow-list, profiles for users who signed up early | safe to re-run (always ends in the same state) |
| 006 | `006_phase1_fixes.sql` | Phase 1 fixes (the SQL of `patch_004.sql`, unchanged) + exact permissions for what it adds | refuses: `ALREADY_APPLIED`; refuses `MISSING_PREVIOUS` if 005 is missing |
| 007 | `007_premium_refund_correction.sql` | Premium refunds remove only the days the refunded payment bought; each refund applied once | refuses: `ALREADY_APPLIED`; refuses `MISSING_PREVIOUS` if 006 is missing |
| 008 | `008_profile_settings.sql` | Profile photo (private `avatars` bucket), consultation-notification preference, display-name check on change. Additive only | refuses: `ALREADY_APPLIED`; refuses `MISSING_PREVIOUS` if 007 is missing |
| 009 | `009_calls.sql` | In-app calls (booking-restricted), group sessions (voice only), app settings with fixed bounds, Jitsi fallback rule | refuses: `ALREADY_APPLIED`; refuses `MISSING_PREVIOUS` if 008 is missing |
| 010 | `010_contact_info_digits.sql` | Contact info written with other digits (see below) | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 009 |
| 011 | `011_call_member_suspension.sql` | Suspended group members blocked; shared call predicate | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 009 |
| 012 | `012_call_room_status.sql` | Read-only room status for the server's LiveKit reconciler | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 011 |
| 013 | `013_group_live_call.sql` | Late acceptance: running call id in `group_session_list` | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 011 |
| 014 | `014_scholar_public_photo.sql` | Verified scholars' current photo readable by everyone; everyone else's stays private | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 008 |
| 015 | `015_trust_safety.sql` | Reels review for new scholars + private reels bucket, private scholar documents, admin two-step verification (off) | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 014 |
| 016 | `016_category_groups.sql` | Category groups: 8 groups + 80 subcategories (existing categories reused, names kept); a question or reel is never filed under a group | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 015; `SLUG_TAKEN` if a group slug is in use |
| 017 | `017_articles.sql` | Articles per subcategory (scholars write, admins review and publish) + saved articles; public read only through `article_feed` | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 016 |
| 018 | `018_scholar_profile_reviews.sql` | Scholar languages / experience / education, "available now" switch, reviews after a finished consultation; rating in `scholar_directory` | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 017 |
| 019 | `019_call_requests.sql` | "Call now": a member asks an available scholar for a call; accepting makes a normal consultation for now; missed-call notice when a caller cancels | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 018 |
| 020 | `020_dashboards.sql` | Read-only dashboard figures: member hub, a scholar's own figures and earnings, admin analytics | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 019 |
| 021 | `021_search.sql` | Global search over public content (Hindi / Urdu / Arabic spellings), scholar city / state | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 020 |
| 022 | `022_push.sql` | Phone / desktop alerts (Web Push): a member's devices (own rows only, browser push services only), a queue that only the server reads, `push_claim` / `push_drop` for the server (service role) | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 021 |
| 023 | `023_scholar_onboarding.sql` | Scholar onboarding: an application can carry languages, experience, education, city and state (cleaned, limited, no contact details); every active admin is notified of a new application; approval copies these fields to the new scholar profile | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 022 |
| 024 | `024_prayer_reminders.sql` | Prayer reminders: a member's own reminder setting (place rounded to about 1 km, time zone, method, Asr rule, prayers, minutes before), written only through a checked function; the list for the server (service role) only, which sends the alerts through 022 | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 023 |
| 025 | `025_tasbeeh_sync.sql` | Tasbeeh counts with the account: a member's own counts per day and phrase, written only through a checked function that keeps the higher count (never adds twice, never lowers); nobody else can read them | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 024 |
| 026 | `026_bookmarks_sync.sql` | Quran, hadith and dua bookmarks with the account: a member's own bookmarks (checked references only), written only through a checked function that keeps the newest change per bookmark (a removal on one device is not undone by an older copy); at most 1000 per member; nobody else can read them | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 025 |
| 027 | `027_quran_progress_sync.sql` | Quran reading progress with the account: a member's own "continue reading" verse and khatam progress (checked values), written only through a checked function that keeps the newest change of each; nobody else can read it | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 026 |
| 028 | `028_library.sql` | How often the articles of the library are read ("Popular", "Most read"): one number per article and month, no name, account or device; the table is closed, two checked functions count and give the totals | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 027 |
| 029 | `029_call_now_busy.sql` | "The scholar is in another consultation" only while that is really so: a free "call now" counts until its call is over (or 2 minutes when none came), not for the whole hour; a one-to-one call where nobody was seen for 3 minutes ends by itself. Three functions, one empty column; bookings and paid times as before | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 028 |
| 030 | `030_notes_alerts_worship.sql` | The scholar's note after a consultation (only the two people read it), "tell me when the scholar is free" (one notification, 24 hours), a member's own record of prayers, fasts and missed ones to make up (nobody else can read it), and `call_state` names the consultation of a call. Four new tables, two functions replaced; existing rows, bookings, payments and permissions as before | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 029 |
| 031 | `031_wallpapers.sql` | The photo wallpaper gallery: categories, photos with source and licence, a member's favourites and downloads, two counters, a picture bucket only admins write to (docs/WALLPAPERS.md) | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 030 |
| 032 | `032_wallpapers_privacy.sql` | Corrections to 031: the permission note and the adding admin are no longer public, a guest's download is only counted (no row), admins can really delete a picture from the bucket. No row is changed | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 031 |
| 033 | `033_languages.sql` | `profiles.language` accepts the app's 11 languages (before: Hindi, English, and Urdu / Arabic where added by hand). No row is changed | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 032 |
| 034 | `034_odia.sql` | `profiles.language` accepts Odia too (the app's 12th language). No row is changed | refuses: `ALREADY_APPLIED`; `MISSING_PREVIOUS` without 033 |
| – | `../DATABASE_HEALTH_CHECK.sql` | **Read-only.** 41 checks for a project with **001–030**; every row must be `true` | always safe |

## Relation to the old files

`001`–`004` contain the **unchanged** SQL of `supabase/schema.sql`, `patch_001.sql`, `patch_002.sql`, `patch_003.sql`
(0 lines removed). Only safety lines were added:

* a `begin; … commit;` transaction around `schema.sql` (the patches already had one), so a file either applies completely or not at all;
* a guard at the top that stops with a clear message (and changes nothing) when a file was already applied or the previous one is missing.

The old files stay in the repository for history. **Use the migrations folder for new projects.**
Why the guards matter: running the old `schema.sql` or `patch_001.sql` a second time fails half-way and could restore older
security functions (in a test this made a private question visible in the public feed). The guards make that impossible.

## Why 005 is needed

Supabase gives new tables and functions in `public` broad default permissions. The old files revoke most of them, but not on the
3 views created by patch_003 (`consultation_list`, `conversation_list`, `reel_feed`): visitors received insert/update/delete rights there
(not exploitable today because those views cannot be written through, but not intended). Some Supabase projects instead give **no**
function permissions by default, which breaks the security-rule helpers ("Could not load data"). 005 makes the final state identical in
both cases: exactly the 96 intended table/column permissions and an explicit function allow-list.

## Tested (local PostgreSQL 16 with a Supabase stand-in; not on a real Supabase project)

| Test | Result |
|---|---|
| Fresh project, 3 kinds of default permissions (plain, Supabase-like, no function defaults): 000 → 001…005 | all OK, health check **20/20** in each |
| Same database as the old 4 files (schema dump, excluding permissions) | **0 differences** |
| App test suites on a database built only from 001–005 | 19/19 + 12/12 database tests, **23/23 browser flows** |
| Every file run a second time | 001/002 refuse cleanly, 003–005 OK, schema **unchanged**, health 20/20 |
| 002 on an empty project | refuses (`MISSING_PREVIOUS`), 0 objects created |
| Users who signed up before setup | profiles created by 005 |
| Old 4 files without 005 on Supabase-like defaults | health check **16/20** (it detects the extra permissions) |
| Phase 1 patch (`patch_004.sql`) run directly on top of 001–005 | applies, but health check **16/20**: it leaves the new 2-hour helper open and the old check did not know the new rules → use **006** instead |

## 006 – Phase 1 fixes

`006_phase1_fixes.sql` = the unchanged SQL of `patch_004.sql` between a guard and a permissions block:

| Object added / changed | Visitors (`anon`) | Logged-in users | Why |
|---|---|---|---|
| `consultation_housekeeping()` | ❌ | ✅ run | "My bookings", the scholar dashboard, booking and cancelling release expired unpaid holds first |
| view `bookable_slots` (new) | ✅ read | ✅ read | the public booking page reads it: open future slots of verified scholars **plus** held slots whose unpaid hold is older than 15 minutes (free again). No public function is needed; booking releases the old hold before it books. The health check fails if its 15 minutes and housekeeping's ever differ. |
| `consultation_cancel_cutoff()` (2-hour rule) | ❌ | ❌ | used only inside `cancel_consultation()` (runs with owner rights) |
| `reel_viewed(uuid)` | ❌ (was ✅) | ✅ run | M3: views are counted for logged-in users only, once per person |
| table `reel_views` | ❌ | ❌ | RLS on, no policies; only `reel_viewed()` writes it |
| view `consultation_list` (+ `can_cancel`) | ❌ | ✅ read | rows limited to the caller inside the view; the 2-hour rule is written in (`interval '2 hours'`) because a function called inside a view is checked against the reader, and the helper is closed. The health check fails if the view and the helper ever differ. |
| trigger functions `answers_sync_counts`, `questions_before_delete` | ❌ | ❌ | run by the database only |

Guard: refuses (and changes nothing) when 005 has not run (`MISSING_PREVIOUS`) or when 006 is already complete (`ALREADY_APPLIED`).
A project that ran the raw `patch_004.sql` after 005 may still run 006: it re-applies the same SQL and fixes the permissions.
The live app (older code) keeps working after 006: it never calls housekeeping and reads `scholar_slots` directly.

## 007 – Premium refund correction

| Rule | How |
|---|---|
| A refund removes only the Premium days **that payment** bought | `payments.premium_days` + `payments.subscription_id` are recorded by `activate_premium`; a refund shortens that subscription by those days. A subscription is never cancelled as a whole. |
| Other paid days stay | two payments = 60 days; refunding one leaves 30 days active |
| Admin-granted days are never removed | only the payment's own days are subtracted; extending an admin grant keeps provider `admin_grant` |
| A consultation refund never touches Premium | consultation refunds keep the 006 rule (booking cancelled / "refund due" cleared, on a full refund) |
| A repeated webhook is applied once | every refund is stored in `payment_refunds` under the provider's unique refund id |
| Partial refunds | exactly the same share of the bought time is removed, to the microsecond (no rounding). It is computed on the running total of that payment's refunds and only the difference is taken each time, so many small refunds can never remove more than the payment bought; the refunded amount can never exceed the payment; the payment becomes `refunded` when fully refunded |
| Expired / cancelled subscriptions | are never re-activated by a refund; an active one whose new end date is in the past becomes `cancelled` |
| Server only | `apply_payment_refund(payment, refund_id, amount)` and `mark_payment_refunded` (old entry point = full refund of what is left) run only with the server's service key; `payment_refunds` is closed to visitors and users |

The server (`server/payments.js`) passes Razorpay's refund id and amount from the signed `refund.processed` webhook;
`refund.failed` changes nothing. On a database without 007 it falls back to the old rule.

## 008 – Profile and settings

* `profiles.avatar_path` – optional profile photo. Files go to a new **private** bucket `avatars` (1 MB, jpeg/png/webp).
  Only the owner can upload, read (signed link) and delete files in their own folder; the path must point into that folder.
* `profiles.notify_consult` (default ON) – when switched off, consultation notifications (`type = 'consult'`) are not created
  for that person. Important account notifications (`system`) and all other types are unchanged.
* `profiles_before_update` – a display name is checked **only when it is changed**: trimmed, 1–60 characters, no invisible or
  control characters, no phone numbers / emails / links. Existing names are never rewritten.
* Nothing is removed; payments, refunds and the RLS rules of existing tables are not touched.
* The app works on a database **without** 008: the photo option and the consultation switch are simply not shown.

## 010 – Contact info written with other digits  *(applied on production)*

File: `supabase/migrations/010_contact_info_digits.sql` (run **after 009**). Rollback, never automatic:
`supabase/rollback/010_revert_contact_info_digits.sql`.

* New internal function `normalize_digits(text)`: the 120 digits of 12 scripts (Devanagari, Arabic-Indic, Extended
  Arabic-Indic, Fullwidth, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam) become ASCII 0–9.
  Letters are never changed. No client access (anon / authenticated cannot call it).
* `contains_contact_info(text)` keeps the **same three expressions of 001**, the same signature, properties and
  permissions; it only reads the normalised text. So a phone number written as `९८७६५४३२१०` is now refused like `9876543210`.
* The 10 functions that call it are not changed. Existing rows are **not** re-checked or modified.
* Guard: refuses `MISSING_PREVIOUS` before 009 and `ALREADY_APPLIED` a second time – the database stays unchanged.
  A self-check at the end rolls everything back if a digit mapping is wrong (`SELF_CHECK_FAILED`).

### Before applying 010 on production (owner only, in the Supabase SQL Editor)

1. Make a **backup** first (Supabase dashboard → Database → Backups, or your own `pg_dump`).
2. **009 must already be applied.** Production today is at 008, so 010 cannot be run yet: it would stop with
   `MISSING_PREVIOUS` and change nothing. Apply 009 first (separate approval), then 010.
3. Run `supabase/DATABASE_HEALTH_CHECK.sql` (read-only) **before** 010. With the current health-check file (which
   also checks 011 and 012), the expected result on a 001–009 project is **19 of 23**, and the only rows with
   `ok = false` are:
   * row **3** “65 functions exist” – details `normalize_digits` (the function 010 adds);
   * row **16** “newest security functions in place” – details `010 contact info reads the digits of 12 scripts`;
   * rows **22** and **23** – the 011 and 012 items (see below).

   These `ok = false` rows are **expected** before 010 / 011 / 012 and are not an error. **Any other row with
   `ok = false` means: stop, do not run 010**, and check that row first.
4. Run the whole 010 file once. It must end with `COMMIT`; any `MISSING_PREVIOUS`, `ALREADY_APPLIED` or
   `SELF_CHECK_FAILED` message means nothing was changed.
5. Run the health check again: it must show **21 of 23** (only rows 22 and 23 – 011 and 012 – fail until those run).
6. The rollback file is only for an emergency, only with the owner's explicit approval and after a backup.

## 011 – Suspended group members  *(applied on production)*

File: `supabase/migrations/011_call_member_suspension.sql` (requires **009**; conventionally run after 010).
Rollback, never automatic: `supabase/rollback/011_revert_call_member_suspension.sql`.

* Fixes a gap in 009: a **suspended group member** could accept a session, be rung, answer and pass `call_join`
  (only the host's suspension was checked). Confirmed by test E1c (`docs/CALLING_PLAN.md` 11.5).
* New internal predicate `call_participant_allowed(uuid)` – `STABLE`, `SECURITY DEFINER`, pinned `search_path`, no
  client access: participant and host not suspended, booking / session rules, **strict** deadline.
* `call_join` calls it in a **separate statement** after housekeeping, late join and reactivation; every 009 check
  (answer first, capacity, …) stays. `call_answer` / `group_session_respond`: a suspended person cannot accept
  (declining stays possible). `group_call_start` does not ring suspended members; `call_incoming` shows a suspended
  person nothing.
* The five replaced functions keep signature, language, security, `search_path`, volatility, owner and permissions –
  checked at the end (`SELF_CHECK_FAILED` rolls everything back). Guard: `MISSING_PREVIOUS` without 009,
  `ALREADY_APPLIED` a second time.
* Rollback: refuses with `DEPENDENT_PRESENT` while 012 exists (revert 012 first); restores the **exact** 009 bodies
  (md5-checked). **Warning:** the rollback brings the suspended-member gap back.

## 012 – Room status for the server  *(applied on production)*

File: `supabase/migrations/012_call_room_status.sql` (requires **011**). Rollback, never automatic:
`supabase/rollback/012_revert_call_room_status.sql`.

* New function `call_room_status(text[])` for the server's LiveKit room reconciler: per room name `known`, `live`,
  `seconds_remaining` and the ids of the allowed joined participants – no names, user ids, e-mails or booking data.
* Read-only (`STABLE`, no housekeeping), room names must match `^c_[0-9a-f]{32}$`, at most 200 per call, unknown rooms
  `known = false`. `SECURITY DEFINER`, pinned `search_path`, `row_security = off`, owned by the owner of the call
  tables, **execute only for `service_role`** – owner, attributes and permissions are checked at the end
  (`SELF_CHECK_FAILED`). Guard: `MISSING_PREVIOUS` without 011, `ALREADY_APPLIED` a second time.
* Rollback removes only this function (switch LiveKit calls off first).

## 013 – Late acceptance of a group session  *(applied on production)*

File: `supabase/migrations/013_group_live_call.sql` (requires **011**, not 012). Rollback, never automatic:
`supabase/rollback/013_revert_group_live_call.sql`.

* Fixes a gap in 009: a member who **accepts after the host started** the session's call could not find the call.
  `call_join` already admits them (late-join insert, capacity, strict deadline, shared predicate), but the call id was
  only in `call_history`, which lists calls the person already has a participant row for – a late acceptor has none.
* `group_session_list` gets **one new last column**, `live_call_id`: the session's ringing / active call from
  `calls` (the only source of call state), shown only to the host or an **accepted** member, only while the session
  is scheduled and neither the viewer nor the host is suspended. Only the id – never the room name. Joining still goes
  only through `call_join` (unchanged).
* Existing columns, their order, owner, options and permissions (`SELECT` for `authenticated` only) are checked at the
  end (`SELF_CHECK_FAILED`). Guard: `MISSING_PREVIOUS` without 011, `ALREADY_APPLIED` a second time.
* Rollback: refuses with `DEPENDENT_PRESENT` if another view uses `group_session_list`; drops and recreates the view
  exactly as 009 defined it and restores and checks owner and permissions. **Warning:** brings the gap back (the app
  then falls back to `call_history`).

## 015 – Trust and safety  *(applied on production)*

File: `supabase/migrations/015_trust_safety.sql` (requires **014** and `auth.jwt()`, which every Supabase project has).
Rollback, never automatic: `supabase/rollback/015_revert_trust_safety.sql`.

* **Reels review.** A scholar's first reels (setting `reels.review_first`, default 3, 0–50, 0 = off) start as `pending`
  and appear only after an admin approves them (`admin_review_reel`, audited `reel_approved` / `reel_rejected`, optional
  note shown to the scholar). Existing reels keep their status. The `reels` bucket becomes **private**: a video file
  can be read (signed link) only when its reel is published and its scholar verified and not suspended
  (`reel_file_visible`), plus by the owner and admins. Before 015 the app falls back to the public address.
* **Scholar documents.** New private bucket `scholar-docs` (5 MB, PDF/JPEG/PNG/WebP, own folder, 10 files per person;
  only the owner and admins read or delete). `scholar_applications.documents` (max 5) may only list files that were
  really uploaded into the applicant's own folder (trigger). Optional – an application without files works as before.
* **Admin two-step verification.** `admin.mfa_required` (default **off**). When on, `is_admin()` is true only in a
  session that used the authenticator code (`aal2`), so every admin right (RPCs and RLS) needs it. It can only be
  switched on from such a session (`MFA_FIRST`). `my_admin_status()` tells the admin screen what is missing.
  **Before switching it on:** every admin turns on two-step verification in Settings (Supabase Auth MFA/TOTP must be
  enabled in the Supabase dashboard), otherwise that admin loses admin access until they set it up.
* Rollback: puts back the 014 functions, makes the reels bucket public again, turns `pending`/`rejected` reels into
  `hidden`, removes the documents column (files stay in the private bucket) and both settings rows; audit row
  `migration_reverted`. Refuses `NOT_APPLIED` / `ALREADY_REVERTED`.
* Tested: `tests/db15.test.mjs` (12 tests) and `tests/migrations.sh` M15-1…5, R15-1…7 (upgrade with data, second run,
  wrong order, failure inside, rollback, schema fingerprint equal to 014, re-apply).

## 016 – Category groups  *(applied on production)*

File: `supabase/migrations/016_category_groups.sql` (requires **015**). Pictures: `public/img/cats/` (made by
`tools/extract_categories.py` from `design/categories-mockup.png`).
Rollback, never automatic: `supabase/rollback/016_revert_category_groups.sql`.

* `categories` gets `parent_id` (its group), `is_group`, `color` (8 names), `image` (file in `/img/cats/`),
  `description_hi` / `description_en`. RLS and permissions of `categories` are unchanged (read: everyone; write: admins).
* 8 groups and 80 subcategories (`design/categories-mockup.png`). Existing categories with the same slug are reused –
  same id, same names (aqeedah, namaz, zakat, family, nikah); quran-hadith, halal-haram, roza, hajj and akhlaq are put
  in "Islamic & Spirituality". A category an admin added keeps no group. Old questions keep their category.
* Triggers: a parent must be a group (`PARENT_NOT_GROUP`); a group with subcategories stays a group
  (`GROUP_HAS_SUBCATEGORIES`); a question or reel can never be filed under a group (`CATEGORY_IS_GROUP`).
* The ids 016 created and the old order of reused categories are kept in the audit row `migration_016_created`.
* Rollback: removes the triggers, the groups, the new subcategories that nothing uses (one used by a question stays
  as a plain category, the question keeps it), the new columns; restores the old order; audit row `migration_reverted`.
* The app works before and after 016: without groups it shows the plain category list as before.
* Tested: `tests/migrations.sh` M16-1…5, R16-1…7 (fresh, upgrade with data, admin-added category kept, second run,
  wrong order, failure inside, rollback with a question in a new category, schema fingerprint equal to 015, re-apply)
  and the browser tests (every group and every one of the 85 topics opens its own page).

## 017 – Articles  *(applied on production)*

File: `supabase/migrations/017_articles.sql` (requires **016**). No data is added (no made-up articles).
Rollback, never automatic: `supabase/rollback/017_revert_articles.sql`.

* `articles` (subcategory, author, title, summary, body, language, status draft / pending / published / rejected /
  hidden, admin note) and `article_saves` (user, article). RLS on both.
* Writing: verified scholars and admins only, never under a group (`CATEGORY_IS_GROUP`), no phone / e-mail / links
  (`CONTACT_INFO`), at most 20 new articles a day (`RATE_LIMIT`), not while suspended (`SUSPENDED`).
* A scholar can only save a draft or send it for review (`pending`); only an admin publishes, sends back or hides.
  Editing a published article sends it back for review; a hidden article cannot be edited by its author.
  Author, publish date and created date cannot be set by users. Every admin review is an `article_review` audit row.
* Reading: the public reads only `article_feed` (published, author not suspended, no admin note). Drafts and the
  review queue are visible to the author and admins only. Saves are private to each user; only published articles
  can be saved.
* Rollback: refuses (`HAS_ARTICLES`) while any article exists, so no written content is lost; otherwise removes the
  view, both tables and the trigger functions; audit row `migration_reverted`. Refuses `NOT_APPLIED` / `ALREADY_REVERTED`.
* The app works before and after 017: without it the article sections are simply not shown.
* Tested: `tests/db17.test.mjs` (8 tests), `tests/migrations.sh` M17-1…5, R17-1…7 and the browser test
  (scholar writes → admin publishes → visitor reads in the topic → user saves → edit goes back to review → delete).

## 018 – Scholar profile and reviews  *(applied on production)*

File: `supabase/migrations/018_scholar_profile_reviews.sql` (requires **017**). No data is added (no made-up reviews).
Rollback, never automatic: `supabase/rollback/018_revert_scholar_profile_reviews.sql`.

* `scholars` gets `languages` (up to 8, kept in the order typed, repeats removed), `experience_years` (0–80),
  `education` (up to 300), `available_now` + `available_since`. A scholar edits only these four of the new columns
  (`available_since` is set by the database). No phone / e-mail / links (`CONTACT_INFO`). Only a verified scholar who is
  not suspended can switch "available now" on (`NOT_ALLOWED`); it counts for 12 hours.
* `scholar_reviews`: one per **completed** consultation (`NOT_COMPLETED`), only by the person who booked it
  (`NOT_ALLOWED`), not while suspended (`SUSPENDED`), 1–5 stars + optional comment (up to 500, no contact info).
  The writer may change or delete it; only an admin hides / shows it (`review_hidden` / `review_shown` audit rows);
  a hidden review is locked for its writer. RLS: the writer, the reviewed scholar and admins read the row itself.
* Public read: `scholar_review_feed` (not hidden, reviewer not suspended, no reviewer name or id).
* `scholar_directory`: the 014 columns, same order, owner and permissions (checked by the migration itself), plus
  `languages`, `experience_years`, `education`, `available_now`, `rating_avg`, `reviews_count` at the end.
* Rollback: refuses (`HAS_REVIEWS`) while any review exists; otherwise puts back the 014 `scholar_directory`
  (same owner and permissions), removes the reviews table, feed view, triggers and the new columns; audit row
  `migration_reverted` (records how many profiles had the new fields filled). Refuses `NOT_APPLIED` / `ALREADY_REVERTED`.
* The app works before and after 018: without it the new fields, the switch, the rating and reviews are not shown;
  `/ulama` lists scholars without them.
* Tested: `tests/db18.test.mjs` (6 tests), `tests/migrations.sh` M18-1…5, R18-1…7 and the browser test
  (scholar fills the profile and goes available → visitor filters on `/ulama` → client rates a finished
  consultation → rating on the profile → admin hides it).

## 019 – Call now  *(applied on production)*

File: `supabase/migrations/019_call_requests.sql` (requires **018**). No data is added.
Rollback, never automatic: `supabase/rollback/019_revert_call_requests.sql`.

* `call_requests` (member, scholar, voice / video, optional topic, status pending / accepted / declined / cancelled /
  expired, the consultation made). A request waits **2 minutes**, then expires. RLS: each side reads only their own
  requests; nobody writes the table directly - only the functions below (caller always from `auth.uid()`).
* `call_request_create`: only to a verified, not suspended scholar who is "available now" (018), not yourself, not
  while suspended, only for a voice / video service the scholar offers (`SERVICE_UNAVAILABLE`), one waiting request
  per person (`ALREADY_WAITING`), at most 6 an hour (`RATE_LIMIT`), not while the scholar has another consultation
  (`BUSY`), topic up to 300 characters without contact info (`CONTACT_INFO`).
* `call_request_respond` (the scholar): decline, or accept -> a normal consultation for **now** with the price and
  length of the scholar's own service. Free: confirmed at once (same internal step as a free slot). Paid: waits for
  the **existing, unchanged** payment flow; the call opens only after payment (the 009 call rules are unchanged).
  `BUSY` is checked again under the same per-scholar lock as bookings. Audit row `call_request_accepted`.
* `call_request_state` (the asker, polled while waiting), `call_request_cancel` (the asker),
  `call_requests_incoming` (the scholar; the asker shown by the chat name rule).
* Notifications (type `call`, already allowed): the scholar about a request that expired unanswered; the asker about
  accepted / declined / expired. **Missed call:** when a caller cancels a one-to-one call while it still rings, the
  person called now gets a "missed call" notice (a timed-out ring was already notified by 009; never twice).
* Payments, payment functions, slot bookings, calls and existing rows are not changed.
* Rollback: refuses (`HAS_OPEN_REQUESTS`) while a request is still waiting; otherwise removes the table, the functions
  and the trigger; consultations made from requests stay; audit row `migration_reverted` counts the requests removed.
* The app works before and after 019: without it the "Call now" buttons are not shown.
* Tested: `tests/db19.test.mjs` (7 tests), `tests/migrations.sh` M19-1…5, R19-1…7 and the browser call tests
  (request -> scholar accepts -> the call rings -> switch camera -> caller hangs up -> missed-call notice; declined).

## 020 – Dashboards  *(applied on production)*

File: `supabase/migrations/020_dashboards.sql` (requires **019**). Adds three **read-only** functions; no table, column,
row, policy or permission on existing objects is changed. Rollback, never automatic: `supabase/rollback/020_revert_dashboards.sql`.

* `scholar_dashboard_stats(days 7–365)`: the signed-in scholar's **own** figures - rating (public reviews), hidden
  reviews counted apart, stars 1–5, followers, answers, consultations by status, upcoming, calls (answered / missed /
  minutes), "call now" requests, and money members paid for their consultations (received, refunded, net).
  `FORBIDDEN` for anyone without a scholars row; `BAD_RANGE` outside 7–365.
* `scholar_earnings(limit 1–100, offset)`: the scholar's own paid consultations (date, kind, length, amount,
  refunded, statuses). **No client identity** is returned. It is not a payout statement (no commission is invented).
* `admin_analytics(days 7–365)`: admins only (`is_admin()`, so the 015 two-step rule applies; a suspended admin is
  refused). Totals per day in **India time** (users, questions, answers, bookings, money received, refunds, calls,
  call minutes), period totals, waiting work (questions, articles, applications, reports, refunds due), top 8
  categories and top 8 verified scholars. No member is named.
* All three: `STABLE`, `SECURITY DEFINER` with a fixed `search_path`; execute for `authenticated` only (anon refused).
* The app works before and after 020: without it the scholar Overview / Earnings tabs are hidden and the admin
  Analytics tab says the update is needed. The member hub (`/hub`), the scholar Reviews and Calls tabs need no 020.
* Rollback: removes the three functions (only if still the read-only versions 020 made); audit row `migration_reverted`.
* Tested: `tests/db20.test.mjs` (5 tests), `tests/migrations.sh` M20-1…5, R20-1…6 and `tests/e2e/dashboards.test.mjs` (8 tests).

## 021 – Global search  *(applied on production)*

File: `supabase/migrations/021_search.sql` (requires **020**). Rollback, never automatic: `supabase/rollback/021_revert_search.sql`.

* Installs `pg_trgm` in schema `extensions` only if it is not there yet (on Supabase it normally is), plus
  `search_norm(text)` (one spelling for Arabic / Urdu letters, no harakat / tatweel, Hindi nukta unified, every digit
  system as 0-9) and `search_terms(text)`. Trigram indexes on questions, answers (text and Quran / Hadith references)
  and articles; a btree index on the scholar's city.
* Search functions, all `STABLE` and **SECURITY INVOKER** (they read the same public views and policies as the pages,
  so private / pending / rejected / hidden / draft content is never found - not even for its owner or an admin):
  `search_questions`, `search_refs` (Quran / Hadith references given in published answers - Option A, no new religious
  text), `search_articles`, `search_scholars` (verified scholars; empty words allowed for city discovery),
  `search_categories`, `search_all` (a few of each + counts) and `scholar_cities()`. Words 2–100 characters
  (`BAD_QUERY`), at most 50 rows per page, offset at most 1000 (`BAD_RANGE`). Nothing is written: no search history
  or tracking on the server (recent searches stay in the browser only).
* `scholars.city` and `scholars.state` (optional, 2–60 letters, no digits / links / e-mail; city level only - no
  address, no GPS). A scholar may update only their own row (`grant update (city, state)`); `scholar_directory`
  gains `city, state` as its last two columns, owner and permissions unchanged.
* The app works before and after 021: without it `/search` keeps the old question search and the city fields are hidden.
* Rollback: removes the functions, indexes and city / state (the number of filled profiles is kept in the audit row),
  puts `scholar_directory` back as 018 made it, and removes `pg_trgm` / `extensions` only if 021 installed them and
  nothing else uses them.
* Tested: `tests/db21.test.mjs` (7 tests, incl. 50,000 questions: rare word ≈7 ms, common word ≈250 ms),
  `tests/migrations.sh` M21-1…5, R21-1…6 and `tests/e2e/search.test.mjs` (9 tests).

## Health check before 006 / 007 / 008 / 009 / 010 / 011 / 012 / 013

The health-check file always describes the newest migration. On a project that has not run the newest file yet, the
rows of that file fail and nothing else. Migration history is never edited: a mistake in an applied file is fixed with a
new forward migration, never by changing or deleting the old one.


| Database state | Health check | Failing rows |
|---|---|---|
| 001–005 | **11 of 20** | 1, 2, 3, 4, 5, 9, 12, 13, 16 |
| 001–006 | **16 of 20** | 1, 3, 5, 16 (the 007 items) |
| 001–007 | **16 of 21** | 4, 8, 9, 16, 21 (the 008 items) |
| 001–008 | **13 of 24** with the current health check (21 of 21 with the 008 version) | 1, 2, 3, 4, 5, 9, 13, 16 – the 009 items (rows 3 and 16 also contain the 010 items); 22, 23, 24 – the 011 / 012 / 013 items |
| 001–009 | **19 of 24** | 3, 16 – the 010 items; 22, 23, 24 |
| 001–010 | **21 of 24** | 22, 23, 24 – the 011 / 012 / 013 items |
| 001–011 | **22 of 24** | 23, 24 – the 012 / 013 items |
| 001–012 | **23 of 24** | 24 – the 013 items |
| 001–013 | **24 of 41** | 25 … 34, 35, 36, 37, 38, 39, 40, 41 – the 014 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–014 | **25 of 41** | 26 … 34, 35, 36, 37, 38, 39, 40, 41 – the 015 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–015 | **26 of 41** | 27 … 34, 35, 36, 37, 38, 39, 40, 41 – the 016 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–016 | **27 of 41** | 28 … 34, 35, 36, 37, 38, 39, 40, 41 – the 017 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–017 | **28 of 41** | 29 … 34, 35, 36, 37, 38, 39, 40, 41 – the 018 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–018 | **29 of 41** | 30 … 34, 35, 36, 37, 38, 39, 40, 41 – the 019 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–019 | **30 of 41** | 31 … 34, 35, 36, 37, 38, 39, 40, 41 – the 020 … 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–020 | **31 of 41** | 32, 33, 34, 35, 36, 37, 38, 39, 40, 41 – the 021 / 022 / 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–021 (32 of 32 with the 32-check file, production 2026-12-06) | **32 of 41** | 33, 34, 35, 36, 37, 38, 39, 40, 41 – the 022 / 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–022 (production since 2026-12-07; 33 of 33 with the 33-check file) | **33 of 41** | 34, 35, 36, 37, 38, 39, 40, 41 – the 023 / 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–023 (production since 2026-12-07) | **34 of 41** | 35, 36, 37, 38, 39, 40, 41 – the 024 / 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–024 | **35 of 41** | 36, 37, 38, 39, 40, 41 – the 025 / 026 / 027 / 028 / 029 / 030 items |
| 001–025 | **36 of 41** | 37, 38, 39, 40, 41 – the 026 / 027 / 028 / 029 / 030 items |
| 001–026 | **37 of 41** | 38, 39, 40, 41 – the 027 / 028 / 029 / 030 items |
| 001–027 | **38 of 41** | 39, 40, 41 – the 028 / 029 / 030 items |
| 001–028 | **39 of 41** | 40, 41 – the 029 / 030 items |
| 001–029 | **40 of 41** | 41 – the 030 items |
| 001–030 | **41 of 41** | none |

The counts for 001–013 … 001–030 were measured (rows above 001–013 were measured with the 24-check version) with the current health-check file (`tests/migrations.sh`) on local
disposable test databases (PostgreSQL 16.15) and in CI on PostgreSQL 16 and 17. 001–021 = 32 of 32 was also measured on the
production Supabase project on 2026-12-06.

## Tested (008)

| Scenario (plain and Supabase-style default privileges) | Result |
|---|---|
| Fresh project 001…008 | health check **21/21** |
| 001–007 **with data** (incl. an unusual existing name), then 008 | 16/21 → **21/21**, existing rows **unchanged**, the existing name kept exactly |
| 008 a second time | refuses `ALREADY_APPLIED`, database **unchanged** |
| 008 before 007 | refuses `MISSING_PREVIOUS`, database **unchanged** |
| An error injected just before `commit` | everything rolled back, database **unchanged**; the real file afterwards → 21/21 |
| `tests/db6.test.mjs` | 7/7 (columns, own-folder photo paths, private bucket, name checks, notification preference, no client access to trigger functions, account deletion) |

## Tested (006 + 007)

Locally (PostgreSQL 16 + Supabase stand-in, plain **and** Supabase-style default permissions; not on a real Supabase project):

| Test | Result |
|---|---|
| Fresh project 000 → 001…007 | health check **20/20** |
| 001–005 **with data** (incl. an older Premium payment), then 006, then 007 | 11/20 → 16/20 → **20/20**, **no rows lost**, the older payment is linked to its subscription |
| 006 / 007 a second time | refuse `ALREADY_APPLIED`, database **unchanged** |
| 007 before 006, 006 before 005 | refuse `MISSING_PREVIOUS`, database **unchanged** |
| An error injected just before `commit` in 006 / 007 | everything rolled back, database **unchanged**; the real file afterwards → 20/20 |
| 001–005 + raw `patch_004.sql`, then 006, 007 | **20/20** |
| App tests on a database built from 001–007 (`tests/reset-db.sh`) | database **55/55**, server **35/35**, browser **23/23** |
| Health check catches: housekeeping or refund function opened/closed for the wrong role, `payment_refunds` readable, `bookable_slots` closed, cutoff / `reel_viewed` opened | 10/10 caught |

## Adding a migration later

1. Create the next number, e.g. `008_<what>.sql`, inside `begin; … commit;`, with a guard if it must not run twice.
2. Every new function needs an explicit `revoke … from public, anon, authenticated` and then `grant execute … to <role>` **in the new
   migration itself** (as 006 and 007 do), and the matching update of `DATABASE_HEALTH_CHECK.sql` (checks 3, 12, 13, 14, 15).
3. Every new table: `enable row level security`, policies, and explicit grants; add it to the health check.
4. Test locally (`tests/reset-db.sh`, `npm run test:db`, `npm run test:e2e`) before running it on Supabase.

Example: 006 adds `consultation_housekeeping()` (logged-in users) and `consultation_cancel_cutoff()` (no direct access); 007 adds
`apply_payment_refund()` (server only). The health check lists all of them.
