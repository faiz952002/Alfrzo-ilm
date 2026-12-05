-- =====================================================================
-- Alfrzo Ilm migration 018_scholar_profile_reviews.sql          *** NOT RUN ON PRODUCTION ***
-- Ulama directory: more about each scholar, an "available now" switch, and reviews after a finished consultation.
--   * scholars gets: languages (up to 8, each up to 30 characters), experience_years (0-80), education (up to 300),
--     available_now + available_since. A scholar edits these on their own profile; no phone / e-mail / links.
--     "Available now" counts for 12 hours after it was switched on, and never while the scholar is suspended.
--   * scholar_reviews: one review per COMPLETED consultation, only by the person who booked it, 1-5 stars and an
--     optional comment (up to 500, no contact info). The reviewer may change or delete it; an admin may hide it.
--     The public reads reviews only through scholar_review_feed (not hidden; no reviewer name or id).
--   * scholar_directory gets 6 new LAST columns: languages, experience_years, education, available_now (already
--     checked: switched on in the last 12 hours, not suspended), rating_avg, reviews_count. The existing columns,
--     their order, the owner and the permissions are kept (checked at the end).
-- Payments, bookings, calls, questions and all existing rows are NOT changed. No data is added.
-- Requires 017. Safe-run guard: refuses before 017 or a second time; changes nothing when it refuses. One transaction.
-- Rollback (never automatic): supabase/rollback/018_revert_scholar_profile_reviews.sql
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.articles') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '017_articles.sql';
  end if;
  if to_regclass('public.scholar_reviews') is not null
     or exists (select 1 from pg_attribute where attrelid = 'public.scholars'::regclass and attname = 'available_now' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '018_scholar_profile_reviews.sql';
  end if;
end $$;

create temp table m018_before on commit drop as
  select c.relowner, c.relacl::text as acl, coalesce(array_to_string(c.reloptions, ','), '') as opts,
         array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped order by a.attnum) as cols
    from pg_class c where c.oid = 'public.scholar_directory'::regclass;

-- ---------------------------------------------------------------------
-- scholar profile fields
-- ---------------------------------------------------------------------
alter table public.scholars
  add column languages text[] not null default '{}'
    check (cardinality(languages) <= 8 and char_length(array_to_string(languages, '|')) <= 8 * 31),
  add column experience_years int check (experience_years between 0 and 80),
  add column education text not null default '' check (char_length(education) <= 300),
  add column available_now boolean not null default false,
  add column available_since timestamptz;

create function public.scholars_profile_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare l text;
begin
  new.education := trim(new.education);
  -- trim, drop empty ones and repeats (ignoring case); keep the order the scholar typed
  new.languages := array(select d.v from (select distinct on (lower(trim(u.x))) trim(u.x) as v, u.n
                                            from unnest(new.languages) with ordinality u(x, n) where trim(u.x) <> ''
                                           order by lower(trim(u.x)), u.n) d order by d.n);
  foreach l in array new.languages loop
    if char_length(l) > 30 then raise exception 'BAD_LANGUAGE' using errcode = '23514'; end if;
  end loop;
  if public.contains_contact_info(new.education || ' ' || array_to_string(new.languages, ' ')) then
    raise exception 'CONTACT_INFO: profile text must not contain phone, email or links' using errcode = 'P0001';
  end if;
  if new.available_now and not old.available_now then
    if exists (select 1 from public.profiles where id = new.id and suspended) or not new.verified then
      raise exception 'NOT_ALLOWED: only a verified scholar who is not suspended can be available' using errcode = '42501';
    end if;
    new.available_since := now();
  elsif new.available_now and new.available_since is null then
    new.available_since := now();
  elsif not new.available_now then
    new.available_since := null;
  end if;
  return new;
end $$;
create trigger scholars_profile_check before update of languages, experience_years, education, available_now on public.scholars
  for each row execute function public.scholars_profile_check();
revoke all on function public.scholars_profile_check() from public, anon, authenticated;

grant update (languages, experience_years, education, available_now) on public.scholars to authenticated;

-- ---------------------------------------------------------------------
-- reviews
-- ---------------------------------------------------------------------
create table public.scholar_reviews (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null unique references public.consultations(id) on delete cascade,
  scholar_id uuid not null references public.scholars(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index scholar_reviews_scholar_idx on public.scholar_reviews(scholar_id, created_at desc);
create index scholar_reviews_user_idx on public.scholar_reviews(user_id);

create function public.scholar_reviews_before_write() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare k public.consultations; adm boolean := public.is_admin();
begin
  new.comment := trim(new.comment);
  if tg_op = 'INSERT' then
    select * into k from public.consultations where id = new.consultation_id;
    if k.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    if auth.uid() is not null then
      if k.user_id <> auth.uid() then raise exception 'NOT_ALLOWED: only the person who booked can review' using errcode = '42501'; end if;
      if exists (select 1 from public.profiles where id = auth.uid() and suspended) then
        raise exception 'SUSPENDED: this account is suspended' using errcode = 'P0001';
      end if;
      new.user_id := auth.uid(); new.hidden := false;
    end if;
    if k.status <> 'completed' then raise exception 'NOT_COMPLETED: a consultation can be reviewed once it is finished' using errcode = 'P0001'; end if;
    new.scholar_id := k.scholar_id; new.created_at := now();
  else
    if new.consultation_id <> old.consultation_id or new.scholar_id <> old.scholar_id or new.user_id <> old.user_id
       or new.created_at <> old.created_at then
      raise exception 'NOT_ALLOWED' using errcode = '42501';
    end if;
    if auth.uid() is not null and not adm then
      if new.hidden <> old.hidden then raise exception 'NOT_ALLOWED: only an admin hides a review' using errcode = '42501'; end if;
      if old.hidden then raise exception 'NOT_ALLOWED: this review was hidden by an admin' using errcode = '42501'; end if;
    end if;
    if adm and auth.uid() <> old.user_id and new.hidden <> old.hidden then
      insert into public.audit_logs (actor_id, action, target, meta)
      values (auth.uid(), case when new.hidden then 'review_hidden' else 'review_shown' end, new.id::text, jsonb_build_object('scholar', new.scholar_id));
    end if;
  end if;
  if auth.uid() is not null and not adm and public.contains_contact_info(new.comment) then
    raise exception 'CONTACT_INFO: reviews must not contain phone, email or links' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger scholar_reviews_rules before insert or update on public.scholar_reviews for each row execute function public.scholar_reviews_before_write();
create trigger scholar_reviews_limit before insert on public.scholar_reviews for each row execute function public.limit_user_actions();
revoke all on function public.scholar_reviews_before_write() from public, anon, authenticated;

alter table public.scholar_reviews enable row level security;
-- the reviewer, the reviewed scholar and admins read the row itself; the public reads scholar_review_feed
create policy reviews_select on public.scholar_reviews for select to authenticated
  using (user_id = auth.uid() or scholar_id = auth.uid() or public.is_admin());
create policy reviews_insert on public.scholar_reviews for insert to authenticated with check (user_id = auth.uid());
create policy reviews_update on public.scholar_reviews for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy reviews_delete on public.scholar_reviews for delete to authenticated using (user_id = auth.uid() or public.is_admin());

revoke all on public.scholar_reviews from public, anon, authenticated;
grant select, delete on public.scholar_reviews to authenticated;
grant insert (consultation_id, rating, comment) on public.scholar_reviews to authenticated;
grant update (rating, comment, hidden) on public.scholar_reviews to authenticated;

-- public reviews: not hidden, reviewer not suspended; no reviewer name or id
create view public.scholar_review_feed with (security_barrier = true) as
select r.id, r.scholar_id, r.rating, r.comment, r.created_at, r.updated_at
  from public.scholar_reviews r join public.profiles p on p.id = r.user_id
 where not r.hidden and not p.suspended;
revoke all on public.scholar_review_feed from public, anon, authenticated;
grant select on public.scholar_review_feed to anon, authenticated;

-- ---------------------------------------------------------------------
-- directory: the 014 view, unchanged, plus 6 last columns
-- ---------------------------------------------------------------------
create or replace view public.scholar_directory as
select s.id, p.display_name, s.qualifications, s.specialties, s.bio, s.verified, s.answers_count,
       (select count(*) from public.scholar_followers f where f.scholar_id = s.id)::int as followers_count,
       case when p.suspended then null else p.avatar_path end as avatar_path,
       -- 018
       s.languages, s.experience_years, s.education,
       (s.available_now and not p.suspended and s.available_since > now() - interval '12 hours') as available_now,
       (select round(avg(r.rating)::numeric, 1) from public.scholar_review_feed r where r.scholar_id = s.id) as rating_avg,
       (select count(*) from public.scholar_review_feed r where r.scholar_id = s.id)::int as reviews_count
from public.scholars s join public.profiles p on p.id = s.id
where s.verified;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_018_applied', '018_scholar_profile_reviews', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
declare b m018_before; nowcols text[];
begin
  select * into b from m018_before;
  select array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = 'public.scholar_directory'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum) into nowcols;
  if nowcols <> b.cols || array['languages:text[]','experience_years:integer','education:text','available_now:boolean','rating_avg:numeric','reviews_count:integer'] then
    raise exception 'SELF_CHECK_FAILED: scholar_directory columns are not the old ones plus the 6 new ones. Nothing was changed.';
  end if;
  if (select relowner from pg_class where oid = 'public.scholar_directory'::regclass) <> b.relowner
     or (select relacl::text from pg_class where oid = 'public.scholar_directory'::regclass) is distinct from b.acl
     or (select coalesce(array_to_string(reloptions, ','), '') from pg_class where oid = 'public.scholar_directory'::regclass) <> b.opts then
    raise exception 'SELF_CHECK_FAILED: owner, permissions or options of scholar_directory changed. Nothing was changed.';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.scholar_reviews'::regclass)
     or has_table_privilege('anon', 'public.scholar_reviews', 'select') or has_table_privilege('anon', 'public.scholar_review_feed', 'insert')
     or has_column_privilege('authenticated', 'public.scholar_reviews', 'user_id', 'update')
     or has_column_privilege('authenticated', 'public.scholars', 'verified', 'update')
     or has_column_privilege('authenticated', 'public.scholars', 'available_since', 'update') then
    raise exception 'SELF_CHECK_FAILED: permissions of reviews / scholars are wider than planned. Nothing was changed.';
  end if;
end $$;

commit;
