-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 014_scholar_public_photo.sql      *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Makes every profile photo private again (exactly as 008): removes the storage policy avatar_select_scholar and
-- the helper scholar_photo_visible, and restores public.scholar_directory as 001 created it (without avatar_path).
-- The app keeps working: without avatar_path it shows the drawn figure / initial letter again. No file is deleted.
-- A view column cannot be removed with CREATE OR REPLACE, so the view is dropped and created again; its owner is
-- restored and its permissions set to SELECT for anon + authenticated only (as 005), then checked.
-- Guard: NOT_APPLIED if 014 is not present, ALREADY_REVERTED if it was reverted before (one audit_logs row marks a
-- revert), DEPENDENT_PRESENT if another view depends on scholar_directory. One transaction.
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path' and not attisdropped) then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '014_scholar_public_photo') then
      raise exception 'ALREADY_REVERTED: 014 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 014_scholar_public_photo.sql is not applied on this project. Nothing was changed.';
  end if;
  if exists (select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
              where d.refobjid = 'public.scholar_directory'::regclass and r.ev_class <> 'public.scholar_directory'::regclass) then
    raise exception 'DEPENDENT_PRESENT: another view depends on scholar_directory. Nothing was changed.';
  end if;
end $$;

drop policy if exists avatar_select_scholar on storage.objects;
drop function if exists public.scholar_photo_visible(text);

create temp table r014_owner on commit drop as
  select pg_get_userbyid(relowner) as owner from pg_class where oid = 'public.scholar_directory'::regclass;
drop view public.scholar_directory;
-- exactly the 001 definition
create view public.scholar_directory as
select s.id, p.display_name, s.qualifications, s.specialties, s.bio, s.verified, s.answers_count,
       (select count(*) from public.scholar_followers f where f.scholar_id = s.id)::int as followers_count
from public.scholars s join public.profiles p on p.id = s.id
where s.verified;
do $$ begin execute format('alter view public.scholar_directory owner to %I', (select owner from r014_owner)); end $$;
revoke all on public.scholar_directory from public, anon, authenticated;
grant select on public.scholar_directory to anon, authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
  values (null, 'migration_reverted', '014_scholar_public_photo', jsonb_build_object('removed', 'scholar_directory.avatar_path, avatar_select_scholar'));

do $$
begin
  if exists (select 1 from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path' and not attisdropped)
     or (select count(*) from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attnum > 0 and not attisdropped) <> 8
     or exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatar_select_scholar')
     or to_regprocedure('public.scholar_photo_visible(text)') is not null
     or not has_table_privilege('anon', 'public.scholar_directory', 'select')
     or not has_table_privilege('authenticated', 'public.scholar_directory', 'select')
     or has_table_privilege('anon', 'public.scholar_directory', 'insert,update,delete')
     or has_table_privilege('authenticated', 'public.scholar_directory', 'insert,update,delete')
     or (select public from storage.buckets where id = 'avatars') then
    raise exception 'REVERT_CHECK_FAILED: scholar_directory, the avatars policies or permissions are not back to their 008 form. Nothing was changed.';
  end if;
end $$;

commit;
