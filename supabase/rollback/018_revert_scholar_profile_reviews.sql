-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 018_scholar_profile_reviews.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Puts scholar_directory back exactly as 014 made it (same columns, owner and permissions), removes the review table,
-- its view and trigger functions, and the scholar columns languages, experience_years, education, available_now,
-- available_since (what scholars typed there is lost - the number of filled profiles is kept in the audit row).
-- Guard: refuses (HAS_REVIEWS) while any review exists, so no review is lost. NOT_APPLIED if 018 is not present,
-- ALREADY_REVERTED if it was reverted before. Nothing else is changed. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.scholar_reviews') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '018_scholar_profile_reviews') then
      raise exception 'ALREADY_REVERTED: 018 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 018_scholar_profile_reviews.sql is not applied on this project. Nothing was changed.';
  end if;
  if exists (select 1 from public.scholar_reviews) then
    raise exception 'HAS_REVIEWS: % review(s) exist. Export or delete them first. Nothing was changed.', (select count(*) from public.scholar_reviews);
  end if;
end $$;

create temp table r018 on commit drop as
  select c.relowner, c.relacl from pg_class c where c.oid = 'public.scholar_directory'::regclass;
create temp table r018_filled on commit drop as
  select count(*) as n from public.scholars where cardinality(languages) > 0 or experience_years is not null or education <> '';

-- a view cannot lose columns with "create or replace": drop it and create the 014 definition again,
-- then give back exactly the permissions it had (and its owner)
drop view public.scholar_directory;
create view public.scholar_directory as
select s.id, p.display_name, s.qualifications, s.specialties, s.bio, s.verified, s.answers_count,
       (select count(*) from public.scholar_followers f where f.scholar_id = s.id)::int as followers_count,
       -- 014: the current photo of a verified scholar; hidden while suspended
       case when p.suspended then null else p.avatar_path end as avatar_path
from public.scholars s join public.profiles p on p.id = s.id
where s.verified;
do $$
declare r record; own oid := (select relowner from r018);
begin
  execute format('alter view public.scholar_directory owner to %I', (select rolname from pg_roles where oid = own));
  revoke all on public.scholar_directory from public, anon, authenticated, service_role;
  for r in select a.grantee, a.privilege_type from r018, aclexplode(r018.relacl) a where a.grantee <> own loop
    execute format('grant %s on public.scholar_directory to %s', r.privilege_type,
                   case when r.grantee = 0 then 'public' else quote_ident((select rolname from pg_roles where oid = r.grantee)) end);
  end loop;
end $$;

drop view if exists public.scholar_review_feed;
drop table if exists public.scholar_reviews;
drop trigger if exists scholars_profile_check on public.scholars;
drop function if exists public.scholar_reviews_before_write();
drop function if exists public.scholars_profile_check();
revoke update (languages, experience_years, education, available_now) on public.scholars from authenticated;
alter table public.scholars drop column languages, drop column experience_years, drop column education,
  drop column available_now, drop column available_since;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '018_scholar_profile_reviews', jsonb_build_object('profiles_with_018_fields', (select n from r018_filled)));

commit;
