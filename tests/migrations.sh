#!/usr/bin/env bash
# Migration safety tests (M1-M6, H1) on DISPOSABLE databases only, through the mandatory guard.
# Every database used here is an exact allowlisted key of tests/lib/db-guard.sh; nothing is matched by pattern.
# Any unexpected result stops the script with a non-zero exit code. Production is never touched.
set -euo pipefail
cd "$(dirname "$0")/.."
G="bash tests/lib/db-guard.sh"
M=supabase/migrations
FAILS=0

say()    { printf '%s\n' "$*"; }
expect() { if [ "$2" = "$3" ]; then say "  ok   $1"; else say "  FAIL $1: got [$2] want [$3]"; FAILS=$((FAILS + 1)); fi; }
run()    { $G run "$1" -q < "$2" >/dev/null 2>"$TMPD/err" ; }                 # apply a file; 0 / non-zero
runmsg() { { $G run "$1" -q < "$2" 2>&1 >/dev/null || true; } | tr '\n' ' '; }   # the error text of a refused file
q()      { printf '%s\n' "$2" | $G run "$1" -q -t -A; }
hc()     { $G run "$1" -q -t -A < supabase/DATABASE_HEALTH_CHECK.sql | grep '^99|' | cut -d'|' -f3; }
hcf()    { $G run "$1" -q -t -A < supabase/DATABASE_HEALTH_CHECK.sql | grep '|f|' | grep -v '^99|' | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//'; }
fp()     { $G dump "$1" | grep -v '^--' | grep -vE '^.(un)?restrict ' | md5sum | cut -c1-12; }
fpns()   { $G dump "$1" | grep -v '^--' | grep -vE '^.(un)?restrict ' | grep -v 'pg_catalog.setval(' | md5sum | cut -c1-12; }   # without sequence counters (never transactional in PostgreSQL)
sfp()    { $G dump "$1" --schema-only | grep -v '^--' | grep -vE '^.(un)?restrict ' | md5sum | cut -c1-12; }
sfps()   { $G dump "$1" --schema-only | grep -v '^--' | grep -vE '^.(un)?restrict ' | sort | md5sum | cut -c1-12; }   # the order of lines ignored (a permission taken away and given back moves to the end of the list)
props()  { q "$1" "select l.lanname||'|'||p.provolatile::text||'|'||p.proisstrict||'|'||p.prosecdef||'|'||p.proparallel::text||'|'||coalesce(array_to_string(p.proconfig, ','), '(none)')||'|'||coalesce(p.proacl::text, '(default)')||'|'||md5(p.prosrc)
                from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'public.contains_contact_info(text)'::regprocedure"; }
baseline_ok() {   # number of fixture cases whose answer on database $1 differs from their 'baseline' (migration 001 behaviour)
  node tests/lib/baseline-sql.mjs | $G run "$1" -q -t -A -F '|' | grep -c '|f$' || true
}
M010=$M/010_contact_info_digits.sql
RB010=supabase/rollback/010_revert_contact_info_digits.sql
M011=$M/011_call_member_suspension.sql
RB011=supabase/rollback/011_revert_call_member_suspension.sql
M012=$M/012_call_room_status.sql
RB012=supabase/rollback/012_revert_call_room_status.sql
M013=$M/013_group_live_call.sql
RB013=supabase/rollback/013_revert_group_live_call.sql
M014=$M/014_scholar_public_photo.sql
RB014=supabase/rollback/014_revert_scholar_public_photo.sql
M015=$M/015_trust_safety.sql
RB015=supabase/rollback/015_revert_trust_safety.sql
M016=$M/016_category_groups.sql
RB016=supabase/rollback/016_revert_category_groups.sql
M017=$M/017_articles.sql
RB017=supabase/rollback/017_revert_articles.sql
M018=$M/018_scholar_profile_reviews.sql
RB018=supabase/rollback/018_revert_scholar_profile_reviews.sql
M019=$M/019_call_requests.sql
RB019=supabase/rollback/019_revert_call_requests.sql
M020=$M/020_dashboards.sql
RB020=supabase/rollback/020_revert_dashboards.sql
M021=$M/021_search.sql
RB021=supabase/rollback/021_revert_search.sql
M022=$M/022_push.sql
RB022=supabase/rollback/022_revert_push.sql
M023=$M/023_scholar_onboarding.sql
RB023=supabase/rollback/023_revert_scholar_onboarding.sql
M024=$M/024_prayer_reminders.sql
RB024=supabase/rollback/024_revert_prayer_reminders.sql
M025=$M/025_tasbeeh_sync.sql
RB025=supabase/rollback/025_revert_tasbeeh_sync.sql
M026=$M/026_bookmarks_sync.sql
RB026=supabase/rollback/026_revert_bookmarks_sync.sql
M027=$M/027_quran_progress_sync.sql
RB027=supabase/rollback/027_revert_quran_progress_sync.sql
M028=$M/028_library.sql
RB028=supabase/rollback/028_revert_library.sql
M029=$M/029_call_now_busy.sql
RB029=supabase/rollback/029_revert_call_now_busy.sql
M030=$M/030_notes_alerts_worship.sql
RB030=supabase/rollback/030_revert_notes_alerts_worship.sql
M031=$M/031_wallpapers.sql
RB031=supabase/rollback/031_revert_wallpapers.sql
M032=$M/032_wallpapers_privacy.sql
RB032=supabase/rollback/032_revert_wallpapers_privacy.sql
M033=$M/033_languages.sql
RB033=supabase/rollback/033_revert_languages.sql
M034=$M/034_odia.sql
RB034=supabase/rollback/034_revert_odia.sql
# body md5 + attributes + ACL of the five call functions 011 replaces
f011() { q "$1" "select string_agg(p.proname||'|'||md5(p.prosrc)||'|'||p.provolatile::text||'|'||p.prosecdef||'|'||coalesce(array_to_string(p.proconfig, ','), '')||'|'||coalesce(p.proacl::text, ''), ';' order by p.proname)
                from pg_proc p where p.oid = any (array['public.call_answer(uuid, boolean)','public.group_session_respond(uuid, boolean)','public.group_call_start(uuid)','public.call_join(uuid)','public.call_incoming()']::regprocedure[])"; }
data()   { q "$1" "select md5(coalesce(string_agg(x, '|' order by x), '')) from (
             select p::text x from (select id, display_name, role, language, default_anonymous, notify_answers, notify_followed, created_at, suspended from profiles) p
             union all select q::text from questions q union all select n::text from notifications n
             union all select s::text from subscriptions s union all select y::text from payments y union all select k::text from consultations k) z"; }
TMPD="$(mktemp -d)"; trap 'rm -rf "$TMPD"' EXIT

fresh() {   # $1 key, $2 plain|supabase : exact allowlisted database, shim, optional Supabase-style default privileges
  $G reset "$1" >/dev/null
  run "$1" tests/supabase_shim.sql
  if [ "$2" = supabase ]; then
    q "$1" "alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
            alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
            alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;" >/dev/null
  fi
}
upto() { local f n; for f in $M/0[0-9][0-9]_*.sql; do n="$(basename "$f" | cut -c1-3)"; [ "$((10#$n))" -ge 1 ] && [ "$((10#$n))" -le "$2" ] || continue; run "$1" "$f" || { say "  FAIL applying $f"; cat "$TMPD/err"; exit 1; }; done; }
seed() {
  q "$1" "insert into auth.users(id,email,raw_user_meta_data) values
   ('11111111-1111-1111-1111-111111111111','u1@example.com','{\"display_name\":\"π ʒ^07 !\"}'),
   ('22222222-2222-2222-2222-222222222222','s1@example.com','{\"display_name\":\"Scholar One\"}');
  update profiles set role='scholar' where id='22222222-2222-2222-2222-222222222222';
  insert into scholars(id,verified,verified_at,qualifications) values ('22222222-2222-2222-2222-222222222222',true,now(),'Mufti');
  insert into questions(user_id,category_id,title,body,status) values ('11111111-1111-1111-1111-111111111111',(select id from categories where slug='zakat'),'Is zakat due on gold jewellery?','Test body','open');
  insert into consultations(user_id,scholar_id,kind,price_paise,duration_min,starts_at,status,meeting_room) values ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','video',0,30,now()+interval '1 day','confirmed','roomabc');
  insert into payments(user_id,amount_paise,currency,provider,provider_order_id,provider_payment_id,status,purpose) values ('11111111-1111-1111-1111-111111111111',9900,'INR','razorpay','order_OLD1','pay_OLD1','paid','premium');
  insert into notifications(user_id,type,data) values ('11111111-1111-1111-1111-111111111111','system','{}');" >/dev/null
}
dev022() { q "$1" "insert into push_subscriptions(user_id,endpoint,p256dh,auth) values ('11111111-1111-1111-1111-111111111111','https://fcm.googleapis.com/fcm/send/dev-$2','BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAA')" >/dev/null; }
inject_failure() { sed 's/^commit;$/select 1\/0;   -- injected failure\ncommit;/' "$1" > "$TMPD/broken.sql"; }

for mode in plain supabase; do
  say "[$mode]"
  # M1 / M10-1 / M11-1 / M12-1 / M13-1 fresh 001-013
  K="m_fresh_$mode"; fresh "$K" "$mode"; upto "$K" 15
  expect "M1 / M10-1 / M11-1 / M12-1 / M13-1 / M14-1 / M15-1 fresh 001-015 health" "$(hc "$K")" "26 of 41 checks passed"
  run "$K" "$M016" || { say "  FAIL 016 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M16-1 fresh 001-016 health" "$(hc "$K")" "27 of 41 checks passed"
  expect "M16-1 fresh: 8 groups, 85 subcategories (80 + the 5 other existing ones), none without a group" \
    "$(q "$K" "select count(*) filter (where is_group)||'|'||count(*) filter (where parent_id is not null)||'|'||count(*) filter (where parent_id is null and not is_group) from categories")" "8|85|0"
  run "$K" "$M017" || { say "  FAIL 017 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M17-1 fresh 001-017 health" "$(hc "$K")" "28 of 41 checks passed"
  expect "M17-1 fresh: no articles added (no made-up content)" "$(q "$K" "select count(*) from articles")" "0"
  run "$K" "$M018" || { say "  FAIL 018 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M18-1 fresh 001-018 health" "$(hc "$K")" "29 of 41 checks passed"
  run "$K" "$M019" || { say "  FAIL 019 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M19-1 fresh 001-019 health" "$(hc "$K")" "30 of 41 checks passed"
  expect "M19-1 fresh: no requests added" "$(q "$K" "select count(*) from call_requests")" "0"
  run "$K" "$M020" || { say "  FAIL 020 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M20-1 fresh 001-020 health" "$(hc "$K")" "31 of 41 checks passed"
  run "$K" "$M021" || { say "  FAIL 021 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M21-1 fresh 001-021 health" "$(hc "$K")" "32 of 41 checks passed"
  run "$K" "$M022" || { say "  FAIL 022 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M22-1 fresh 001-022 health" "$(hc "$K")" "33 of 41 checks passed"
  expect "M22-1 fresh: no devices, empty queue" "$(q "$K" "select count(*) from push_subscriptions")|$(q "$K" "select count(*) from push_outbox")" "0|0"
  run "$K" "$M023" || { say "  FAIL 023 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M23-1 fresh 001-023 health" "$(hc "$K")" "34 of 41 checks passed"
  run "$K" "$M024" || { say "  FAIL 024 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M24-1 fresh 001-024 health" "$(hc "$K")" "35 of 41 checks passed"
  run "$K" "$M025" || { say "  FAIL 025 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M25-1 fresh 001-025 health" "$(hc "$K")" "36 of 41 checks passed"
  run "$K" "$M026" || { say "  FAIL 026 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M26-1 fresh 001-026 health" "$(hc "$K")" "37 of 41 checks passed"
  expect "M26-1 fresh: no bookmarks added" "$(q "$K" "select count(*) from bookmarks")" "0"
  run "$K" "$M027" || { say "  FAIL 027 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M27-1 fresh 001-027 health" "$(hc "$K")" "38 of 41 checks passed"
  expect "M27-1 fresh: no progress added" "$(q "$K" "select count(*) from quran_progress")" "0"
  run "$K" "$M028" || { say "  FAIL 028 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M28-1 fresh 001-028 health" "$(hc "$K")" "39 of 41 checks passed"
  expect "M28-1 fresh: no made-up numbers" "$(q "$K" "select count(*) from library_reads")" "0"
  run "$K" "$M029" || { say "  FAIL 029 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M29-1 fresh 001-029 health" "$(hc "$K")" "40 of 41 checks passed"
  run "$K" "$M030" || { say "  FAIL 030 fresh"; cat "$TMPD/err"; exit 1; }
  expect "M30-1 fresh 001-030 health" "$(hc "$K")" "41 of 41 checks passed"
  # M2 upgrade with data 001-008 -> 009
  K="m_up_$mode"; fresh "$K" "$mode"; upto "$K" 8; seed "$K"; d1="$(data "$K")"
  run "$K" $M/009_calls.sql || { say "  FAIL 009 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M2 upgrade: existing data unchanged" "$(data "$K")" "$d1"
  expect "M2 upgrade: unusual existing name kept" "$(q "$K" "select display_name from profiles where id='11111111-1111-1111-1111-111111111111'")" "π ʒ^07 !"
  expect "M2 upgrade: health (010 - 013 not yet applied: rows 3, 16, 22, 23, 24)" "$(hc "$K") [$(hcf "$K")]" "19 of 41 checks passed [3 16 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41]"
  # M3 second run
  f1="$(fp "$K")"; msg="$(runmsg "$K" $M/009_calls.sql)"; f2="$(fp "$K")"
  expect "M3 second run refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M3 database unchanged" "$f2" "$f1"
  # M10-2 upgrade with data 001-009 -> 010
  d1="$(data "$K")"
  run "$K" "$M010" || { say "  FAIL 010 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M10-2 upgrade 009 -> 010: existing data unchanged" "$(data "$K")" "$d1"
  expect "M10-2 upgrade 009 -> 010: health (011 - 013 not yet applied: rows 22, 23, 24)" "$(hc "$K") [$(hcf "$K")]" "21 of 41 checks passed [22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41]"
  # M10-3 second run of 010
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M010")"; f2="$(fp "$K")"
  expect "M10-3 second run of 010 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M10-3 database unchanged" "$f2" "$f1"
  # M11-2 upgrade with data 001-010 -> 011
  d1="$(data "$K")"
  run "$K" "$M011" || { say "  FAIL 011 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M11-2 upgrade 010 -> 011: existing data unchanged" "$(data "$K")" "$d1"
  expect "M11-2 upgrade 010 -> 011: health (012 / 013 not yet applied: rows 23, 24)" "$(hc "$K") [$(hcf "$K")]" "22 of 41 checks passed [23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41]"
  # M11-3 second run of 011
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M011")"; f2="$(fp "$K")"
  expect "M11-3 second run of 011 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M11-3 database unchanged" "$f2" "$f1"
  # M12-2 upgrade with data 001-011 -> 012; M12-3 second run
  d1="$(data "$K")"
  run "$K" "$M012" || { say "  FAIL 012 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M12-2 upgrade 011 -> 012: existing data unchanged" "$(data "$K")" "$d1"
  expect "M12-2 upgrade 011 -> 012: health (013 not yet applied: row 24)" "$(hc "$K") [$(hcf "$K")]" "23 of 41 checks passed [24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41]"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M012")"; f2="$(fp "$K")"
  expect "M12-3 second run of 012 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M12-3 database unchanged" "$f2" "$f1"
  # M13-2 upgrade with data 001-012 -> 013; M13-3 second run
  d1="$(data "$K")"
  run "$K" "$M013" || { say "  FAIL 013 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M13-2 upgrade 012 -> 013: existing data unchanged" "$(data "$K")" "$d1"
  expect "M13-2 upgrade 012 -> 013: health" "$(hc "$K")" "24 of 41 checks passed"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M013")"; f2="$(fp "$K")"
  expect "M13-3 second run of 013 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M13-3 database unchanged" "$f2" "$f1"
  # M14-2 upgrade with data 001-013 -> 014; M14-3 second run
  d1="$(data "$K")"
  run "$K" "$M014" || { say "  FAIL 014 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M14-2 upgrade 013 -> 014: existing data unchanged" "$(data "$K")" "$d1"
  expect "M14-2 upgrade 013 -> 014: health" "$(hc "$K")" "25 of 41 checks passed"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M014")"; f2="$(fp "$K")"
  expect "M14-3 second run of 014 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M14-3 database unchanged" "$f2" "$f1"
  # M15-2 upgrade with data 001-014 -> 015 (an existing published reel stays published); M15-3 second run
  q "$K" "insert into reels(scholar_id,video_path,caption) values ('22222222-2222-2222-2222-222222222222','22222222-2222-2222-2222-222222222222/dddddddd-0000-4000-8000-000000000001.mp4','An existing reel')" >/dev/null
  d1="$(data "$K")"; r1="$(q "$K" "select md5(string_agg(r::text, '|' order by r.id)) from reels r")"
  run "$K" "$M015" || { say "  FAIL 015 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M15-2 upgrade 014 -> 015: existing data unchanged" "$(data "$K")" "$d1"
  expect "M15-2 upgrade 014 -> 015: existing reels unchanged (still published)" "$(q "$K" "select md5(string_agg(r.id||'|'||r.scholar_id||'|'||r.video_path||'|'||r.caption||'|'||r.status||'|'||r.likes_count||'|'||r.views_count||'|'||r.created_at, '|' order by r.id)) from reels r")|$(q "$K" "select status from reels")" \
    "$(q "$K" "select md5(string_agg(r.id||'|'||r.scholar_id||'|'||r.video_path||'|'||r.caption||'|'||'published'||'|'||r.likes_count||'|'||r.views_count||'|'||r.created_at, '|' order by r.id)) from reels r")|published"
  expect "M15-2 upgrade 014 -> 015: health" "$(hc "$K")" "26 of 41 checks passed"
  expect "M15-2 two-step verification starts switched off; admins keep working" "$(q "$K" "select setting_bool('admin.mfa_required')::text")" "false"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M015")"; f2="$(fp "$K")"
  expect "M15-3 second run of 015 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M15-3 database unchanged" "$f2" "$f1"
  # M16-2 upgrade with data 001-015 -> 016 (an admin-added category stays as it is); M16-3 second run
  q "$K" "insert into categories(slug,name_hi,name_en,icon,sort_order) values ('admin-extra','अतिरिक्त','Extra','📌',50)" >/dev/null
  d1="$(data "$K")"; z1="$(q "$K" "select id||'|'||name_hi||'|'||name_en||'|'||icon from categories where slug='zakat'")"
  run "$K" "$M016" || { say "  FAIL 016 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M16-2 upgrade 015 -> 016: existing data unchanged (the question keeps its category)" "$(data "$K")" "$d1"
  expect "M16-2 existing category reused: same id and names, now in Islamic & Spirituality" \
    "$(q "$K" "select c.id||'|'||c.name_hi||'|'||c.name_en||'|'||c.icon||'|'||g.slug from categories c join categories g on g.id=c.parent_id where c.slug='zakat'")" "$z1|islamic-spirituality"
  expect "M16-2 admin-added category kept without a group" "$(q "$K" "select (parent_id is null and not is_group)::text from categories where slug='admin-extra'")" "true"
  expect "M16-2 upgrade 015 -> 016: health" "$(hc "$K")" "27 of 41 checks passed"
  expect "M16-2 a question under a group is refused" "$(q "$K" "insert into questions(user_id,category_id,title,body) values ('11111111-1111-1111-1111-111111111111',(select id from categories where slug='health-wellness'),'A question under a group','x')" 2>&1 | grep -o CATEGORY_IS_GROUP | head -1)" "CATEGORY_IS_GROUP"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M016")"; f2="$(fp "$K")"
  expect "M16-3 second run of 016 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M16-3 database unchanged" "$f2" "$f1"
  # M17-2 upgrade with data 016 -> 017; M17-3 second run
  d1="$(data "$K")"; c1="$(q "$K" "select md5(string_agg(c::text, '|' order by id)) from categories c")"
  run "$K" "$M017" || { say "  FAIL 017 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M17-2 upgrade 016 -> 017: existing data and categories unchanged" "$(data "$K")|$(q "$K" "select md5(string_agg(c::text, '|' order by id)) from categories c")" "$d1|$c1"
  expect "M17-2 upgrade 016 -> 017: health" "$(hc "$K")" "28 of 41 checks passed"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M017")"; f2="$(fp "$K")"
  expect "M17-3 second run of 017 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M17-3 database unchanged" "$f2" "$f1"
  # M18-2 upgrade with data 017 -> 018 (the seeded scholar keeps everything; directory rows unchanged in the old columns)
  d1="$(data "$K")"; dir1="$(q "$K" "select md5(string_agg(concat_ws('|',id,display_name,qualifications,specialties,bio,verified,answers_count,followers_count,avatar_path), ';' order by id)) from scholar_directory")"
  run "$K" "$M018" || { say "  FAIL 018 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M18-2 upgrade 017 -> 018: existing data unchanged" "$(data "$K")" "$d1"
  expect "M18-2 scholar_directory: old columns give the same rows; new ones empty" \
    "$(q "$K" "select md5(string_agg(concat_ws('|',id,display_name,qualifications,specialties,bio,verified,answers_count,followers_count,avatar_path), ';' order by id)) from scholar_directory")|$(q "$K" "select string_agg(concat_ws('/',cardinality(languages),coalesce(experience_years,-1),available_now,coalesce(rating_avg,-1),reviews_count), ',') from scholar_directory")" "$dir1|0/-1/f/-1/0"
  expect "M18-2 upgrade 017 -> 018: health" "$(hc "$K")" "29 of 41 checks passed"
  expect "M18-2 a review of a confirmed (not finished) consultation is refused" "$(q "$K" "insert into scholar_reviews(consultation_id,rating) select id,5 from consultations limit 1" 2>&1 | grep -o NOT_COMPLETED | head -1)" "NOT_COMPLETED"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M018")"; f2="$(fp "$K")"
  expect "M18-3 second run of 018 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M18-3 database unchanged" "$f2" "$f1"
  # M19-2 upgrade with data 018 -> 019 (bookings, calls and payments untouched)
  d1="$(data "$K")"
  run "$K" "$M019" || { say "  FAIL 019 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M19-2 upgrade 018 -> 019: existing data unchanged" "$(data "$K")" "$d1"
  expect "M19-2 upgrade 018 -> 019: health" "$(hc "$K")" "30 of 41 checks passed"
  expect "M19-2 a request to a scholar who is not available now is refused" \
    "$(q "$K" "set role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"11111111-1111-1111-1111-111111111111\",\"role\":\"authenticated\"}', false); select call_request_create('22222222-2222-2222-2222-222222222222', 'video', '')" 2>&1 | grep -o 'SCHOLAR_UNAVAILABLE\|SERVICE_UNAVAILABLE' | head -1)" "SCHOLAR_UNAVAILABLE"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M019")"; f2="$(fp "$K")"
  expect "M19-3 second run of 019 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M19-3 database unchanged" "$f2" "$f1"
  # M20-2 upgrade with data 019 -> 020 (only functions are added: every row stays as it was)
  d1="$(data "$K")"
  run "$K" "$M020" || { say "  FAIL 020 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M20-2 upgrade 019 -> 020: existing data unchanged" "$(data "$K")" "$d1"
  expect "M20-2 upgrade 019 -> 020: health" "$(hc "$K")" "31 of 41 checks passed"
  expect "M20-2 a member gets no admin figures" \
    "$(q "$K" "set role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"11111111-1111-1111-1111-111111111111\",\"role\":\"authenticated\"}', false); select admin_analytics(30)" 2>&1 | grep -o FORBIDDEN | head -1)" "FORBIDDEN"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M020")"; f2="$(fp "$K")"
  expect "M20-3 second run of 020 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M20-3 database unchanged" "$f2" "$f1"
  # M21-2 upgrade with data 020 -> 021 (indexes, functions and two empty columns: every row stays as it was)
  d1="$(data "$K")"
  run "$K" "$M021" || { say "  FAIL 021 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M21-2 upgrade 020 -> 021: existing data unchanged" "$(data "$K")" "$d1"
  expect "M21-2 upgrade 020 -> 021: health" "$(hc "$K")" "32 of 41 checks passed"
  expect "M21-2 a visitor searches public questions only" \
    "$(q "$K" "set role anon; select count(*) = (select count(*) from question_feed where search_norm(title || ' ' || coalesce(body, '')) like '%a%') from search_questions('a a', p_limit => 50)" 2>&1 | tail -1)" "t"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M021")"; f2="$(fp "$K")"
  expect "M21-3 second run of 021 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M21-3 database unchanged" "$f2" "$f1"
  # M22-2 upgrade with data 021 -> 022 (two new tables, a trigger and functions: every existing row and grant stays)
  d1="$(data "$K")"; n1="$(q "$K" "select md5(string_agg(n::text, '|' order by id)) from notifications n")"
  run "$K" "$M022" || { say "  FAIL 022 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M22-2 upgrade 021 -> 022: existing data unchanged" "$(data "$K")|$(q "$K" "select md5(string_agg(n::text, '|' order by id)) from notifications n")" "$d1|$n1"
  expect "M22-2 upgrade 021 -> 022: health" "$(hc "$K")" "33 of 41 checks passed"
  expect "M22-2 old notifications are not queued" "$(q "$K" "select count(*) from push_outbox")" "0"
  q "$K" "insert into notifications(user_id,type,data) values ('11111111-1111-1111-1111-111111111111','system','{}')" >/dev/null
  expect "M22-2 no device: a new notification is not queued" "$(q "$K" "select count(*) from push_outbox")" "0"
  dev022 "$K" up
  q "$K" "insert into notifications(user_id,type,data) values ('11111111-1111-1111-1111-111111111111','system','{}')" >/dev/null
  expect "M22-2 with a device: queued, and the server takes it with the device" "$(q "$K" "select count(*) from push_outbox")|$(q "$K" "select jsonb_array_length(devices) from push_claim(10)")|$(q "$K" "select count(*) from push_outbox")" "1|1|0"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M022")"; f2="$(fp "$K")"
  expect "M22-3 second run of 022 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M22-3 database unchanged" "$f2" "$f1"
  # M23-2 upgrade with data 022 -> 023 (five empty application fields, two triggers, one function body: rows stay)
  d1="$(data "$K")"; a1="$(q "$K" "select md5(coalesce(string_agg(a::text, '|' order by id), '')) from scholar_applications a")"
  run "$K" "$M023" || { say "  FAIL 023 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M23-2 upgrade 022 -> 023: existing data unchanged" "$(data "$K")" "$d1"
  expect "M23-2 upgrade 022 -> 023: health" "$(hc "$K")" "34 of 41 checks passed"
  q "$K" "update profiles set role='admin' where id='22222222-2222-2222-2222-222222222222'" >/dev/null
  q "$K" "insert into scholar_applications(user_id,qualifications,specialties,bio,credentials_note,languages,experience_years,education,city,state) values ('11111111-1111-1111-1111-111111111111','Alim course','{Fiqh}','','Certificate from Darul Uloom','{ Urdu ,urdu,Hindi}',5,'Darul Uloom','Lucknow','Uttar Pradesh')" >/dev/null
  expect "M23-2 new application: fields cleaned, the admin is notified" "$(q "$K" "select array_to_string(languages, ',') from scholar_applications where user_id='11111111-1111-1111-1111-111111111111'")|$(q "$K" "select count(*) from notifications where user_id='22222222-2222-2222-2222-222222222222' and data->>'msg'='scholar_application'")" "Urdu,Hindi|1"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M023")"; f2="$(fp "$K")"
  expect "M23-3 second run of 023 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M23-3 database unchanged" "$f2" "$f1"
  # M24-2 upgrade with data 023 -> 024 (one new table, two functions: rows stay)
  d1="$(data "$K")"
  run "$K" "$M024" || { say "  FAIL 024 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M24-2 upgrade 023 -> 024: existing data unchanged" "$(data "$K")" "$d1"
  expect "M24-2 upgrade 023 -> 024: health" "$(hc "$K")" "35 of 41 checks passed"
  q "$K" "insert into prayer_reminders(user_id,lat,lng,tz,method,asr,prayers) values ('11111111-1111-1111-1111-111111111111',23.8,86.43,'Asia/Kolkata','karachi','hanafi','{fajr,isha}')" >/dev/null
  expect "M24-2 the server sees the member with reminders and their alert device" "$(q "$K" "select user_id||'|'||jsonb_array_length(devices) from prayer_reminder_targets()")" "11111111-1111-1111-1111-111111111111|1"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M024")"; f2="$(fp "$K")"
  expect "M24-3 second run of 024 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M24-3 database unchanged" "$f2" "$f1"
  # M25-2 upgrade with data 024 -> 025 (one new table, one function: rows stay)
  d1="$(data "$K")"
  run "$K" "$M025" || { say "  FAIL 025 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M25-2 upgrade 024 -> 025: existing data unchanged" "$(data "$K")" "$d1"
  expect "M25-2 upgrade 024 -> 025: health" "$(hc "$K")" "36 of 41 checks passed"
  q "$K" "insert into tasbeeh_counts(user_id,day,phrase,count) values ('11111111-1111-1111-1111-111111111111',current_date,'subhan',33)" >/dev/null
  expect "M25-2 a member's counts are stored" "$(q "$K" "select count from tasbeeh_counts")" "33"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M025")"; f2="$(fp "$K")"
  expect "M25-3 second run of 025 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M25-3 database unchanged" "$f2" "$f1"
  # M26-2 upgrade with data 025 -> 026 (one new table, two functions: rows stay)
  d1="$(data "$K")"
  run "$K" "$M026" || { say "  FAIL 026 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M26-2 upgrade 025 -> 026: existing data unchanged" "$(data "$K")" "$d1"
  expect "M26-2 upgrade 025 -> 026: health" "$(hc "$K")" "37 of 41 checks passed"
  q "$K" "insert into bookmarks(user_id,kind,ref,saved) values ('11111111-1111-1111-1111-111111111111','quran','2:255',true)" >/dev/null
  expect "M26-2 a member's bookmark is stored" "$(q "$K" "select kind||'|'||ref||'|'||saved from bookmarks")" "quran|2:255|true"
  expect "M26-2 a bad reference is refused" "$(q "$K" "select bookmark_ref_ok('quran','2:255x')||'|'||bookmark_ref_ok('hadith','bukhari:1:1')||'|'||bookmark_ref_ok('dua','x:1')")" "false|true|false"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M026")"; f2="$(fp "$K")"
  expect "M26-3 second run of 026 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M26-3 database unchanged" "$f2" "$f1"
  # M27-2 upgrade with data 026 -> 027 (one new table, one function: rows stay)
  d1="$(data "$K")"
  run "$K" "$M027" || { say "  FAIL 027 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M27-2 upgrade 026 -> 027: existing data unchanged" "$(data "$K")" "$d1"
  expect "M27-2 upgrade 026 -> 027: health" "$(hc "$K")" "38 of 41 checks passed"
  q "$K" "insert into quran_progress(user_id,last_s,last_v,last_at,juz_read,khatam_done,khatam_at) values ('11111111-1111-1111-1111-111111111111',2,255,now(),'{1,2}',1,now())" >/dev/null
  expect "M27-2 a member's progress is stored" "$(q "$K" "select last_s||':'||last_v||'|'||juz_read::text||'|'||khatam_done from quran_progress")" "2:255|{1,2}|1"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M027")"; f2="$(fp "$K")"
  expect "M27-3 second run of 027 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M27-3 database unchanged" "$f2" "$f1"
  # M28-2 upgrade with data 027 -> 028 (one new table, two functions: rows stay)
  d1="$(data "$K")"
  run "$K" "$M028" || { say "  FAIL 028 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M28-2 upgrade 027 -> 028: existing data unchanged" "$(data "$K")" "$d1"
  expect "M28-2 upgrade 027 -> 028: health" "$(hc "$K")" "39 of 41 checks passed"
  q "$K" "select library_read('namaz'); select library_read('no-such-article')" >/dev/null
  expect "M28-2 a read article is counted" "$(q "$K" "select slug||'|'||reads||'|'||recent from library_stats()")" "namaz|1|1"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M028")"; f2="$(fp "$K")"
  expect "M28-3 second run of 028 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M28-3 database unchanged" "$f2" "$f1"
  # M29-2 upgrade with data 028 -> 029 (three functions, one empty column: rows stay)
  d1="$(data "$K")"
  run "$K" "$M029" || { say "  FAIL 029 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M29-2 upgrade 028 -> 029: existing data unchanged" "$(data "$K")" "$d1"
  expect "M29-2 upgrade 028 -> 029: health" "$(hc "$K")" "40 of 41 checks passed"
  expect "M29-2 nobody was seen yet" "$(q "$K" "select count(*) from call_participants where seen_at is not null")" "0"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M029")"; f2="$(fp "$K")"
  expect "M29-3 second run of 029 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M29-3 database unchanged" "$f2" "$f1"
  # M30-2 upgrade with data 029 -> 030 (new empty tables, two functions: rows stay)
  d1="$(data "$K")"
  run "$K" "$M030" || { say "  FAIL 030 upgrade"; cat "$TMPD/err"; exit 1; }
  expect "M30-2 upgrade 029 -> 030: existing data unchanged" "$(data "$K")" "$d1"
  expect "M30-2 upgrade 029 -> 030: health" "$(hc "$K")" "41 of 41 checks passed"
  expect "M30-2 nothing made up" "$(q "$K" "select (select count(*) from consultation_notes)+(select count(*) from scholar_free_alerts)+(select count(*) from worship_days)+(select count(*) from worship_owed)")" "0"
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M030")"; f2="$(fp "$K")"
  expect "M30-3 second run of 030 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
  expect "M30-3 database unchanged" "$f2" "$f1"
  # M4 wrong order
  K="m_order_$mode"; fresh "$K" "$mode"; upto "$K" 7
  f1="$(fp "$K")"; msg="$(runmsg "$K" $M/009_calls.sql)"; f2="$(fp "$K")"
  expect "M4 009 before 008 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M4 database unchanged" "$f2" "$f1"
  # M14-4 014 before 008 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M014")"; f2="$(fp "$K")"
  expect "M14-4 014 before 008 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M14-4 database unchanged" "$f2" "$f1"
  # M15-4 015 before 014 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M015")"; f2="$(fp "$K")"
  expect "M15-4 015 before 014 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M15-4 database unchanged" "$f2" "$f1"
  # M16-4 016 before 015 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M016")"; f2="$(fp "$K")"
  expect "M16-4 016 before 015 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M16-4 database unchanged" "$f2" "$f1"
  # M17-4 017 before 016 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M017")"; f2="$(fp "$K")"
  expect "M17-4 017 before 016 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M17-4 database unchanged" "$f2" "$f1"
  # M18-4 018 before 017 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M018")"; f2="$(fp "$K")"
  expect "M18-4 018 before 017 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M18-4 database unchanged" "$f2" "$f1"
  # M19-4 019 before 018 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M019")"; f2="$(fp "$K")"
  expect "M19-4 019 before 018 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M19-4 database unchanged" "$f2" "$f1"
  # M20-4 020 before 019 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M020")"; f2="$(fp "$K")"
  expect "M20-4 020 before 019 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M20-4 database unchanged" "$f2" "$f1"
  # M21-4 021 before 020 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M021")"; f2="$(fp "$K")"
  expect "M21-4 021 before 020 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M21-4 database unchanged" "$f2" "$f1"
  # M22-4 022 before 021 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M022")"; f2="$(fp "$K")"
  expect "M22-4 022 before 021 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M22-4 database unchanged" "$f2" "$f1"
  # M23-4 023 before 022 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M023")"; f2="$(fp "$K")"
  expect "M23-4 023 before 022 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M23-4 database unchanged" "$f2" "$f1"
  # M24-4 024 before 023 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M024")"; f2="$(fp "$K")"
  expect "M24-4 024 before 023 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M24-4 database unchanged" "$f2" "$f1"
  # M25-4 025 before 024 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M025")"; f2="$(fp "$K")"
  expect "M25-4 025 before 024 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M25-4 database unchanged" "$f2" "$f1"
  # M26-4 026 before 025 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M026")"; f2="$(fp "$K")"
  expect "M26-4 026 before 025 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M26-4 database unchanged" "$f2" "$f1"
  # M27-4 027 before 026 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M027")"; f2="$(fp "$K")"
  expect "M27-4 027 before 026 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M27-4 database unchanged" "$f2" "$f1"
  # M28-4 028 before 027 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M028")"; f2="$(fp "$K")"
  expect "M28-4 028 before 027 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M28-4 database unchanged" "$f2" "$f1"
  # M29-4 029 before 028 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M029")"; f2="$(fp "$K")"
  expect "M29-4 029 before 028 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M29-4 database unchanged" "$f2" "$f1"
  # M30-4 030 before 029 (this database has 001-007)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M030")"; f2="$(fp "$K")"
  expect "M30-4 030 before 029 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M30-4 database unchanged" "$f2" "$f1"
  # M10-4 010 before 009 (this database has 001-007; add 008 only)
  run "$K" $M/008_profile_settings.sql || { say "  FAIL applying 008"; cat "$TMPD/err"; exit 1; }
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M010")"; f2="$(fp "$K")"
  expect "M10-4 010 before 009 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M10-4 database unchanged" "$f2" "$f1"
  # M11-4 011 before 009 (same database: 001-008)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M011")"; f2="$(fp "$K")"
  expect "M11-4 011 before 009 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M11-4 database unchanged" "$f2" "$f1"
  # M12-4 012 before 011 (same database: 001-008)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M012")"; f2="$(fp "$K")"
  expect "M12-4 012 before 011 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M12-4 database unchanged" "$f2" "$f1"
  # M13-4 013 before 011 (same database: 001-008)
  f1="$(fp "$K")"; msg="$(runmsg "$K" "$M013")"; f2="$(fp "$K")"
  expect "M13-4 013 before 011 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
  expect "M13-4 database unchanged" "$f2" "$f1"
  # M5 failure in the middle -> everything rolled back; the real file afterwards works
  K="m_fail_$mode"; fresh "$K" "$mode"; upto "$K" 8; seed "$K"
  inject_failure $M/009_calls.sql
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M5 broken file must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M5 rolled back completely" "$f2" "$f1"
  run "$K" $M/009_calls.sql || { say "  FAIL real 009 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M5 real 009 afterwards (010 - 013 not yet applied)" "$(hc "$K")" "19 of 41 checks passed"
  # M10-5 failure inside 010 -> everything rolled back; the real 010 afterwards works
  inject_failure "$M010"
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M10-5 broken 010 must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M10-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M010" || { say "  FAIL real 010 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M10-5 real 010 afterwards" "$(hc "$K")" "21 of 41 checks passed"
  # M11-5 failure inside 011 -> everything rolled back; the real 011 afterwards works
  inject_failure "$M011"
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M11-5 broken 011 must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M11-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M011" || { say "  FAIL real 011 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M11-5 real 011 afterwards" "$(hc "$K")" "22 of 41 checks passed"
  # M12-5 failure inside 012 -> everything rolled back; the real 012 afterwards works
  inject_failure "$M012"
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M12-5 broken 012 must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M12-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M012" || { say "  FAIL real 012 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M12-5 real 012 afterwards" "$(hc "$K")" "23 of 41 checks passed"
  # M13-5 failure inside 013 -> everything rolled back; the real 013 afterwards works
  inject_failure "$M013"
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M13-5 broken 013 must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M13-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M013" || { say "  FAIL real 013 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M13-5 real 013 afterwards" "$(hc "$K")" "24 of 41 checks passed"
  # M14-5 failure inside 014 -> everything rolled back; the real 014 afterwards works
  inject_failure "$M014"
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M14-5 broken 014 must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M14-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M014" || { say "  FAIL real 014 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M14-5 real 014 afterwards" "$(hc "$K")" "25 of 41 checks passed"
  # M15-5 failure inside 015 -> everything rolled back; the real 015 afterwards works
  inject_failure "$M015"
  f1="$(fp "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M15-5 broken 015 must fail" "applied" "refused"; fi; f2="$(fp "$K")"
  expect "M15-5 rolled back completely (reels bucket still public)" "$f2|$(q "$K" "select public from storage.buckets where id='reels'")" "$f1|t"
  run "$K" "$M015" || { say "  FAIL real 015 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M15-5 real 015 afterwards" "$(hc "$K")" "26 of 41 checks passed"
  # M16-5 failure inside 016 -> everything rolled back; the real 016 afterwards works
  inject_failure "$M016"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M16-5 broken 016 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M16-5 rolled back completely (sequence counters aside: never transactional)" "$f2" "$f1"
  run "$K" "$M016" || { say "  FAIL real 016 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M16-5 real 016 afterwards" "$(hc "$K")" "27 of 41 checks passed"
  inject_failure "$M017"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M17-5 broken 017 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M17-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M017" || { say "  FAIL real 017 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M17-5 real 017 afterwards" "$(hc "$K")" "28 of 41 checks passed"
  inject_failure "$M018"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M18-5 broken 018 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M18-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M018" || { say "  FAIL real 018 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M18-5 real 018 afterwards" "$(hc "$K")" "29 of 41 checks passed"
  inject_failure "$M019"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M19-5 broken 019 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M19-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M019" || { say "  FAIL real 019 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M19-5 real 019 afterwards" "$(hc "$K")" "30 of 41 checks passed"
  inject_failure "$M020"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M20-5 broken 020 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M20-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M020" || { say "  FAIL real 020 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M20-5 real 020 afterwards" "$(hc "$K")" "31 of 41 checks passed"
  inject_failure "$M021"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M21-5 broken 021 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M21-5 rolled back completely (no extension, schema or index left)" "$f2|$(q "$K" "select count(*) from pg_extension where extname='pg_trgm'")" "$f1|0"
  run "$K" "$M021" || { say "  FAIL real 021 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M21-5 real 021 afterwards" "$(hc "$K")" "32 of 41 checks passed"
  inject_failure "$M022"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M22-5 broken 022 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M22-5 rolled back completely (no table, trigger or function left)" "$f2|$(q "$K" "select count(*) from pg_trigger where tgname='push_enqueue'")" "$f1|0"
  run "$K" "$M022" || { say "  FAIL real 022 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M22-5 real 022 afterwards" "$(hc "$K")" "33 of 41 checks passed"
  inject_failure "$M023"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M23-5 broken 023 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M23-5 rolled back completely" "$f2" "$f1"
  run "$K" "$M023" || { say "  FAIL real 023 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M23-5 real 023 afterwards" "$(hc "$K")" "34 of 41 checks passed"
  inject_failure "$M024"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M24-5 broken 024 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M24-5 rolled back completely (no table left)" "$f2|$(q "$K" "select to_regclass('public.prayer_reminders') is null")" "$f1|t"
  run "$K" "$M024" || { say "  FAIL real 024 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M24-5 real 024 afterwards" "$(hc "$K")" "35 of 41 checks passed"
  inject_failure "$M025"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M25-5 broken 025 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M25-5 rolled back completely (no table left)" "$f2|$(q "$K" "select to_regclass('public.tasbeeh_counts') is null")" "$f1|t"
  run "$K" "$M025" || { say "  FAIL real 025 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M25-5 real 025 afterwards" "$(hc "$K")" "36 of 41 checks passed"
  inject_failure "$M026"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M26-5 broken 026 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M26-5 rolled back completely (no table left)" "$f2|$(q "$K" "select to_regclass('public.bookmarks') is null")" "$f1|t"
  run "$K" "$M026" || { say "  FAIL real 026 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M26-5 real 026 afterwards" "$(hc "$K")" "37 of 41 checks passed"
  inject_failure "$M027"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M27-5 broken 027 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M27-5 rolled back completely (no table left)" "$f2|$(q "$K" "select to_regclass('public.quran_progress') is null")" "$f1|t"
  run "$K" "$M027" || { say "  FAIL real 027 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M27-5 real 027 afterwards" "$(hc "$K")" "38 of 41 checks passed"
  inject_failure "$M028"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M28-5 broken 028 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M28-5 rolled back completely (no table left)" "$f2|$(q "$K" "select to_regclass('public.library_reads') is null")" "$f1|t"
  run "$K" "$M028" || { say "  FAIL real 028 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M28-5 real 028 afterwards" "$(hc "$K")" "39 of 41 checks passed"
  inject_failure "$M029"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M29-5 broken 029 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M29-5 rolled back completely (no column left)" "$f2|$(q "$K" "select count(*) from pg_attribute where attrelid='public.call_participants'::regclass and attname='seen_at'")" "$f1|0"
  run "$K" "$M029" || { say "  FAIL real 029 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M29-5 real 029 afterwards" "$(hc "$K")" "40 of 41 checks passed"
  inject_failure "$M030"
  f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M30-5 broken 030 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
  expect "M30-5 rolled back completely (no table left)" "$f2|$(q "$K" "select to_regclass('public.consultation_notes') is null and to_regclass('public.worship_days') is null")" "$f1|t"
  run "$K" "$M030" || { say "  FAIL real 030 after rollback"; cat "$TMPD/err"; exit 1; }
  expect "M30-5 real 030 afterwards" "$(hc "$K")" "41 of 41 checks passed"
done

# H10: 001-009 (before 010) - only the 010 items fail
say "[health check before 010]"
K=m_b009; fresh "$K" supabase; upto "$K" 9
expect "H10 001-009 result" "$(hc "$K")" "19 of 41 checks passed"
expect "H10 001-009 failing rows (normalize_digits in 3, 010 checks in 16, 011 in 22, 012 in 23, 013 in 24)" "$(hcf "$K")" "3 16 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"

# R1-R7: the rollback file, ONLY on the isolated disposable database m_rb010 (never production)
say "[rollback 010 on m_rb010]"
K=m_rb010; fresh "$K" supabase; upto "$K" 9; seed "$K"
F0="$(sfp "$K")"; P0="$(props "$K")"
expect "R1 baseline function is the 001 body" "$(echo "$P0" | cut -d'|' -f8)" "2a14311f7a4aaf2acd4bbe73af2cd404"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB010")"; f2="$(fp "$K")"
expect "R5 rollback without 010 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R5 database unchanged" "$f2" "$f1"
run "$K" "$M010" || { say "  FAIL applying 010"; cat "$TMPD/err"; exit 1; }
expect "R2 with 010: health (011 - 013 not applied: rows 22, 23, 24)" "$(hc "$K") [$(hcf "$K")]" "21 of 41 checks passed [22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41]"
run "$K" "$RB010" || { say "  FAIL rollback"; cat "$TMPD/err"; exit 1; }
expect "R2 after rollback: properties, ACL and source md5 equal the 001 baseline" "$(props "$K")" "$P0"
expect "R2 after rollback: normalize_digits removed" "$(q "$K" "select to_regprocedure('public.normalize_digits(text)') is null")" "t"
expect "R2 after rollback: all 112 cases give the 001 baseline answer (mismatches)" "$(baseline_ok "$K")" "0"
expect "R3 schema fingerprint equals F0 (before 010)" "$(sfp "$K")" "$F0"
expect "R3 health after rollback: only the 010 (and not-applied 011 - 013) items fail" "$(hcf "$K")" "3 16 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB010")"; f2="$(fp "$K")"
expect "R4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R4 database unchanged" "$f2" "$f1"
run "$K" "$M010" || { say "  FAIL re-applying 010"; cat "$TMPD/err"; exit 1; }
expect "R6 010 re-applied after rollback: health" "$(hc "$K")" "21 of 41 checks passed"
inject_failure "$RB010"
# a failed transaction may advance the audit_logs id sequence (PostgreSQL never rolls sequences back): compare everything
# else, and check explicitly that no audit row was added and 010 is still in place
a1="$(q "$K" "select count(*) from audit_logs")"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R7 failed rollback changed nothing (schema + data; audit rows; 010 still in place)" \
  "$f2|$(q "$K" "select count(*) from audit_logs")|$(q "$K" "select to_regprocedure('public.normalize_digits(text)') is not null")" "$f1|$a1|t"

# R11: the 011 rollback, ONLY on the isolated disposable database m_rb010 (rebuilt: 001-010 + data)
say "[rollback 011 on m_rb010]"
K=m_rb010; fresh "$K" supabase; upto "$K" 10; seed "$K"
F0="$(sfp "$K")"; A0="$(f011 "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB011")"; f2="$(fp "$K")"
expect "R11-1 rollback without 011 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R11-1 database unchanged" "$f2" "$f1"
run "$K" "$M011" || { say "  FAIL applying 011"; cat "$TMPD/err"; exit 1; }
expect "R11-2 with 011: health" "$(hc "$K")" "22 of 41 checks passed"
# the real 012 (which uses the 011 predicate) blocks the 011 rollback; reverting 012 first unblocks it
run "$K" "$M012" || { say "  FAIL applying 012"; cat "$TMPD/err"; exit 1; }
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB011")"; f2="$(fp "$K")"
expect "R11-3 rollback while 012 is present refused" "$(echo "$msg" | grep -o DEPENDENT_PRESENT | head -1)" "DEPENDENT_PRESENT"
expect "R11-3 database unchanged" "$f2" "$f1"
run "$K" "$RB012" || { say "  FAIL 012 rollback"; cat "$TMPD/err"; exit 1; }
run "$K" "$RB011" || { say "  FAIL 011 rollback"; cat "$TMPD/err"; exit 1; }
expect "R11-4 after rollback: exact 009 bodies, attributes and ACL" "$(f011 "$K")" "$A0"
expect "R11-4 after rollback: predicate removed" "$(q "$K" "select to_regprocedure('public.call_participant_allowed(uuid)') is null")" "t"
expect "R11-4 schema fingerprint equals the one before 011" "$(sfp "$K")" "$F0"
expect "R11-4 health after rollback: only the 011 - 013 items fail" "$(hcf "$K")" "22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB011")"; f2="$(fp "$K")"
expect "R11-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R11-5 database unchanged" "$f2" "$f1"
run "$K" "$M011" || { say "  FAIL re-applying 011"; cat "$TMPD/err"; exit 1; }
expect "R11-6 011 re-applied after rollback: health" "$(hc "$K")" "22 of 41 checks passed"
inject_failure "$RB011"
a1="$(q "$K" "select count(*) from audit_logs")"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R11-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R11-7 failed rollback changed nothing (schema + data; audit rows; 011 still in place)" \
  "$f2|$(q "$K" "select count(*) from audit_logs")|$(q "$K" "select to_regprocedure('public.call_participant_allowed(uuid)') is not null")" "$f1|$a1|t"

# R12: the 012 rollback, ONLY on the isolated disposable database m_rb010 (rebuilt: 001-011 + data)
say "[rollback 012 on m_rb010]"
K=m_rb010; fresh "$K" supabase; upto "$K" 11; seed "$K"
F0="$(sfp "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB012")"; f2="$(fp "$K")"
expect "R12-1 rollback without 012 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R12-1 database unchanged" "$f2" "$f1"
run "$K" "$M012" || { say "  FAIL applying 012"; cat "$TMPD/err"; exit 1; }
expect "R12-2 with 012: health" "$(hc "$K")" "23 of 41 checks passed"
run "$K" "$RB012" || { say "  FAIL 012 rollback"; cat "$TMPD/err"; exit 1; }
expect "R12-3 after rollback: call_room_status removed, 011 kept" "$(q "$K" "select (to_regprocedure('public.call_room_status(text[])') is null)::text || (to_regprocedure('public.call_participant_allowed(uuid)') is not null)::text")" "truetrue"
expect "R12-3 schema fingerprint equals the one before 012" "$(sfp "$K")" "$F0"
expect "R12-3 health after rollback: only the 012 (and not-applied 013) items fail" "$(hcf "$K")" "23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB012")"; f2="$(fp "$K")"
expect "R12-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R12-4 database unchanged" "$f2" "$f1"
run "$K" "$M012" || { say "  FAIL re-applying 012"; cat "$TMPD/err"; exit 1; }
expect "R12-5 012 re-applied after rollback: health" "$(hc "$K")" "23 of 41 checks passed"
inject_failure "$RB012"
a1="$(q "$K" "select count(*) from audit_logs")"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R12-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R12-6 failed rollback changed nothing (schema + data; audit rows; 012 still in place)" \
  "$f2|$(q "$K" "select count(*) from audit_logs")|$(q "$K" "select to_regprocedure('public.call_room_status(text[])') is not null")" "$f1|$a1|t"

# R13: the 013 rollback, ONLY on the isolated disposable database m_rb010 (rebuilt: 001-012 + data)
say "[rollback 013 on m_rb010]"
K=m_rb010; fresh "$K" supabase; upto "$K" 12; seed "$K"
F0="$(sfp "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB013")"; f2="$(fp "$K")"
expect "R13-1 rollback without 013 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R13-1 database unchanged" "$f2" "$f1"
run "$K" "$M013" || { say "  FAIL applying 013"; cat "$TMPD/err"; exit 1; }
expect "R13-2 with 013: health" "$(hc "$K")" "24 of 41 checks passed"
# another view built on group_session_list blocks the rollback (it would be dropped with it)
q "$K" "create view public.m_r13_dependent as select id from public.group_session_list" >/dev/null
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB013")"; f2="$(fp "$K")"
expect "R13-3 rollback while a dependent view exists refused" "$(echo "$msg" | grep -o DEPENDENT_PRESENT | head -1)" "DEPENDENT_PRESENT"
expect "R13-3 database unchanged" "$f2" "$f1"
q "$K" "drop view public.m_r13_dependent" >/dev/null
run "$K" "$RB013" || { say "  FAIL 013 rollback"; cat "$TMPD/err"; exit 1; }
expect "R13-4 after rollback: live_call_id removed, 012 and 011 kept" "$(q "$K" "select (not exists (select 1 from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id'))::text || (to_regprocedure('public.call_room_status(text[])') is not null)::text")" "truetrue"
expect "R13-4 schema fingerprint (definition, owner, permissions) equals the one before 013" "$(sfp "$K")" "$F0"
expect "R13-4 health after rollback: only the 013 items fail" "$(hcf "$K")" "24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB013")"; f2="$(fp "$K")"
expect "R13-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R13-5 database unchanged" "$f2" "$f1"
run "$K" "$M013" || { say "  FAIL re-applying 013"; cat "$TMPD/err"; exit 1; }
expect "R13-6 013 re-applied after rollback: health" "$(hc "$K")" "24 of 41 checks passed"
inject_failure "$RB013"
a1="$(q "$K" "select count(*) from audit_logs")"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R13-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R13-7 failed rollback changed nothing (schema + data; audit rows; 013 still in place)" \
  "$f2|$(q "$K" "select count(*) from audit_logs")|$(q "$K" "select count(*) from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id'")" "$f1|$a1|1"

# R14: the 014 rollback, ONLY on the isolated disposable database m_rb010 (rebuilt: 001-013 + data)
say "[rollback 014 on m_rb010]"
K=m_rb010; fresh "$K" supabase; upto "$K" 13; seed "$K"
F0="$(sfp "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB014")"; f2="$(fp "$K")"
expect "R14-1 rollback without 014 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R14-1 database unchanged" "$f2" "$f1"
run "$K" "$M014" || { say "  FAIL applying 014"; cat "$TMPD/err"; exit 1; }
expect "R14-2 with 014: health" "$(hc "$K")" "25 of 41 checks passed"
q "$K" "create view public.m_r14_dependent as select id from public.scholar_directory" >/dev/null
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB014")"; f2="$(fp "$K")"
expect "R14-3 rollback while a dependent view exists refused" "$(echo "$msg" | grep -o DEPENDENT_PRESENT | head -1)" "DEPENDENT_PRESENT"
expect "R14-3 database unchanged" "$f2" "$f1"
q "$K" "drop view public.m_r14_dependent" >/dev/null
run "$K" "$RB014" || { say "  FAIL 014 rollback"; cat "$TMPD/err"; exit 1; }
expect "R14-4 after rollback: avatar_path, policy and helper removed, 013 kept" "$(q "$K" "select (not exists (select 1 from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path'))::text || (not exists (select 1 from pg_policies where policyname = 'avatar_select_scholar'))::text || (to_regprocedure('public.scholar_photo_visible(text)') is null)::text || exists (select 1 from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id')::text")" "truetruetruetrue"
expect "R14-4 schema fingerprint (definition, owner, permissions) equals the one before 014" "$(sfp "$K")" "$F0"
expect "R14-4 health after rollback: only the 014 items fail (015 not applied)" "$(hcf "$K")" "25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB014")"; f2="$(fp "$K")"
expect "R14-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R14-5 database unchanged" "$f2" "$f1"
run "$K" "$M014" || { say "  FAIL re-applying 014"; cat "$TMPD/err"; exit 1; }
expect "R14-6 014 re-applied after rollback: health" "$(hc "$K")" "25 of 41 checks passed"
inject_failure "$RB014"
a1="$(q "$K" "select count(*) from audit_logs")"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R14-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R14-7 failed rollback changed nothing (schema + data; audit rows; 014 still in place)" \
  "$f2|$(q "$K" "select count(*) from audit_logs")|$(q "$K" "select count(*) from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path'")" "$f1|$a1|1"

# R15: the 015 rollback, ONLY on the isolated disposable database m_rb010 (rebuilt: 001-014 + data)
say "[rollback 015 on m_rb010]"
K=m_rb010; fresh "$K" supabase; upto "$K" 14; seed "$K"
q "$K" "insert into reels(scholar_id,video_path,caption) values ('22222222-2222-2222-2222-222222222222','22222222-2222-2222-2222-222222222222/dddddddd-0000-4000-8000-000000000001.mp4','An existing reel')" >/dev/null
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB015")"; f2="$(fp "$K")"
expect "R15-1 rollback without 015 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R15-1 database unchanged" "$f2" "$f1"
run "$K" "$M015" || { say "  FAIL applying 015"; cat "$TMPD/err"; exit 1; }
expect "R15-2 with 015: health" "$(hc "$K")" "26 of 41 checks passed"
# activity under 015: a pending and a rejected reel, a document, an application listing it, both settings stored
q "$K" "insert into reels(scholar_id,video_path,caption) values ('22222222-2222-2222-2222-222222222222','22222222-2222-2222-2222-222222222222/dddddddd-0000-4000-8000-000000000002.mp4','Waiting for review'),
                                                          ('22222222-2222-2222-2222-222222222222','22222222-2222-2222-2222-222222222222/dddddddd-0000-4000-8000-000000000003.mp4','Will be rejected');
        update reels set status='rejected', review_note='not clear' where caption='Will be rejected';
        insert into storage.objects(bucket_id,name,owner) values ('scholar-docs','11111111-1111-1111-1111-111111111111/dddddddd-0000-4000-8000-000000000009.pdf','11111111-1111-1111-1111-111111111111');
        insert into scholar_applications(user_id,qualifications,specialties,bio,credentials_note,documents) values ('11111111-1111-1111-1111-111111111111','Alim course',array['Zakat'],'','Institute 2015',array['11111111-1111-1111-1111-111111111111/dddddddd-0000-4000-8000-000000000009.pdf']);
        insert into app_settings(key,value) values ('reels.review_first','5'),('admin.mfa_required','false')" >/dev/null
expect "R15-2 activity recorded" "$(q "$K" "select string_agg(status, ',' order by status) from reels")" "pending,published,rejected"
run "$K" "$RB015" || { say "  FAIL 015 rollback"; cat "$TMPD/err"; exit 1; }
expect "R15-3 after rollback: the published reel is unchanged, the others are hidden (never shown publicly)" "$(q "$K" "select string_agg(caption||':'||status, ',' order by caption) from reels")" "An existing reel:published,Waiting for review:hidden,Will be rejected:hidden"
expect "R15-3 after rollback: reels bucket public again, scholar-docs kept private with its file, settings rows removed" \
  "$(q "$K" "select (select public from storage.buckets where id='reels')::text||'|'||(select public from storage.buckets where id='scholar-docs')::text||'|'||(select count(*) from storage.objects where bucket_id='scholar-docs')||'|'||(select count(*) from app_settings where key in ('reels.review_first','admin.mfa_required'))")" "true|false|1|0"
expect "R15-3 the application itself is kept" "$(q "$K" "select count(*) from scholar_applications")" "1"
q "$K" "delete from scholar_applications; delete from reels where status='hidden'; delete from storage.objects where bucket_id='scholar-docs'; delete from storage.buckets where id='scholar-docs'" >/dev/null
expect "R15-4 schema fingerprint (definition, owner, permissions) equals the one before 015" "$(sfp "$K")" "$F0"
expect "R15-4 existing data unchanged" "$(data "$K")" "$d0"
expect "R15-4 health after rollback: only the 015 items fail" "$(hcf "$K")" "26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB015")"; f2="$(fp "$K")"
expect "R15-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R15-5 database unchanged" "$f2" "$f1"
run "$K" "$M015" || { say "  FAIL re-applying 015"; cat "$TMPD/err"; exit 1; }
expect "R15-6 015 re-applied after rollback: health" "$(hc "$K")" "26 of 41 checks passed"
inject_failure "$RB015"
a1="$(q "$K" "select count(*) from audit_logs")"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R15-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R15-7 failed rollback changed nothing (schema + data; audit rows; 015 still in place)" \
  "$f2|$(q "$K" "select count(*) from audit_logs")|$(q "$K" "select count(*) from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'documents' and not attisdropped")" "$f1|$a1|1"

# R16: the 016 rollback on the same isolated disposable database (now 001-015 + data)
say "[rollback 016 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"; c0="$(q "$K" "select string_agg(id||':'||slug||':'||sort_order, ',' order by id) from categories")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB016")"; f2="$(fp "$K")"
expect "R16-1 rollback without 016 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R16-1 database unchanged" "$f2" "$f1"
run "$K" "$M016" || { say "  FAIL applying 016"; cat "$TMPD/err"; exit 1; }
expect "R16-2 with 016: health" "$(hc "$K")" "27 of 41 checks passed"
# activity under 016: a question in a NEW subcategory (it must survive the rollback with its category)
q "$K" "insert into questions(user_id,category_id,title,body,status) values ('11111111-1111-1111-1111-111111111111',(select id from categories where slug='mental-health'),'How to handle exam stress?','Body','open')" >/dev/null
run "$K" "$RB016" || { say "  FAIL 016 rollback"; cat "$TMPD/err"; exit 1; }
expect "R16-3 after rollback: the question keeps its (now ungrouped) category; other new categories are gone" \
  "$(q "$K" "select (select c.slug from questions q join categories c on c.id=q.category_id where q.title='How to handle exam stress?')||'|'||(select count(*) from categories)")" "mental-health|$(( $(echo "$c0" | tr ',' '\n' | wc -l) + 1 ))"
q "$K" "delete from questions where title='How to handle exam stress?'; delete from categories where slug='mental-health'" >/dev/null
expect "R16-4 schema fingerprint (definition, owner, permissions) equals the one before 016" "$(sfp "$K")" "$F0"
expect "R16-4 categories back exactly as before (ids, slugs, order)" "$(q "$K" "select string_agg(id||':'||slug||':'||sort_order, ',' order by id) from categories")" "$c0"
expect "R16-4 existing data unchanged" "$(data "$K")" "$d0"
expect "R16-4 health after rollback: only the 016 items fail" "$(hcf "$K")" "27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB016")"; f2="$(fp "$K")"
expect "R16-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R16-5 database unchanged" "$f2" "$f1"
run "$K" "$M016" || { say "  FAIL re-applying 016"; cat "$TMPD/err"; exit 1; }
expect "R16-6 016 re-applied after rollback: health" "$(hc "$K")" "27 of 41 checks passed"
inject_failure "$RB016"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R16-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R16-7 failed rollback changed nothing" "$f2" "$f1"

# R17: the 017 rollback on the same database (now 001-016 + data)
say "[rollback 017 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB017")"; f2="$(fp "$K")"
expect "R17-1 rollback without 017 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R17-1 database unchanged" "$f2" "$f1"
run "$K" "$M017" || { say "  FAIL applying 017"; cat "$TMPD/err"; exit 1; }
expect "R17-2 with 017: health" "$(hc "$K")" "28 of 41 checks passed"
q "$K" "insert into articles(author_id,category_id,title,body,status) values ('22222222-2222-2222-2222-222222222222',(select id from categories where slug='zakat'),'Zakat on gold','$(printf 'x%.0s' $(seq 1 60))','published')" >/dev/null
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB017")"; f2="$(fp "$K")"
expect "R17-3 rollback refused while an article exists (no content is lost)" "$(echo "$msg" | grep -o HAS_ARTICLES | head -1)" "HAS_ARTICLES"
expect "R17-3 database unchanged" "$f2" "$f1"
q "$K" "delete from articles" >/dev/null
run "$K" "$RB017" || { say "  FAIL 017 rollback"; cat "$TMPD/err"; exit 1; }
expect "R17-4 schema fingerprint equals the one before 017" "$(sfp "$K")" "$F0"
expect "R17-4 existing data unchanged" "$(data "$K")" "$d0"
expect "R17-4 health after rollback: only the 017 items fail" "$(hcf "$K")" "28 29 30 31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB017")"; f2="$(fp "$K")"
expect "R17-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R17-5 database unchanged" "$f2" "$f1"
run "$K" "$M017" || { say "  FAIL re-applying 017"; cat "$TMPD/err"; exit 1; }
expect "R17-6 017 re-applied after rollback: health" "$(hc "$K")" "28 of 41 checks passed"
inject_failure "$RB017"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R17-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R17-7 failed rollback changed nothing" "$f2" "$f1"

# R18: the 018 rollback on the same database (now 001-017 + data)
say "[rollback 018 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB018")"; f2="$(fp "$K")"
expect "R18-1 rollback without 018 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R18-1 database unchanged" "$f2" "$f1"
run "$K" "$M018" || { say "  FAIL applying 018"; cat "$TMPD/err"; exit 1; }
expect "R18-2 with 018: health" "$(hc "$K")" "29 of 41 checks passed"
q "$K" "update consultations set status='completed' where scholar_id='22222222-2222-2222-2222-222222222222';
        insert into scholar_reviews(consultation_id,user_id,rating,comment) select id,user_id,5,'Very helpful' from consultations where status='completed' limit 1;
        update scholars set languages='{Urdu,Hindi}', experience_years=12 where id='22222222-2222-2222-2222-222222222222'" >/dev/null
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB018")"; f2="$(fp "$K")"
expect "R18-3 rollback refused while a review exists" "$(echo "$msg" | grep -o HAS_REVIEWS | head -1)" "HAS_REVIEWS"
expect "R18-3 database unchanged" "$f2" "$f1"
q "$K" "delete from scholar_reviews; update consultations set status='confirmed' where scholar_id='22222222-2222-2222-2222-222222222222'" >/dev/null
run "$K" "$RB018" || { say "  FAIL 018 rollback"; cat "$TMPD/err"; exit 1; }
expect "R18-4 schema fingerprint (incl. scholar_directory owner and permissions) equals the one before 018" "$(sfp "$K")" "$F0"
expect "R18-4 existing data unchanged" "$(data "$K")" "$d0"
expect "R18-4 health after rollback: only the 018 items fail" "$(hcf "$K")" "29 30 31 32 33 34 35 36 37 38 39 40 41"
expect "R18-4 audit row counts the filled profiles" "$(q "$K" "select meta->>'profiles_with_018_fields' from audit_logs where action='migration_reverted' and target='018_scholar_profile_reviews'")" "1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB018")"; f2="$(fp "$K")"
expect "R18-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R18-5 database unchanged" "$f2" "$f1"
run "$K" "$M018" || { say "  FAIL re-applying 018"; cat "$TMPD/err"; exit 1; }
expect "R18-6 018 re-applied after rollback: health" "$(hc "$K")" "29 of 41 checks passed"
inject_failure "$RB018"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R18-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R18-7 failed rollback changed nothing" "$f2" "$f1"

# R19: the 019 rollback on the same database (now 001-018 + data)
say "[rollback 019 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB019")"; f2="$(fp "$K")"
expect "R19-1 rollback without 019 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R19-1 database unchanged" "$f2" "$f1"
run "$K" "$M019" || { say "  FAIL applying 019"; cat "$TMPD/err"; exit 1; }
expect "R19-2 with 019: health" "$(hc "$K")" "30 of 41 checks passed"
q "$K" "insert into call_requests(user_id,scholar_id,kind) select user_id,scholar_id,'video' from consultations limit 1" >/dev/null
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB019")"; f2="$(fp "$K")"
expect "R19-3 rollback refused while a request is waiting" "$(echo "$msg" | grep -o HAS_OPEN_REQUESTS | head -1)" "HAS_OPEN_REQUESTS"
expect "R19-3 database unchanged" "$f2" "$f1"
q "$K" "update call_requests set status='declined'" >/dev/null
run "$K" "$RB019" || { say "  FAIL 019 rollback"; cat "$TMPD/err"; exit 1; }
expect "R19-4 schema fingerprint equals the one before 019" "$(sfp "$K")" "$F0"
expect "R19-4 existing data unchanged" "$(data "$K")" "$d0"
expect "R19-4 health after rollback: only the 019 items fail" "$(hcf "$K")" "30 31 32 33 34 35 36 37 38 39 40 41"
expect "R19-4 audit row counts the removed requests" "$(q "$K" "select meta->>'requests' from audit_logs where action='migration_reverted' and target='019_call_requests'")" "1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB019")"; f2="$(fp "$K")"
expect "R19-5 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R19-5 database unchanged" "$f2" "$f1"
run "$K" "$M019" || { say "  FAIL re-applying 019"; cat "$TMPD/err"; exit 1; }
expect "R19-6 019 re-applied after rollback: health" "$(hc "$K")" "30 of 41 checks passed"
inject_failure "$RB019"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R19-7 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R19-7 failed rollback changed nothing" "$f2" "$f1"

# R20: the 020 rollback on the same database (now 001-019 + data)
say "[rollback 020 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB020")"; f2="$(fp "$K")"
expect "R20-1 rollback without 020 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R20-1 database unchanged" "$f2" "$f1"
run "$K" "$M020" || { say "  FAIL applying 020"; cat "$TMPD/err"; exit 1; }
expect "R20-2 with 020: health" "$(hc "$K")" "31 of 41 checks passed"
run "$K" "$RB020" || { say "  FAIL 020 rollback"; cat "$TMPD/err"; exit 1; }
expect "R20-3 schema fingerprint equals the one before 020" "$(sfp "$K")" "$F0"
expect "R20-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R20-3 health after rollback: only the 020 items fail" "$(hcf "$K")" "31 32 33 34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB020")"; f2="$(fp "$K")"
expect "R20-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R20-4 database unchanged" "$f2" "$f1"
run "$K" "$M020" || { say "  FAIL re-applying 020"; cat "$TMPD/err"; exit 1; }
expect "R20-5 020 re-applied after rollback: health" "$(hc "$K")" "31 of 41 checks passed"
inject_failure "$RB020"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R20-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R20-6 failed rollback changed nothing" "$f2" "$f1"

# R21: the 021 rollback on the same database (now 001-020 + data)
say "[rollback 021 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"; E0="$(q "$K" "select count(*) from pg_extension where extname='pg_trgm'")|$(q "$K" "select count(*) from pg_namespace where nspname='extensions'")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB021")"; f2="$(fp "$K")"
expect "R21-1 rollback without 021 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R21-1 database unchanged" "$f2" "$f1"
run "$K" "$M021" || { say "  FAIL applying 021"; cat "$TMPD/err"; exit 1; }
expect "R21-2 with 021: health" "$(hc "$K")" "32 of 41 checks passed"
q "$K" "update scholars set city='Lucknow', state='Uttar Pradesh' where id='22222222-2222-2222-2222-222222222222'" >/dev/null
run "$K" "$RB021" || { say "  FAIL 021 rollback"; cat "$TMPD/err"; exit 1; }
expect "R21-3 schema fingerprint (incl. scholar_directory owner and permissions) equals the one before 021" "$(sfp "$K")" "$F0"
expect "R21-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R21-3 pg_trgm and the extensions schema removed again (021 had added them)" "$(q "$K" "select count(*) from pg_extension where extname='pg_trgm'")|$(q "$K" "select count(*) from pg_namespace where nspname='extensions'")" "$E0"
expect "R21-3 health after rollback: only the 021 items fail (022 not applied)" "$(hcf "$K")" "32 33 34 35 36 37 38 39 40 41"
expect "R21-3 audit row counts the filled cities" "$(q "$K" "select meta->>'profiles_with_city' from audit_logs where action='migration_reverted' and target='021_search'")" "1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB021")"; f2="$(fp "$K")"
expect "R21-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R21-4 database unchanged" "$f2" "$f1"
run "$K" "$M021" || { say "  FAIL re-applying 021"; cat "$TMPD/err"; exit 1; }
expect "R21-5 021 re-applied after rollback: health" "$(hc "$K")" "32 of 41 checks passed"
inject_failure "$RB021"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R21-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R21-6 failed rollback changed nothing" "$f2" "$f1"

# R22: the 022 rollback on the same database (now 001-021 + data)
say "[rollback 022 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB022")"; f2="$(fp "$K")"
expect "R22-1 rollback without 022 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R22-1 database unchanged" "$f2" "$f1"
run "$K" "$M022" || { say "  FAIL applying 022"; cat "$TMPD/err"; exit 1; }
expect "R22-2 with 022: health" "$(hc "$K")" "33 of 41 checks passed"
dev022 "$K" rb
run "$K" "$RB022" || { say "  FAIL 022 rollback"; cat "$TMPD/err"; exit 1; }
expect "R22-3 schema fingerprint equals the one before 022" "$(sfp "$K")" "$F0"
expect "R22-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R22-3 health after rollback: only the 022 items fail (023 not applied)" "$(hcf "$K")" "33 34 35 36 37 38 39 40 41"
expect "R22-3 audit row counts the removed devices" "$(q "$K" "select meta->>'devices_removed' from audit_logs where action='migration_reverted' and target='022_push'")" "1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB022")"; f2="$(fp "$K")"
expect "R22-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R22-4 database unchanged" "$f2" "$f1"
run "$K" "$M022" || { say "  FAIL re-applying 022"; cat "$TMPD/err"; exit 1; }
expect "R22-5 022 re-applied after rollback: health" "$(hc "$K")" "33 of 41 checks passed"
inject_failure "$RB022"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R22-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R22-6 failed rollback changed nothing" "$f2" "$f1"

# R23: the 023 rollback on the same database (now 001-022 + data)
say "[rollback 023 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"; P0="$(q "$K" "select md5(prosrc) from pg_proc where oid='public.admin_review_application(uuid,boolean,text)'::regprocedure")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB023")"; f2="$(fp "$K")"
expect "R23-1 rollback without 023 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R23-1 database unchanged" "$f2" "$f1"
run "$K" "$M023" || { say "  FAIL applying 023"; cat "$TMPD/err"; exit 1; }
expect "R23-2 with 023: health" "$(hc "$K")" "34 of 41 checks passed"
run "$K" "$RB023" || { say "  FAIL 023 rollback"; cat "$TMPD/err"; exit 1; }
expect "R23-3 schema fingerprint equals the one before 023 (incl. the restored approval function)" "$(sfp "$K")|$(q "$K" "select md5(prosrc) from pg_proc where oid='public.admin_review_application(uuid,boolean,text)'::regprocedure")" "$F0|$P0"
expect "R23-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R23-3 health after rollback: only the 023 items fail" "$(hcf "$K")" "34 35 36 37 38 39 40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB023")"; f2="$(fp "$K")"
expect "R23-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R23-4 database unchanged" "$f2" "$f1"
run "$K" "$M023" || { say "  FAIL re-applying 023"; cat "$TMPD/err"; exit 1; }
expect "R23-5 023 re-applied after rollback: health" "$(hc "$K")" "34 of 41 checks passed"
inject_failure "$RB023"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R23-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R23-6 failed rollback changed nothing" "$f2" "$f1"

# R24: the 024 rollback on the same database (now 001-023 + data)
say "[rollback 024 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB024")"; f2="$(fp "$K")"
expect "R24-1 rollback without 024 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R24-1 database unchanged" "$f2" "$f1"
run "$K" "$M024" || { say "  FAIL applying 024"; cat "$TMPD/err"; exit 1; }
expect "R24-2 with 024: health" "$(hc "$K")" "35 of 41 checks passed"
q "$K" "insert into prayer_reminders(user_id,lat,lng,tz,method,asr,prayers) select id,23.8,86.43,'Asia/Kolkata','karachi','hanafi','{fajr}' from profiles order by id limit 1" >/dev/null
run "$K" "$RB024" || { say "  FAIL 024 rollback"; cat "$TMPD/err"; exit 1; }
expect "R24-3 schema fingerprint equals the one before 024" "$(sfp "$K")" "$F0"
expect "R24-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R24-3 health after rollback: only the 024 items fail" "$(hcf "$K")" "35 36 37 38 39 40 41"
expect "R24-3 audit row counts the removed settings" "$(q "$K" "select meta->>'members_with_reminders' from audit_logs where action='migration_reverted' and target='024_prayer_reminders'")" "1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB024")"; f2="$(fp "$K")"
expect "R24-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R24-4 database unchanged" "$f2" "$f1"
run "$K" "$M024" || { say "  FAIL re-applying 024"; cat "$TMPD/err"; exit 1; }
expect "R24-5 024 re-applied after rollback: health" "$(hc "$K")" "35 of 41 checks passed"
inject_failure "$RB024"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R24-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R24-6 failed rollback changed nothing" "$f2" "$f1"

# R25: the 025 rollback on the same database (now 001-024 + data)
say "[rollback 025 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB025")"; f2="$(fp "$K")"
expect "R25-1 rollback without 025 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R25-1 database unchanged" "$f2" "$f1"
run "$K" "$M025" || { say "  FAIL applying 025"; cat "$TMPD/err"; exit 1; }
expect "R25-2 with 025: health" "$(hc "$K")" "36 of 41 checks passed"
q "$K" "insert into tasbeeh_counts(user_id,day,phrase,count) select id,current_date,'hamd',5 from profiles order by id limit 1" >/dev/null
run "$K" "$RB025" || { say "  FAIL 025 rollback"; cat "$TMPD/err"; exit 1; }
expect "R25-3 schema fingerprint equals the one before 025" "$(sfp "$K")" "$F0"
expect "R25-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R25-3 health after rollback: only the 025 items fail" "$(hcf "$K")" "36 37 38 39 40 41"
expect "R25-3 audit row counts the removed counts" "$(q "$K" "select meta->>'members'||'|'||(meta->>'rows') from audit_logs where action='migration_reverted' and target='025_tasbeeh_sync'")" "1|1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB025")"; f2="$(fp "$K")"
expect "R25-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R25-4 database unchanged" "$f2" "$f1"
run "$K" "$M025" || { say "  FAIL re-applying 025"; cat "$TMPD/err"; exit 1; }
expect "R25-5 025 re-applied after rollback: health" "$(hc "$K")" "36 of 41 checks passed"
inject_failure "$RB025"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R25-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R25-6 failed rollback changed nothing" "$f2" "$f1"

# R26: the 026 rollback on the same database (now 001-025 + data)
say "[rollback 026 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB026")"; f2="$(fp "$K")"
expect "R26-1 rollback without 026 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R26-1 database unchanged" "$f2" "$f1"
run "$K" "$M026" || { say "  FAIL applying 026"; cat "$TMPD/err"; exit 1; }
expect "R26-2 with 026: health" "$(hc "$K")" "37 of 41 checks passed"
q "$K" "insert into bookmarks(user_id,kind,ref,saved) select id,'dua','daily-dua:3',true from profiles order by id limit 1" >/dev/null
run "$K" "$RB026" || { say "  FAIL 026 rollback"; cat "$TMPD/err"; exit 1; }
expect "R26-3 schema fingerprint equals the one before 026" "$(sfp "$K")" "$F0"
expect "R26-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R26-3 health after rollback: only the 026 items fail" "$(hcf "$K")" "37 38 39 40 41"
expect "R26-3 audit row counts the removed bookmarks" "$(q "$K" "select meta->>'members'||'|'||(meta->>'rows') from audit_logs where action='migration_reverted' and target='026_bookmarks_sync'")" "1|1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB026")"; f2="$(fp "$K")"
expect "R26-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R26-4 database unchanged" "$f2" "$f1"
run "$K" "$M026" || { say "  FAIL re-applying 026"; cat "$TMPD/err"; exit 1; }
expect "R26-5 026 re-applied after rollback: health" "$(hc "$K")" "37 of 41 checks passed"
inject_failure "$RB026"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R26-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R26-6 failed rollback changed nothing" "$f2" "$f1"

# R27: the 027 rollback on the same database (now 001-026 + data)
say "[rollback 027 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB027")"; f2="$(fp "$K")"
expect "R27-1 rollback without 027 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R27-1 database unchanged" "$f2" "$f1"
run "$K" "$M027" || { say "  FAIL applying 027"; cat "$TMPD/err"; exit 1; }
expect "R27-2 with 027: health" "$(hc "$K")" "38 of 41 checks passed"
q "$K" "insert into quran_progress(user_id,khatam_done,khatam_at) select id,2,now() from profiles order by id limit 1" >/dev/null
run "$K" "$RB027" || { say "  FAIL 027 rollback"; cat "$TMPD/err"; exit 1; }
expect "R27-3 schema fingerprint equals the one before 027" "$(sfp "$K")" "$F0"
expect "R27-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R27-3 health after rollback: only the 027 items fail" "$(hcf "$K")" "38 39 40 41"
expect "R27-3 audit row counts the removed members" "$(q "$K" "select meta->>'members' from audit_logs where action='migration_reverted' and target='027_quran_progress_sync'")" "1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB027")"; f2="$(fp "$K")"
expect "R27-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R27-4 database unchanged" "$f2" "$f1"
run "$K" "$M027" || { say "  FAIL re-applying 027"; cat "$TMPD/err"; exit 1; }
expect "R27-5 027 re-applied after rollback: health" "$(hc "$K")" "38 of 41 checks passed"
inject_failure "$RB027"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R27-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R27-6 failed rollback changed nothing" "$f2" "$f1"

# R28: the 028 rollback on the same database (now 001-027 + data)
say "[rollback 028 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB028")"; f2="$(fp "$K")"
expect "R28-1 rollback without 028 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R28-1 database unchanged" "$f2" "$f1"
run "$K" "$M028" || { say "  FAIL applying 028"; cat "$TMPD/err"; exit 1; }
expect "R28-2 with 028: health" "$(hc "$K")" "39 of 41 checks passed"
q "$K" "insert into library_reads(slug,month,reads) values ('namaz','2026-01-01',3),('namaz','2026-02-01',4),('diet','2026-01-01',5)" >/dev/null
run "$K" "$RB028" || { say "  FAIL 028 rollback"; cat "$TMPD/err"; exit 1; }
expect "R28-3 schema fingerprint equals the one before 028" "$(sfp "$K")" "$F0"
expect "R28-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R28-3 health after rollback: only the 028 items fail" "$(hcf "$K")" "39 40 41"
expect "R28-3 audit row counts the removed numbers" "$(q "$K" "select meta->>'articles'||'|'||(meta->>'reads') from audit_logs where action='migration_reverted' and target='028_library'")" "2|12"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB028")"; f2="$(fp "$K")"
expect "R28-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R28-4 database unchanged" "$f2" "$f1"
run "$K" "$M028" || { say "  FAIL re-applying 028"; cat "$TMPD/err"; exit 1; }
expect "R28-5 028 re-applied after rollback: health" "$(hc "$K")" "39 of 41 checks passed"
inject_failure "$RB028"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R28-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R28-6 failed rollback changed nothing" "$f2" "$f1"

# R29: the 029 rollback on the same database (now 001-028 + data)
say "[rollback 029 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB029")"; f2="$(fp "$K")"
expect "R29-1 rollback without 029 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R29-1 database unchanged" "$f2" "$f1"
run "$K" "$M029" || { say "  FAIL applying 029"; cat "$TMPD/err"; exit 1; }
expect "R29-2 with 029: health" "$(hc "$K")" "40 of 41 checks passed"
run "$K" "$RB029" || { say "  FAIL 029 rollback"; cat "$TMPD/err"; exit 1; }
expect "R29-3 schema fingerprint equals the one before 029" "$(sfp "$K")" "$F0"
expect "R29-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R29-3 health after rollback: only the 029 items fail" "$(hcf "$K")" "40 41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB029")"; f2="$(fp "$K")"
expect "R29-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R29-4 database unchanged" "$f2" "$f1"
run "$K" "$M029" || { say "  FAIL re-applying 029"; cat "$TMPD/err"; exit 1; }
expect "R29-5 029 re-applied after rollback: health" "$(hc "$K")" "40 of 41 checks passed"
inject_failure "$RB029"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R29-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R29-6 failed rollback changed nothing" "$f2" "$f1"

# R30: the 030 rollback on the same database (now 001-029 + data)
say "[rollback 030 on m_rb010]"
F0="$(sfp "$K")"; d0="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB030")"; f2="$(fp "$K")"
expect "R30-1 rollback without 030 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R30-1 database unchanged" "$f2" "$f1"
run "$K" "$M030" || { say "  FAIL applying 030"; cat "$TMPD/err"; exit 1; }
expect "R30-2 with 030: health" "$(hc "$K")" "41 of 41 checks passed"
run "$K" "$RB030" || { say "  FAIL 030 rollback"; cat "$TMPD/err"; exit 1; }
expect "R30-3 schema fingerprint equals the one before 030" "$(sfp "$K")" "$F0"
expect "R30-3 existing data unchanged" "$(data "$K")" "$d0"
expect "R30-3 health after rollback: only the 030 items fail" "$(hcf "$K")" "41"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB030")"; f2="$(fp "$K")"
expect "R30-4 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R30-4 database unchanged" "$f2" "$f1"
run "$K" "$M030" || { say "  FAIL re-applying 030"; cat "$TMPD/err"; exit 1; }
expect "R30-5 030 re-applied after rollback: health" "$(hc "$K")" "41 of 41 checks passed"
inject_failure "$RB030"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "R30-6 broken rollback must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "R30-6 failed rollback changed nothing" "$f2" "$f1"

# R32: the corrections to the photo gallery on the same database (001-030 + data): order, second run, failure, rollback
say "[031, 032 and their rollbacks on m_rb010]"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$M032")"; f2="$(fp "$K")"
expect "M32-1 032 before 031 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
expect "M32-1 database unchanged" "$f2" "$f1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$M033")"; f2="$(fp "$K")"
expect "M33-0 033 before 032 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
expect "M33-0 database unchanged" "$f2" "$f1"
G0="$(sfp "$K")"; d0="$(data "$K")"
run "$K" "$M031" || { say "  FAIL applying 031"; cat "$TMPD/err"; exit 1; }
expect "M31-1 with 031: health" "$(hc "$K")" "41 of 41 checks passed"
expect "M31-1 existing data unchanged" "$(data "$K")" "$d0"
F0="$(sfps "$K")"
inject_failure "$M032"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M32-2 broken 032 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "M32-2 rolled back completely" "$f2" "$f1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB032")"; f2="$(fp "$K")"
expect "R32-1 rollback without 032 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R32-1 database unchanged" "$f2" "$f1"
w0="$(q "$K" "select md5(string_agg(w::text, '' order by id)) from wallpapers w")"
run "$K" "$M032" || { say "  FAIL applying 032"; cat "$TMPD/err"; exit 1; }
expect "M32-3 with 032: health" "$(hc "$K")" "41 of 41 checks passed"
expect "M32-3 no photo changed" "$(q "$K" "select md5(string_agg(w::text, '' order by id)) from wallpapers w")" "$w0"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$M032")"; f2="$(fp "$K")"
expect "M32-4 second run of 032 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
expect "M32-4 database unchanged" "$f2" "$f1"
# 033: the 11 languages of the app on the account
F32="$(sfps "$K")"; d32="$(data "$K")"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB033")"; f2="$(fp "$K")"
expect "R33-1 rollback without 033 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R33-1 database unchanged" "$f2" "$f1"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$M034")"; f2="$(fp "$K")"
expect "M34-0 034 before 033 refused" "$(echo "$msg" | grep -o MISSING_PREVIOUS | head -1)" "MISSING_PREVIOUS"
expect "M34-0 database unchanged" "$f2" "$f1"
inject_failure "$M033"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M33-1 broken 033 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "M33-1 rolled back completely" "$f2" "$f1"
run "$K" "$M033" || { say "  FAIL applying 033"; cat "$TMPD/err"; exit 1; }
expect "M33-2 with 033: health" "$(hc "$K")" "41 of 41 checks passed"
expect "M33-2 existing data unchanged" "$(data "$K")" "$d32"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$M033")"; f2="$(fp "$K")"
expect "M33-3 second run of 033 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
expect "M33-3 database unchanged" "$f2" "$f1"
who="$(q "$K" "select id from profiles order by id limit 1")"; lang0="$(q "$K" "select language from profiles where id = '$who'")"
for l in hi en ur ar bn gu mr ta te ml kn; do q "$K" "update profiles set language = '$l' where id = '$who'" >/dev/null; expect "M33-4 language $l is accepted" "$(q "$K" "select language from profiles where id = '$who'")" "$l"; done
expect "M33-4 another word is refused" "$(q "$K" "update profiles set language = 'xx' where id = '$who'" 2>&1 | grep -o profiles_language_check | head -1)" "profiles_language_check"
# 034: Odia, the 12th
q "$K" "update profiles set language = 'kn' where id = '$who'" >/dev/null; F33="$(sfps "$K")"; d33="$(data "$K")"
expect "M34-1 without 034 Odia is refused" "$(q "$K" "update profiles set language = 'or' where id = '$who'" 2>&1 | grep -o profiles_language_check | head -1)" "profiles_language_check"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB034")"; f2="$(fp "$K")"
expect "R34-1 rollback without 034 refused" "$(echo "$msg" | grep -o NOT_APPLIED | head -1)" "NOT_APPLIED"
expect "R34-1 database unchanged" "$f2" "$f1"
inject_failure "$M034"
f1="$(fpns "$K")"; if run "$K" "$TMPD/broken.sql"; then expect "M34-2 broken 034 must fail" "applied" "refused"; fi; f2="$(fpns "$K")"
expect "M34-2 rolled back completely" "$f2" "$f1"
run "$K" "$M034" || { say "  FAIL applying 034"; cat "$TMPD/err"; exit 1; }
expect "M34-3 with 034: health" "$(hc "$K")" "41 of 41 checks passed"
expect "M34-3 existing data unchanged" "$(data "$K")" "$d33"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$M034")"; f2="$(fp "$K")"
expect "M34-4 second run of 034 refused" "$(echo "$msg" | grep -o ALREADY_APPLIED | head -1)" "ALREADY_APPLIED"
expect "M34-4 database unchanged" "$f2" "$f1"
for l in hi en ur ar bn gu mr ta te ml kn or; do q "$K" "update profiles set language = '$l' where id = '$who'" >/dev/null; expect "M34-5 language $l is accepted" "$(q "$K" "select language from profiles where id = '$who'")" "$l"; done
expect "M34-5 another word is refused" "$(q "$K" "update profiles set language = 'xx' where id = '$who'" 2>&1 | grep -o profiles_language_check | head -1)" "profiles_language_check"
run "$K" "$RB034" || { say "  FAIL 034 rollback"; cat "$TMPD/err"; exit 1; }
expect "R34-2 Odia becomes English" "$(q "$K" "select language from profiles where id = '$who'")" "en"
expect "R34-2 schema equals the one before 034" "$(sfps "$K")" "$F33"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB034")"; f2="$(fp "$K")"
expect "R34-3 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R34-3 database unchanged" "$f2" "$f1"
q "$K" "update profiles set language = 'kn' where id = '$who'" >/dev/null
run "$K" "$RB033" || { say "  FAIL 033 rollback"; cat "$TMPD/err"; exit 1; }
expect "R33-2 a language the earlier rule does not know becomes English" "$(q "$K" "select language from profiles where id = '$who'")" "en"
expect "R33-2 schema equals the one before 033" "$(sfps "$K")" "$F32"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB033")"; f2="$(fp "$K")"
expect "R33-3 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R33-3 database unchanged" "$f2" "$f1"
q "$K" "update profiles set language = '$lang0' where id = '$who'" >/dev/null
run "$K" "$RB032" || { say "  FAIL 032 rollback"; cat "$TMPD/err"; exit 1; }
expect "R32-2 schema equals the one before 032" "$(sfps "$K")" "$F0"
f1="$(fp "$K")"; msg="$(runmsg "$K" "$RB032")"; f2="$(fp "$K")"
expect "R32-3 second rollback refused" "$(echo "$msg" | grep -o ALREADY_REVERTED | head -1)" "ALREADY_REVERTED"
expect "R32-3 database unchanged" "$f2" "$f1"
run "$K" "$RB031" || { say "  FAIL 031 rollback"; cat "$TMPD/err"; exit 1; }
expect "R31-1 schema fingerprint equals the one before 031" "$(sfp "$K")" "$G0"
expect "R31-1 existing data unchanged" "$(data "$K")" "$d0"

# H1: a database with 001-008 only (production today) - the health check runs without error and reports exactly the 009 items
say "[health check before 009]"
K=m_h8; fresh "$K" supabase; upto "$K" 8
# rows 1-5 (tables, views, functions, triggers, indexes of 009), 9 (view permissions of 009), 13 (009 functions), 16 (009 checks)
expect "H1 001-008 result" "$(hc "$K")" "13 of 41 checks passed"
expect "H1 001-008 failing rows" "$(hcf "$K")" "1 2 3 4 5 9 13 16 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41"

# M6: disposable database deleted (exact allowlisted name, marker verified) and rebuilt from scratch; tests pass again
say "[rebuild]"
$G drop main >/dev/null
expect "M6 main database gone" "$(printf '%s' "$($G verify main 2>&1 || true)" | grep -o 'verification query failed' | head -1)" "verification query failed"
bash tests/reset-db.sh main >/dev/null
expect "M6 rebuilt main: health" "$(hc main)" "41 of 41 checks passed"
$G drop main >/dev/null; $G drop main >/dev/null   # dropping an absent database is a no-op
bash tests/reset-db.sh main >/dev/null
expect "M6 rebuilt twice: health" "$(hc main)" "41 of 41 checks passed"

# clean-up: each scenario database by its exact key (no pattern)
for K in m_fresh_plain m_fresh_supabase m_up_plain m_up_supabase m_order_plain m_order_supabase m_fail_plain m_fail_supabase m_h8 m_b009 m_rb010; do $G drop "$K" >/dev/null; done

if [ "$FAILS" -ne 0 ]; then say "migration tests: $FAILS FAILED"; exit 1; fi
say "migration tests: all passed"
