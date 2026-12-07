-- =====================================================================
-- Alfrzo Ilm migration 023: scholar onboarding (Phase 10)
-- Requires 022. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * scholar_applications: languages, experience_years, education, city, state - the same fields (and the same
--     limits) a verified scholar has on the profile (018, 021). All optional; the applicant fills them in the form.
--     Cleaned on the way in (spaces, empty and repeated languages) and checked for phone numbers / e-mails / links,
--     because they become public when the application is approved.
--   * admins get a notification (and a phone alert, 022) for every new application.
--   * admin_review_application: on approval these fields are copied to the new scholar profile, so a new scholar
--     starts with a complete profile. Everything else it does stays exactly as before (003).
--   * Nothing existing is removed. Existing applications get empty values.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.push_claim(integer)') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '022_push.sql';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'education' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '023_scholar_onboarding.sql';
  end if;
end $$;

alter table public.scholar_applications
  add column languages text[] not null default '{}'
    check (cardinality(languages) <= 8 and char_length(array_to_string(languages, '|')) <= 8 * 31),
  add column experience_years int check (experience_years between 0 and 80),
  add column education text not null default '' check (char_length(education) <= 300),
  add column city text check (city is null or (char_length(btrim(city)) between 2 and 60 and city !~ '[0-9@:/\\<>]')),
  add column state text check (state is null or (char_length(btrim(state)) between 2 and 60 and state !~ '[0-9@:/\\<>]'));

grant insert (languages, experience_years, education, city, state) on public.scholar_applications to authenticated;

-- clean and check the new fields (they become public on approval)
create function public.scholar_applications_profile_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare l text;
begin
  new.education := trim(new.education);
  new.city := nullif(btrim(new.city), '');
  new.state := nullif(btrim(new.state), '');
  new.languages := array(select d.v from (select distinct on (lower(trim(u.x))) trim(u.x) as v, u.n
                                            from unnest(new.languages) with ordinality u(x, n) where trim(u.x) <> ''
                                           order by lower(trim(u.x)), u.n) d order by d.n);
  foreach l in array new.languages loop
    if char_length(l) > 30 then raise exception 'BAD_LANGUAGE' using errcode = '23514'; end if;
  end loop;
  if public.contains_contact_info(new.education || ' ' || array_to_string(new.languages, ' ') || ' ' || coalesce(new.city, '') || ' ' || coalesce(new.state, '')) then
    raise exception 'CONTACT_INFO: profile text must not contain phone, email or links' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger scholar_applications_profile before insert on public.scholar_applications
  for each row execute function public.scholar_applications_profile_check();

-- every admin is told about a new application (in the app, and as a phone alert when switched on)
create function public.scholar_application_notify_admins() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications (user_id, type, data, link)
  select p.id, 'system', jsonb_build_object('msg', 'scholar_application'), '/admin?tab=scholars'
    from public.profiles p where p.role = 'admin' and not p.suspended and p.id <> new.user_id;
  return null;
end $$;
create trigger scholar_application_notify_admins after insert on public.scholar_applications
  for each row execute function public.scholar_application_notify_admins();

-- approval copies the new fields to the scholar profile (the rest is unchanged from 003)
create or replace function public.admin_review_application(p_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare app public.scholar_applications;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into app from public.scholar_applications where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if app.status <> 'pending' then raise exception 'NOT_PENDING'; end if;
  if p_note is not null and char_length(p_note) > 500 then raise exception 'NOTE_TOO_LONG'; end if;

  if p_approve then
    update public.profiles set role = 'scholar' where id = app.user_id and role = 'user';
    insert into public.scholars (id, qualifications, specialties, bio, verified, verified_at,
                                 languages, experience_years, education, city, state)
      values (app.user_id, app.qualifications, app.specialties, app.bio, true, now(),
              app.languages, app.experience_years, app.education, app.city, app.state)
      on conflict (id) do update
        set qualifications = excluded.qualifications, specialties = excluded.specialties, bio = excluded.bio,
            verified = true, verified_at = now(),
            languages = case when cardinality(excluded.languages) > 0 then excluded.languages else public.scholars.languages end,
            experience_years = coalesce(excluded.experience_years, public.scholars.experience_years),
            education = case when excluded.education <> '' then excluded.education else public.scholars.education end,
            city = coalesce(excluded.city, public.scholars.city), state = coalesce(excluded.state, public.scholars.state);
  end if;

  update public.scholar_applications
     set status = case when p_approve then 'approved' else 'rejected' end,
         admin_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id;

  insert into public.notifications (user_id, type, data, link)
    values (app.user_id, 'system',
            jsonb_build_object('msg', case when p_approve then 'scholar_approved' else 'scholar_rejected' end),
            case when p_approve then '#/dashboard' else '#/become-scholar' end);
  insert into public.audit_logs (actor_id, action, target, meta)
    values (auth.uid(), 'review_application', p_id::text, jsonb_build_object('approved', p_approve));
end $$;

revoke all on function public.scholar_applications_profile_check(), public.scholar_application_notify_admins() from public, anon, authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_023_applied', '023_scholar_onboarding', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('anon', 'public.admin_review_application(uuid,boolean,text)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: visitors must not review applications. Nothing was changed.';
  end if;
  if (select count(*) from pg_attribute where attrelid = 'public.scholar_applications'::regclass and not attisdropped
        and attname in ('languages', 'experience_years', 'education', 'city', 'state')) <> 5 then
    raise exception 'SELF_CHECK_FAILED: application fields missing. Nothing was changed.';
  end if;
end $$;

commit;
