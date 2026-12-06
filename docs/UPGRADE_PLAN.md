# Alfrzo Ilm — Upgrade Plan (categories + dashboards + Ulama calling)

Status: **Phases 1–6 merged. Production database: a read-only check of the live site (2026-12-06) shows 014 present and 015 / 016 missing - so 015 … 021 are still to be applied (confirm with the health check). Phase 7 (dashboards - migration 020: member hub `/hub`, scholar Overview / Reviews / Earnings / Calls tabs, admin Overview figures + Analytics with CSV) built and tested on local test databases - 020 NOT applied on production, not deployed (PR #16 merged). Phase 8 (global search - migration 021: scholars, Q&A, Quran / Hadith references from published answers, articles, topics, scholars by city, suggestions, recent searches in the browser only, filters and sorting) built and tested on local test databases - 021 NOT applied on production, not deployed.**
Design reference: the "All Categories (100+)" screenshot sent on 5 Dec 2026 (8 groups × 10 subcategories).

---

## 1. Existing project audit (what is already there)

| Area | Already exists (checked in the code) | Missing / needs work |
|---|---|---|
| Frontend | Vanilla JS app, 32 pages (`public/js/pages`), Hindi + English, light-blue 3D theme, 6-tab bottom nav (Home, Search, Saved, Reels, Bookings, Profile) | — |
| Categories | 1 table `categories` (flat list, 10 Islamic topics: aqeedah, namaz, roza, zakat, nikah, family, halal-haram, hajj, akhlaq, quran-hadith); `/categories` and `/qa?cat=` pages | **No groups / subcategories**, no category dashboards, no subcategory pages, no per-category colour or icon picture |
| Q&A | Ask question, answers by verified scholars, likes, "helpful", saved answers, my questions, moderation | Answers are only Islamic topics today |
| Articles / learning content | — | **No articles table**, no content editor |
| Search | `/search` searches **questions only**; recent searches; voice search on home | Search of categories, scholars, articles |
| Scholars | Directory (`scholar_directory`), profile page, verified badge, photo, qualifications, specialties, bio, followers, scholar application + documents, admin verification | **Languages, experience, education field, rating & reviews, online/available status** |
| Booking | Services per scholar (chat / voice / video, price, duration), slots, booking, payment (Razorpay), refunds, booking list (`/consultations`), chat | **"Call now" (immediate request)** — today a call is only possible in a booked slot |
| Calling | Real LiveKit calls (server makes time-limited tokens, secret never in browser), voice, 1:1 video, group voice, incoming call screen, accept / decline, end, mute, camera on/off, timer, connection status, missed / declined status, call history view, call test page | **Switch front/back camera**, missed-call notification check, "Video Call with Ulama" entry on home |
| Dashboards | User: profile, my questions, saved, bookings, notifications, settings. Scholar: `/dashboard` (profile, services, slots, reels). Admin: `/admin` with tabs overview, moderation, reports, reels, scholars, consults, users, categories, payments, settings, audit; admin 2-step verification | User dashboard hub page; scholar reviews + earnings; admin subcategory + article management, analytics |
| Security | RLS on all tables, roles (user / scholar / admin), suspension, audit log, rate limits, guarded test database | Keep the same rules for every new table |
| Tests | DB tests (PG16/17), 32 browser tests, 18 call tests, real LiveKit audio test, CI on GitHub | Tests for every new phase |

## 2. Current architecture

- **Browser:** `public/` — single-page app, router in `public/js/app.js`, data via Supabase JS (anon key + RLS).
- **Server:** `server/server.js` (Node, on Render) — serves the app, security headers, SEO, payments (`payments.js`, *not touched*), calling API (`server/calls/`: LiveKit tokens, rate limits, room cleanup).
- **Database:** Supabase Postgres, migrations `000`–`015` in `supabase/migrations`, rollback files, health check.
- **Deploy:** Render from branch `integration-release-v1` (you deploy yourself).

## 3. Implementation roadmap (one phase at a time; each phase = own branch, tests, your approval)

| Phase | What | Result you can see |
|---|---|---|
| **1** | Category groups + subcategories (migration 016), "All Categories" page like the screenshot (8 coloured panels, 80 tiles, icons cut from the screenshot), group dashboard `/c/<group>`, subcategory page `/c/<group>/<sub>` with its questions, ask button, search inside the category | Every tile opens its own page |
| **2** | Popular Categories on home: Quran, Hadith, Fiqh, Health, Career, Personal Finance, Education, Family, **Ask Scholar**, **Video Call with Ulama** | Video call visible on home |
| **3** | Category dashboard extras: trending / latest questions, related subcategories, share button, recently viewed (on the phone only), save | Full dashboards |
| **4** | Articles (migration 017): admin / scholar writes articles per subcategory, users read, save, share; shown on dashboards. **Empty until real articles are written** (no fake content) | Learning content |
| **5** | Scholar profile + reviews (migration 018): languages, experience years, education, available-now switch; rating & review only after a finished consultation | Better Ulama directory `/ulama` |
| **6** | Calling additions (migration 019): "Call now" request → scholar accepts → paid/free consultation starts; switch front/back camera; missed-call notification | Instant calls |
| **7** | Dashboards: user hub, scholar reviews + earnings, admin subcategory / article management + simple reports | Role dashboards complete |
| **8** | Global search: categories, subcategories, scholars, articles, questions | One search for everything |

## 4. Database changes required (test database only — production is applied by you)

| Migration | Change | Security |
|---|---|---|
| 016 | `categories`: add `parent_id` (group), `color`, `image`, `description_hi/en`; insert 8 groups + 80 subcategories; existing 10 Islamic categories kept (same ids, moved under "Islamic & Spirituality") so old questions stay linked | Read: everyone; write: admin only |
| 017 | new `articles` (category, author, title, body, status draft/published), `article_saves` | Published: everyone; drafts: author + admin |
| 018 | `scholars`: add `languages`, `experience_years`, `education`, `available_now`; new `scholar_reviews` (1 per finished consultation, 1–5 stars, text) + average in `scholar_directory` | Review only by the booking's user, after it finished |
| 019 | `call_requests` (user → scholar, "call now", expires in 2 min) | Only the two people involved |
| 020 | 3 read-only functions: `scholar_dashboard_stats`, `scholar_earnings`, `admin_analytics` (no table change) | Scholar: own figures only, no client identity; analytics: admins only |
| 021 | `pg_trgm` + search indexes; `scholars.city` / `state` (optional, city level only); read-only SECURITY INVOKER search functions over the public views | Public content only (same as the pages); nothing recorded; scholar edits own city only |

Every migration: rollback file, health check update, DB tests on PG16 + PG17. No existing data deleted, no old migration changed.

## 5. Calling provider and configuration

- **Provider: LiveKit (already built and working).** No new provider needed.
- Server environment variables on Render (already set by you, never in the browser): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, optional `CALLS_*` limits.
- No new secret is needed for phases 1–8.

## Open questions for you

1. **Colours:** the screenshot is purple / night with pastel panels; the site today is the light-blue design you approved. Keep light blue (and use the pastel panel colours inside), or change the whole site to purple?
2. Start with **Phase 1**?
