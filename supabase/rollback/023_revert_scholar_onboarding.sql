-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 023_scholar_onboarding.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the five extra application fields (languages, experience, education, city, state - the number of
-- applications that had any of them filled is written to audit_logs), the admin notification for new applications,
-- and restores admin_review_application exactly as 003 made it. Scholar profiles are NOT touched: values already
-- copied to approved scholars stay on their profiles.
-- Guard: NOT_APPLIED if 023 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.scholar_applications'::regclass and attname = 'education' and not attisdropped) then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '023_scholar_onboarding') then
      raise exception 'ALREADY_REVERTED: 023 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 023_scholar_onboarding.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r023 on commit drop as
  select count(*) filter (where cardinality(languages) > 0 or experience_years is not null or education <> '' or city is not null or state is not null) as filled
    from public.scholar_applications;

drop trigger if exists scholar_application_notify_admins on public.scholar_applications;
drop trigger if exists scholar_applications_profile on public.scholar_applications;
drop function if exists public.scholar_application_notify_admins();
drop function if exists public.scholar_applications_profile_check();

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
    insert into public.scholars (id, qualifications, specialties, bio, verified, verified_at)
      values (app.user_id, app.qualifications, app.specialties, app.bio, true, now())
      on conflict (id) do update
        set qualifications = excluded.qualifications, specialties = excluded.specialties, bio = excluded.bio,
            verified = true, verified_at = now();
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

alter table public.scholar_applications
  drop column languages, drop column experience_years, drop column education, drop column city, drop column state;

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '023_scholar_onboarding', jsonb_build_object('applications_with_fields', filled) from r023;

commit;
