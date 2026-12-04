-- =====================================================================
-- Alfrzo Ilm migration 015_trust_safety.sql                    *** NOT RUN ON PRODUCTION ***
-- Three trust & safety features (audit Phase 1). Requires 014. One transaction; any error rolls everything back.
--
-- A) REELS REVIEW
--    * reels.status also allows 'pending' and 'rejected'; new column reels.review_note (admin's reason, max 300)
--    * a scholar's FIRST N reels start as 'pending' (setting reels.review_first, default 3, 0 = off); later ones publish
--      directly. Only published reels are in reel_feed (unchanged view).
--    * admin_review_reel(reel, approve, note): admin only, pending reels only, written to the audit log
--    * the reels bucket becomes PRIVATE. Videos are opened through short signed links; a link can only be made for a
--      published reel of a verified, not suspended scholar (reel_file_visible), or by the owner / an admin.
--      => a hidden, rejected or pending reel can no longer be downloaded by its file address.
-- B) SCHOLAR DOCUMENTS
--    * new PRIVATE bucket scholar-docs (5 MB, PDF / JPEG / PNG / WebP). A signed-in person uploads only into their own
--      folder (at most 10 files); only the owner and admins can read or delete them. Nobody else, never visitors.
--    * scholar_applications.documents text[] (max 5): checked by the database - own folder, file really uploaded.
-- C) ADMIN TWO-STEP VERIFICATION (2FA)
--    * setting admin.mfa_required (default OFF = exactly as before)
--    * when ON, is_admin() is true only for a session verified with a second factor (JWT claim aal = 'aal2')
--    * the setting can only be switched ON from such a session (so an admin cannot lock everyone out by mistake)
--    * my_admin_status(): role / requirement / current level, for the admin screen
-- Payments, bookings, calls and existing rows are NOT changed (existing reels keep their status).
-- Safe-run guard: refuses before 014 or a second time and changes nothing when it refuses.
-- Rollback (never automatic): supabase/rollback/015_revert_trust_safety.sql
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.scholar_directory'::regclass and attname = 'avatar_path' and not attisdropped)
     or to_regprocedure('auth.jwt()') is null then
    raise exception 'MISSING_PREVIOUS: run % first (and auth.jwt() must exist). Nothing was changed.', '014_scholar_public_photo.sql';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'documents' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '015_trust_safety.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- settings: two new keys (the six from 009 unchanged)
-- ---------------------------------------------------------------------
create or replace function public.setting_spec(p_key text, out kind text, out default_value jsonb, out min_value numeric, out max_value numeric)
language sql immutable set search_path = public, pg_temp as $$
  select v.kind, v.d, v.lo, v.hi from (values
    ('calls.ring_timeout_seconds', 'int',  '45'::jsonb,   15::numeric, 120::numeric),
    ('calls.window_before_min',    'int',  '10'::jsonb,    0,           30),
    ('calls.window_after_min',     'int',  '15'::jsonb,    0,           30),
    ('calls.max_starts_per_10min', 'int',  '6'::jsonb,     1,           10),
    ('groups.max_capacity',        'int',  '50'::jsonb,    2,           50),
    ('calls.one_to_one_camera_on', 'bool', 'true'::jsonb,  null,        null),
    ('reels.review_first',         'int',  '3'::jsonb,     0,           50),     -- 015
    ('admin.mfa_required',         'bool', 'false'::jsonb, null,        null)    -- 015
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
                      'groups.max_capacity','calls.one_to_one_camera_on','reels.review_first','admin.mfa_required']) k(key)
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
  -- 015: two-step verification can only be made compulsory from a session that already used it
  if p_key = 'admin.mfa_required' and p_value = 'true'::jsonb and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'MFA_FIRST: verify with your authenticator app in this session first' using errcode = 'P0001';
  end if;
  select value into old from public.app_settings where key = p_key;
  insert into public.app_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  insert into public.audit_logs (actor_id, action, target, meta)
    values (auth.uid(), 'setting_changed', p_key, jsonb_build_object('from', old, 'to', p_value));
  return p_value;
end $$;

-- ---------------------------------------------------------------------
-- C) admin two-step verification
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
     and (not public.setting_bool('admin.mfa_required') or coalesce(auth.jwt() ->> 'aal', '') = 'aal2');
$$;

create or replace function public.my_admin_status() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'admin_role', exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'),
    'mfa_required', public.setting_bool('admin.mfa_required'),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'admin', public.is_admin());
$$;

-- ---------------------------------------------------------------------
-- A) reels review
-- ---------------------------------------------------------------------
alter table public.reels drop constraint reels_status_check;
alter table public.reels add constraint reels_status_check check (status in ('published','hidden','pending','rejected'));
alter table public.reels add column review_note text check (review_note is null or char_length(review_note) <= 300);

create or replace function public.reels_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 015: the first reels of a scholar wait for an admin (setting reels.review_first; 0 = publish directly)
  new.status := case when (select count(*) from public.reels where scholar_id = new.scholar_id and status = 'published')
                          < public.setting_int('reels.review_first') then 'pending' else 'published' end;
  new.review_note := null; new.likes_count := 0; new.views_count := 0; new.caption := trim(new.caption);
  if new.video_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|webm)$' then raise exception 'BAD_VIDEO_PATH' using errcode = 'P0001'; end if;
  if public.contains_contact_info(new.caption) then raise exception 'CONTACT_INFO: captions must not contain phone, email or links' using errcode = 'P0001'; end if;
  if (select count(*) from public.reels where scholar_id = new.scholar_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'RATE_LIMIT: too many reels today' using errcode = 'P0001'; end if;
  return new;
end $$;

create or replace function public.admin_review_reel(p_reel uuid, p_approve boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.reels;
begin
  if not (public.is_admin() and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.suspended)) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_approve is null then raise exception 'BAD_REQUEST' using errcode = 'P0001'; end if;
  if p_note is not null and char_length(p_note) > 300 then raise exception 'NOTE_TOO_LONG' using errcode = 'P0001'; end if;
  select * into r from public.reels where id = p_reel for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  if r.status <> 'pending' then raise exception 'NOT_PENDING' using errcode = 'P0001'; end if;
  update public.reels set status = case when p_approve then 'published' else 'rejected' end, review_note = nullif(trim(p_note), '') where id = p_reel;
  insert into public.audit_logs (actor_id, action, target, meta)
    values (auth.uid(), case when p_approve then 'reel_approved' else 'reel_rejected' end, p_reel::text, jsonb_build_object('scholar', r.scholar_id));
  return case when p_approve then 'published' else 'rejected' end;
end $$;

-- true only for the video file of a PUBLISHED reel of a verified, not suspended scholar
create or replace function public.reel_file_visible(p_name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_name is not null and exists (
    select 1 from public.reels r join public.scholars s on s.id = r.scholar_id join public.profiles p on p.id = r.scholar_id
     where r.video_path = p_name and r.status = 'published' and s.verified and not p.suspended)
$$;

update storage.buckets set public = false where id = 'reels';
drop policy if exists reels_obj_select on storage.objects;
create policy reels_obj_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'reels' and public.reel_file_visible(name));
drop policy if exists reels_obj_select_own on storage.objects;
create policy reels_obj_select_own on storage.objects for select to authenticated
  using (bucket_id = 'reels' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------------------------------------------------------------------
-- B) scholar documents
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('scholar-docs', 'scholar-docs', false, 5242880, array['application/pdf','image/jpeg','image/png','image/webp']);

-- at most 10 files per person in the documents bucket (counted without RLS)
create or replace function public.scholar_doc_upload_ok() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select auth.uid() is not null
     and not exists (select 1 from public.profiles where id = auth.uid() and suspended)
     and (select count(*) from storage.objects where bucket_id = 'scholar-docs' and (storage.foldername(name))[1] = auth.uid()::text) < 10
$$;

drop policy if exists sdocs_insert on storage.objects;
create policy sdocs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'scholar-docs' and (storage.foldername(name))[1] = auth.uid()::text and public.scholar_doc_upload_ok());
drop policy if exists sdocs_select on storage.objects;
create policy sdocs_select on storage.objects for select to authenticated
  using (bucket_id = 'scholar-docs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists sdocs_delete on storage.objects;
create policy sdocs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'scholar-docs' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

alter table public.scholar_applications add column documents text[] not null default '{}'
  check (cardinality(documents) <= 5);
grant insert (documents) on public.scholar_applications to authenticated;

create or replace function public.scholar_applications_docs_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare d text;
begin
  new.documents := coalesce(new.documents, '{}');
  if cardinality(new.documents) <> (select count(distinct x) from unnest(new.documents) x) then
    raise exception 'BAD_DOCUMENT: the same file twice' using errcode = 'P0001';
  end if;
  foreach d in array new.documents loop
    if d !~ ('^' || new.user_id::text || '/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'scholar-docs' and o.name = d) then
      raise exception 'BAD_DOCUMENT: upload the file first, into your own folder' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;
create trigger scholar_applications_docs before insert on public.scholar_applications
  for each row execute function public.scholar_applications_docs_check();

-- ---------------------------------------------------------------------
-- permissions: exactly as in 005 (deny by default)
-- ---------------------------------------------------------------------
revoke execute on function public.admin_review_reel(uuid, boolean, text), public.my_admin_status(),
  public.reel_file_visible(text), public.scholar_doc_upload_ok(), public.scholar_applications_docs_check() from public;
revoke execute on function public.admin_review_reel(uuid, boolean, text), public.my_admin_status(),
  public.reel_file_visible(text), public.scholar_doc_upload_ok(), public.scholar_applications_docs_check() from anon, authenticated;
grant execute on function public.admin_review_reel(uuid, boolean, text), public.my_admin_status(), public.scholar_doc_upload_ok() to authenticated;
grant execute on function public.reel_file_visible(text) to anon, authenticated;   -- used by the public reels storage policy

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if (select public from storage.buckets where id = 'reels') or (select public from storage.buckets where id = 'scholar-docs') then
    raise exception 'SELF_CHECK_FAILED: reels and scholar-docs buckets must be private. Nothing was changed.';
  end if;
  if (select public from storage.buckets where id = 'avatars') or (select public from storage.buckets where id = 'question-images') then
    raise exception 'SELF_CHECK_FAILED: avatars / question-images must stay private. Nothing was changed.';
  end if;
  if public.setting_bool('admin.mfa_required') then
    raise exception 'SELF_CHECK_FAILED: two-step verification must start switched off. Nothing was changed.';
  end if;
  if has_function_privilege('anon', 'public.admin_review_reel(uuid, boolean, text)', 'execute')
     or has_function_privilege('anon', 'public.scholar_doc_upload_ok()', 'execute') then
    raise exception 'SELF_CHECK_FAILED: visitors must not run admin_review_reel / scholar_doc_upload_ok. Nothing was changed.';
  end if;
end $$;

commit;
