-- =====================================================================
-- Alfrzo Ilm migration 014_scholar_public_photo.sql          *** NOT RUN ON PRODUCTION ***
-- Shows the profile photo of VERIFIED scholars to everyone (home "Our Scholars", the scholars list, the scholar page).
-- Photos of everybody else stay private exactly as 008 made them.
--   * public.scholar_directory gets ONE new last column: avatar_path text
--       the scholar's CURRENT photo path; NULL while the scholar is suspended
--   * public.scholar_photo_visible(name) - STABLE, SECURITY DEFINER: true only when `name` is the CURRENT photo of a
--       verified, not suspended scholar (an exact match - older photos of the same person stay private)
--   * one new storage policy avatar_select_scholar: anon + authenticated may READ (sign a link for) such a file only.
--       The bucket stays PRIVATE; upload / delete policies of 008 are unchanged; nobody can list the bucket.
--   * the existing columns of scholar_directory, their order, its owner and its permissions are kept
--     (checked at the end; any difference rolls everything back)
-- Payments, RLS rules of existing tables and existing data are NOT touched.
-- Requires 008. Safe-run guard: refuses before 008 or a second time and changes nothing when it refuses.
-- Rollback (never automatic): supabase/rollback/014_revert_scholar_public_photo.sql
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'avatar_path')
     or not exists (select 1 from storage.buckets where id = 'avatars') then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '008_profile_settings.sql';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '014_scholar_public_photo.sql';
  end if;
end $$;

-- owner, permissions and columns before (compared at the end)
create temp table m014_before on commit drop as
  select c.relowner, c.relacl::text as acl, coalesce(array_to_string(c.reloptions, ','), '') as opts,
         array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped order by a.attnum) as cols
    from pg_class c where c.oid = 'public.scholar_directory'::regclass;

-- the 001 view, unchanged, plus avatar_path as the last column
create or replace view public.scholar_directory as
select s.id, p.display_name, s.qualifications, s.specialties, s.bio, s.verified, s.answers_count,
       (select count(*) from public.scholar_followers f where f.scholar_id = s.id)::int as followers_count,
       -- 014: the current photo of a verified scholar; hidden while suspended
       case when p.suspended then null else p.avatar_path end as avatar_path
from public.scholars s join public.profiles p on p.id = s.id
where s.verified;

-- true only for the CURRENT photo of a verified, not suspended scholar
create or replace function public.scholar_photo_visible(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_name is not null and exists (
    select 1 from public.scholars s join public.profiles p on p.id = s.id
     where s.verified and not p.suspended and p.avatar_path = p_name)
$$;
revoke execute on function public.scholar_photo_visible(text) from public;
grant execute on function public.scholar_photo_visible(text) to anon, authenticated;

drop policy if exists avatar_select_scholar on storage.objects;
create policy avatar_select_scholar on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars' and public.scholar_photo_visible(name));

-- self-check: same owner, permissions and options; the old columns unchanged and in order; one new text column
do $$
declare b m014_before; nowcols text[];
begin
  select * into b from m014_before;
  select array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = 'public.scholar_directory'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum) into nowcols;
  if nowcols <> b.cols || array['avatar_path:text'] then
    raise exception 'SELF_CHECK_FAILED: scholar_directory columns are not the old ones plus avatar_path. Nothing was changed.';
  end if;
  if (select relowner from pg_class where oid = 'public.scholar_directory'::regclass) <> b.relowner
     or (select relacl::text from pg_class where oid = 'public.scholar_directory'::regclass) is distinct from b.acl
     or (select coalesce(array_to_string(reloptions, ','), '') from pg_class where oid = 'public.scholar_directory'::regclass) <> b.opts then
    raise exception 'SELF_CHECK_FAILED: owner, permissions or options of scholar_directory changed. Nothing was changed.';
  end if;
  if (select public from storage.buckets where id = 'avatars') then
    raise exception 'SELF_CHECK_FAILED: the avatars bucket must stay private. Nothing was changed.';
  end if;
end $$;

commit;
