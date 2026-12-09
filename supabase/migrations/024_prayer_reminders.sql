-- =====================================================================
-- Alfrzo Ilm migration 024: prayer reminders (phone alerts before / at prayer time)
-- Requires 023. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * prayer_reminders: one row per member who switched reminders on - the place rounded to 2 decimals (about 1 km),
--     its time zone, the calculation method, the Asr rule, which prayers, and how many minutes before.
--     The member reads and removes only their own row; it is written only through prayer_reminder_set (checked).
--   * prayer_reminder_set: signed-in members only; saves / replaces their own setting.
--   * prayer_reminder_targets: server (service role) only; the members with reminders AND at least one alert device
--     (022), with their devices and language. The server works out the prayer times itself and sends the alerts.
--   * Nothing existing is changed or removed.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.scholar_applications_profile_check()') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '023_scholar_onboarding.sql';
  end if;
  if to_regclass('public.prayer_reminders') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '024_prayer_reminders.sql';
  end if;
end $$;

create table public.prayer_reminders (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  lat numeric(4,2) not null check (lat between -60 and 60),          -- far north / south: prayer times need special rules
  lng numeric(5,2) not null check (lng between -180 and 180),
  tz text not null check (char_length(tz) between 3 and 64),
  method text not null check (method in ('karachi', 'mwl', 'isna', 'egypt', 'makkah')),
  asr text not null check (asr in ('shafi', 'hanafi')),
  prayers text[] not null check (cardinality(prayers) between 1 and 5 and prayers <@ array['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']),
  minutes_before int not null default 0 check (minutes_before in (0, 5, 10, 15, 30)),
  updated_at timestamptz not null default now()
);
alter table public.prayer_reminders enable row level security;
create policy prayer_reminders_select on public.prayer_reminders for select using (user_id = auth.uid());
create policy prayer_reminders_delete on public.prayer_reminders for delete using (user_id = auth.uid());
revoke all on public.prayer_reminders from public, anon, authenticated;
grant select, delete on public.prayer_reminders to authenticated;

-- ---------------------------------------------------------------------
-- a member saves their reminder setting (replaces the old one)
-- ---------------------------------------------------------------------
create function public.prayer_reminder_set(p_lat numeric, p_lng numeric, p_tz text, p_method text, p_asr text, p_prayers text[], p_minutes int)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); ps text[];
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 60 or abs(p_lng) > 180 then raise exception 'BAD_PLACE' using errcode = '22023'; end if;
  if p_tz is null or char_length(p_tz) > 64 or not exists (select 1 from pg_timezone_names where name = p_tz) then raise exception 'BAD_TIME_ZONE' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into ps from unnest(coalesce(p_prayers, '{}')) x;
  if cardinality(ps) = 0 or not ps <@ array['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] then raise exception 'BAD_PRAYERS' using errcode = '22023'; end if;
  if p_method is null or p_method not in ('karachi', 'mwl', 'isna', 'egypt', 'makkah') or p_asr is null or p_asr not in ('shafi', 'hanafi')
     or p_minutes is null or p_minutes not in (0, 5, 10, 15, 30) then raise exception 'BAD_SETTING' using errcode = '22023'; end if;
  insert into public.prayer_reminders (user_id, lat, lng, tz, method, asr, prayers, minutes_before, updated_at)
    values (me, round(p_lat, 2), round(p_lng, 2), p_tz, p_method, p_asr, ps, p_minutes, now())
  on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng, tz = excluded.tz, method = excluded.method, asr = excluded.asr,
    prayers = excluded.prayers, minutes_before = excluded.minutes_before, updated_at = now();
end $$;

-- ---------------------------------------------------------------------
-- server only (service role): who gets reminders, where, and on which devices
-- ---------------------------------------------------------------------
create function public.prayer_reminder_targets(p_limit int default 5000)
returns table (user_id uuid, lat numeric, lng numeric, tz text, method text, asr text, prayers text[], minutes_before int, language text, devices jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.user_id, r.lat, r.lng, r.tz, r.method, r.asr, r.prayers, r.minutes_before, p.language,
         (select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.created_at)
            from public.push_subscriptions s where s.user_id = r.user_id)
    from public.prayer_reminders r join public.profiles p on p.id = r.user_id
   where not p.suspended and exists (select 1 from public.push_subscriptions s where s.user_id = r.user_id)
   order by r.user_id
   limit least(greatest(coalesce(p_limit, 5000), 1), 20000)
$$;

revoke all on function public.prayer_reminder_set(numeric, numeric, text, text, text, text[], int), public.prayer_reminder_targets(int) from public, anon, authenticated;
grant execute on function public.prayer_reminder_set(numeric, numeric, text, text, text, text[], int) to authenticated;
grant execute on function public.prayer_reminder_targets(int) to service_role;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_024_applied', '024_prayer_reminders', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('authenticated', 'public.prayer_reminder_targets(integer)', 'execute') or has_function_privilege('anon', 'public.prayer_reminder_targets(integer)', 'execute')
     or has_function_privilege('anon', 'public.prayer_reminder_set(numeric,numeric,text,text,text,text[],integer)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: only the server may read everyone''s reminders. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.prayer_reminders', 'select') or has_table_privilege('authenticated', 'public.prayer_reminders', 'insert')
     or has_table_privilege('authenticated', 'public.prayer_reminders', 'update') then
    raise exception 'SELF_CHECK_FAILED: table permissions are too wide. Nothing was changed.';
  end if;
end $$;

commit;
