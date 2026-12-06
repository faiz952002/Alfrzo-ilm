-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 015_trust_safety.sql      *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Puts back the 014 state:
--   * is_admin() without two-step verification; settings functions with the six 009 keys; the two 015 setting rows removed
--   * reels: insert trigger publishes directly again; reels that were 'pending' or 'rejected' become 'hidden' (they were
--     never public, they stay invisible); column review_note removed; admin_review_reel removed;
--     the reels bucket becomes PUBLIC again and the two 015 read policies are removed
--   * scholar documents: column scholar_applications.documents removed (the file LIST of each application is lost; the
--     files themselves stay in the private bucket); its trigger, the three bucket policies and the helper removed.
--     The bucket scholar-docs is KEPT (it may contain files) but without any policy nobody but the service role can use it.
-- Guard: NOT_APPLIED if 015 is not present, ALREADY_REVERTED if it was reverted before (one audit_logs row marks a
-- revert). One transaction.
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'documents' and not attisdropped) then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '015_trust_safety') then
      raise exception 'ALREADY_REVERTED: 015 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 015_trust_safety.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

-- C) two-step verification: exactly the 001 is_admin()
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
drop function public.my_admin_status();

-- settings: exactly the 009 functions
create or replace function public.setting_spec(p_key text, out kind text, out default_value jsonb, out min_value numeric, out max_value numeric)
language sql immutable set search_path = public, pg_temp as $$
  select v.kind, v.d, v.lo, v.hi from (values
    ('calls.ring_timeout_seconds', 'int',  '45'::jsonb,   15::numeric, 120::numeric),
    ('calls.window_before_min',    'int',  '10'::jsonb,    0,           30),
    ('calls.window_after_min',     'int',  '15'::jsonb,    0,           30),
    ('calls.max_starts_per_10min', 'int',  '6'::jsonb,     1,           10),
    ('groups.max_capacity',        'int',  '50'::jsonb,    2,           50),
    ('calls.one_to_one_camera_on', 'bool', 'true'::jsonb,  null,        null)
  ) v(k, kind, d, lo, hi) where k = p_key;
$$;
create or replace function public.admin_get_settings() returns table (key text, kind text, value jsonb, default_value jsonb, min_value numeric, max_value numeric, updated_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.is_admin() and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.suspended)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return query select k.key, s.kind, coalesce(a.value, s.default_value), s.default_value, s.min_value, s.max_value, a.updated_at
    from unnest(array['calls.ring_timeout_seconds','calls.window_before_min','calls.window_after_min','calls.max_starts_per_10min',
                      'groups.max_capacity','calls.one_to_one_camera_on']) k(key)
    cross join lateral public.setting_spec(k.key) s left join public.app_settings a on a.key = k.key order by k.key;
end $$;
create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare old jsonb;
begin
  if not (public.is_admin() and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.suspended)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not public.setting_valid(p_key, p_value) then raise exception 'BAD_SETTING' using errcode = 'P0001'; end if;
  select value into old from public.app_settings where key = p_key;
  insert into public.app_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  insert into public.audit_logs (actor_id, action, target, meta)
    values (auth.uid(), 'setting_changed', p_key, jsonb_build_object('from', old, 'to', p_value));
  return p_value;
end $$;
-- the trigger on app_settings would refuse these rows on the next write anyway; they are configuration, not user data
alter table public.app_settings disable trigger app_settings_before_write;
delete from public.app_settings where key in ('reels.review_first', 'admin.mfa_required');
alter table public.app_settings enable trigger app_settings_before_write;

-- A) reels: exactly the 004 trigger function
create or replace function public.reels_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := 'published'; new.likes_count := 0; new.views_count := 0; new.caption := trim(new.caption);
  if new.video_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|webm)$' then raise exception 'BAD_VIDEO_PATH' using errcode = 'P0001'; end if;
  if public.contains_contact_info(new.caption) then raise exception 'CONTACT_INFO: captions must not contain phone, email or links' using errcode = 'P0001'; end if;
  if (select count(*) from public.reels where scholar_id = new.scholar_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'RATE_LIMIT: too many reels today' using errcode = 'P0001'; end if;
  return new;
end $$;
drop function public.admin_review_reel(uuid, boolean, text);
update public.reels set status = 'hidden' where status in ('pending', 'rejected');
alter table public.reels drop constraint reels_status_check;
alter table public.reels add constraint reels_status_check check (status in ('published','hidden'));
alter table public.reels drop column review_note;
drop policy if exists reels_obj_select on storage.objects;
drop policy if exists reels_obj_select_own on storage.objects;
drop function public.reel_file_visible(text);
update storage.buckets set public = true where id = 'reels';

-- B) scholar documents
drop trigger scholar_applications_docs on public.scholar_applications;
drop function public.scholar_applications_docs_check();
revoke insert (documents) on public.scholar_applications from authenticated;
alter table public.scholar_applications drop column documents;
drop policy if exists sdocs_insert on storage.objects;
drop policy if exists sdocs_select on storage.objects;
drop policy if exists sdocs_delete on storage.objects;
drop function public.scholar_doc_upload_ok();

insert into public.audit_logs (actor_id, action, target, meta)
  values (null, 'migration_reverted', '015_trust_safety', jsonb_build_object('removed', 'reels review, scholar documents, admin 2FA'));

do $$
begin
  if exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'documents' and not attisdropped)
     or exists (select 1 from pg_attribute where attrelid = 'public.reels'::regclass and attname = 'review_note' and not attisdropped)
     or not (select public from storage.buckets where id = 'reels')
     or exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('reels_obj_select','reels_obj_select_own','sdocs_insert','sdocs_select','sdocs_delete'))
     or to_regprocedure('public.admin_review_reel(uuid, boolean, text)') is not null
     or to_regprocedure('public.my_admin_status()') is not null
     or exists (select 1 from public.reels where status not in ('published','hidden'))
     or (select s.kind from public.setting_spec('reels.review_first') s) is not null then
    raise exception 'REVERT_CHECK_FAILED: 015 objects are still present. Nothing was changed.';
  end if;
end $$;

commit;
