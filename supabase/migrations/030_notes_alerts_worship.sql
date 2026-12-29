-- =====================================================================
-- Alfrzo Ilm migration 030: notes after a call, "tell me when the scholar is free", prayer and fasting record
-- Requires 029. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * consultation_notes: the scholar's written note for one consultation (at most 2000 characters; no phone, e-mail or
--     links). Only the two people of that consultation read it; it is written only through consultation_note_save.
--     The member gets one notification when the first note is there.
--   * scholar_free_alerts: a member asks to be told once when a scholar can take a call (at most 10 open wishes, each for
--     24 hours). When the scholar is available and not busy, one notification is made and the wish is gone. Checked by
--     call_housekeeping, which runs whenever somebody's app asks for calls.
--   * worship_days / worship_owed: a member's own record of the five prayers and the fast of a day, and how many missed
--     ones are still to be made up. Kept with the account (newest change of each day wins). Nobody else can read it, not
--     even admins.
--   * call_state also tells the two people which consultation the call belongs to (so that the app can open its chat).
-- Payments, bookings, who may call whom and all existing permissions are NOT changed. No existing row is changed.
-- Rollback (never automatic): supabase/rollback/030_revert_notes_alerts_worship.sql
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = to_regclass('public.call_participants') and attname = 'seen_at' and not attisdropped) then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '029_call_now_busy.sql';
  end if;
  if to_regclass('public.consultation_notes') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '030_notes_alerts_worship.sql';
  end if;
end $$;

-- owner, attributes and permissions of the functions this migration replaces (compared at the end)
create temp table m030_before on commit drop as
  select p.oid, p.prosecdef, p.provolatile, p.proconfig, p.proowner, p.proacl::text as acl, p.prorettype
    from pg_proc p where p.oid = any (array['public.call_state(uuid)','public.call_housekeeping()']::regprocedure[]);

-- ---------------------------------------------------------------------
-- the scholar's note after a consultation
-- ---------------------------------------------------------------------
create table public.consultation_notes (
  consultation_id uuid primary key references public.consultations(id) on delete cascade,
  scholar_id uuid not null references public.scholars(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index consultation_notes_user_idx on public.consultation_notes (user_id);
create index consultation_notes_scholar_idx on public.consultation_notes (scholar_id);
alter table public.consultation_notes enable row level security;
create policy consultation_notes_select on public.consultation_notes for select to authenticated using (user_id = auth.uid() or scholar_id = auth.uid());
revoke all on public.consultation_notes from public, anon, authenticated;
grant select on public.consultation_notes to authenticated;

-- the scholar of the consultation writes, changes or (empty text) removes the note; returns 'saved' or 'removed'
create function public.consultation_note_save(p_consultation uuid, p_body text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); k public.consultations; b text := trim(coalesce(p_body, '')); first boolean;
begin
  if me is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  select * into k from public.consultations where id = p_consultation for update;
  if not found or k.scholar_id <> me or not public.is_scholar() then raise exception 'NOT_ALLOWED: only the scholar of this consultation writes its note' using errcode = '42501'; end if;
  if k.status not in ('confirmed','completed') or k.starts_at > now() + interval '10 minutes' then raise exception 'NOT_STARTED: a note can be written once the consultation has begun' using errcode = 'P0001'; end if;
  if b = '' then delete from public.consultation_notes where consultation_id = k.id; return 'removed'; end if;
  if char_length(b) > 2000 then raise exception 'TOO_LONG' using errcode = '22001'; end if;
  if public.contains_contact_info(b) then raise exception 'CONTACT_INFO: do not include phone, email or links' using errcode = 'P0001'; end if;
  first := not exists (select 1 from public.consultation_notes where consultation_id = k.id);
  insert into public.consultation_notes (consultation_id, scholar_id, user_id, body) values (k.id, k.scholar_id, k.user_id, b)
    on conflict (consultation_id) do update set body = excluded.body, updated_at = now();
  if first and not exists (select 1 from public.notifications where user_id = k.user_id and type = 'consult' and data->>'msg' = 'note' and data->>'id' = k.id::text) then
    insert into public.notifications (user_id, type, data, link)
      values (k.user_id, 'consult', jsonb_build_object('msg', 'note', 'id', k.id, 'kind', k.kind), '/consultations');
  end if;
  return 'saved';
end $$;

-- ---------------------------------------------------------------------
-- "tell me when the scholar is free"
-- ---------------------------------------------------------------------
create table public.scholar_free_alerts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  scholar_id uuid not null references public.scholars(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, scholar_id)
);
create index scholar_free_alerts_scholar_idx on public.scholar_free_alerts (scholar_id);
alter table public.scholar_free_alerts enable row level security;
create policy scholar_free_alerts_select on public.scholar_free_alerts for select to authenticated using (user_id = auth.uid());
revoke all on public.scholar_free_alerts from public, anon, authenticated;
grant select on public.scholar_free_alerts to authenticated;

create function public.free_alert_set(p_scholar uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if not coalesce(p_on, false) then delete from public.scholar_free_alerts where user_id = me and scholar_id = p_scholar; return false; end if;
  if p_scholar = me then raise exception 'CANNOT_BOOK_SELF' using errcode = 'P0001'; end if;
  if exists (select 1 from public.profiles where id = me and suspended) then raise exception 'SUSPENDED: this account is suspended' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.scholars s join public.profiles p on p.id = s.id where s.id = p_scholar and s.verified and not p.suspended) then
    raise exception 'SCHOLAR_UNAVAILABLE' using errcode = 'P0001';
  end if;
  delete from public.scholar_free_alerts where user_id = me and created_at < now() - interval '24 hours';
  if (select count(*) from public.scholar_free_alerts where user_id = me and scholar_id <> p_scholar) >= 10 then
    raise exception 'RATE_LIMIT: too many alerts' using errcode = 'P0001';
  end if;
  insert into public.scholar_free_alerts (user_id, scholar_id) values (me, p_scholar) on conflict (user_id, scholar_id) do update set created_at = now();
  return true;
end $$;

-- one notification for each wish whose scholar can take a call now; old wishes are removed
create function public.free_alerts_run() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not exists (select 1 from public.scholar_free_alerts) then return 0; end if;
  delete from public.scholar_free_alerts where created_at < now() - interval '24 hours';
  with free as (
    select s.id from public.scholars s join public.profiles p on p.id = s.id
     where s.id in (select scholar_id from public.scholar_free_alerts) and s.verified and not p.suspended
       and s.available_now and s.available_since > now() - interval '12 hours'
       and exists (select 1 from public.scholar_services v where v.scholar_id = s.id and v.active and v.kind in ('audio','video'))
       and not exists (select 1 from public.call_requests q where q.scholar_id = s.id and q.status = 'pending' and q.expires_at > now())
       -- "not now": after a request was declined or left unanswered they are left alone for 10 minutes (or until they switch on again)
       and not exists (select 1 from public.call_requests q where q.scholar_id = s.id and q.status in ('declined','expired')
                         and coalesce(q.responded_at, q.expires_at) > greatest(now() - interval '10 minutes', s.available_since))
       and not public.call_request_busy(s.id, 15)
  ), gone as (
    delete from public.scholar_free_alerts a using free f where a.scholar_id = f.id returning a.user_id, a.scholar_id
  )
  insert into public.notifications (user_id, type, data, link)
    select g.user_id, 'call', jsonb_build_object('msg', 'scholar_free', 'name', public.call_label(g.scholar_id)), '/scholar/' || g.scholar_id from gone g;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- prayers and fasts
-- ---------------------------------------------------------------------
create table public.worship_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  -- fajr dhuhr asr maghrib isha: p prayed, m missed, x excused, - nothing noted; then the fast: f kept, m missed, x excused, -
  marks text not null check (marks ~ '^[pmx-]{5}[fmx-]$'),
  changed_at timestamptz not null,
  primary key (user_id, day)
);
create table public.worship_owed (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  counts int[] not null check (cardinality(counts) = 7 and 0 <= all (counts) and 50000 >= all (counts)),   -- fajr dhuhr asr maghrib isha witr fast
  changed_at timestamptz not null
);
alter table public.worship_days enable row level security;
alter table public.worship_owed enable row level security;
create policy worship_days_select on public.worship_days for select to authenticated using (user_id = auth.uid());
create policy worship_days_delete on public.worship_days for delete to authenticated using (user_id = auth.uid());
create policy worship_owed_select on public.worship_owed for select to authenticated using (user_id = auth.uid());
create policy worship_owed_delete on public.worship_owed for delete to authenticated using (user_id = auth.uid());
revoke all on public.worship_days, public.worship_owed from public, anon, authenticated;
grant select, delete on public.worship_days, public.worship_owed to authenticated;

-- a member's device sends what changed and gets back the account's record of the last 400 days
--   p: {"days": {"2026-12-29": ["pppm--", 1765000000000]}, "owed": {"c": [0,0,0,0,0,0,0], "t": 1765000000000}}   (t: ms; both optional)
create function public.worship_sync(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); d jsonb; o jsonb;
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) = 'null' then p := '{}'::jsonb; end if;
  if jsonb_typeof(p) <> 'object' or exists (select 1 from jsonb_object_keys(p) x where x not in ('days', 'owed')) then raise exception 'BAD_DATA' using errcode = '22023'; end if;
  d := p->'days'; o := p->'owed';
  if d is not null and jsonb_typeof(d) <> 'null' then
    if jsonb_typeof(d) <> 'object' or (select count(*) from jsonb_object_keys(d)) > 400 then raise exception 'BAD_DAYS' using errcode = '22023'; end if;
    if exists (select 1 from jsonb_each(d) e where e.key !~ '^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' or jsonb_typeof(e.value) is distinct from 'array'
                 or jsonb_typeof(e.value->0) is distinct from 'string' or (e.value->>0) !~ '^[pmx-]{5}[fmx-]$'
                 or jsonb_typeof(e.value->1) is distinct from 'number') then raise exception 'BAD_DAYS' using errcode = '22023'; end if;
    if exists (select 1 from jsonb_each(d) e where (e.value->>1)::numeric not between 0 and 32503680000000) then raise exception 'BAD_TIME' using errcode = '22023'; end if;
    insert into public.worship_days (user_id, day, marks, changed_at)
      select me, e.key::date, e.value->>0, least(to_timestamp((e.value->>1)::numeric / 1000.0), now()) from jsonb_each(d) e
       where e.key::date between current_date - 800 and current_date + 1
      on conflict (user_id, day) do update set marks = excluded.marks, changed_at = excluded.changed_at where excluded.changed_at > worship_days.changed_at;
  end if;
  if o is not null and jsonb_typeof(o) <> 'null' then
    if jsonb_typeof(o) is distinct from 'object' or jsonb_typeof(o->'c') is distinct from 'array' or jsonb_typeof(o->'t') is distinct from 'number' or jsonb_array_length(o->'c') <> 7 then
      raise exception 'BAD_OWED' using errcode = '22023'; end if;
    if exists (select 1 from jsonb_array_elements(o->'c') e where jsonb_typeof(e) <> 'number' or e::text !~ '^[0-9]{1,5}$' or e::text::numeric > 50000) then raise exception 'BAD_OWED' using errcode = '22023'; end if;
    if (o->>'t')::numeric not between 0 and 32503680000000 then raise exception 'BAD_TIME' using errcode = '22023'; end if;
    insert into public.worship_owed (user_id, counts, changed_at)
      values (me, array(select e.v::text::int from jsonb_array_elements(o->'c') with ordinality e(v, n) order by e.n), least(to_timestamp((o->>'t')::numeric / 1000.0), now()))
      on conflict (user_id) do update set counts = excluded.counts, changed_at = excluded.changed_at where excluded.changed_at > worship_owed.changed_at;
  end if;
  return jsonb_build_object(
    'days', coalesce((select jsonb_object_agg(to_char(w.day, 'YYYY-MM-DD'), jsonb_build_array(w.marks, floor(extract(epoch from w.changed_at) * 1000)::bigint))
                        from public.worship_days w where w.user_id = me and w.day > current_date - 400), '{}'::jsonb),
    'owed', (select jsonb_build_object('c', to_jsonb(w.counts), 't', floor(extract(epoch from w.changed_at) * 1000)::bigint) from public.worship_owed w where w.user_id = me));
end $$;

-- ---------------------------------------------------------------------
-- calls: as in 029, and the consultation of the call / the wishes above
-- ---------------------------------------------------------------------
create or replace function public.call_state(p_call uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.calls;
begin
  select * into c from public.calls where id = p_call;
  if not found or not exists (select 1 from public.call_participants where call_id = p_call and user_id = auth.uid()) then return null; end if;
  if c.status in ('ringing','active') then
    update public.call_participants set seen_at = now()
     where call_id = p_call and user_id = auth.uid() and status = 'joined' and (seen_at is null or seen_at < now() - interval '20 seconds');
  end if;
  return jsonb_build_object('status', c.status, 'video', c.video, 'group', c.group_session_id is not null, 'started_at', c.started_at,
    'i_am_host', c.host_id = auth.uid(), 'consultation_id', c.consultation_id,
    'people', (select jsonb_agg(jsonb_build_object('id', p.id, 'me', p.user_id = auth.uid(), 'host', p.role = 'host', 'status', p.status,
                                                   'name', public.call_label(p.user_id)) order by p.role, p.invited_at)
                 from public.call_participants p where p.call_id = p_call));
end $$;

create or replace function public.call_housekeeping() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in
    update public.call_participants p set status = 'missed'
      from public.calls c
     where c.id = p.call_id and p.status = 'ringing' and p.role = 'guest' and c.created_at < now() - make_interval(secs => public.setting_int('calls.ring_timeout_seconds'))
     returning p.user_id, c.id, c.video, c.group_session_id
  loop
    insert into public.notifications (user_id, type, data, link)
      values (r.user_id, 'call', jsonb_build_object('msg', 'missed', 'video', r.video, 'group', r.group_session_id is not null), '/calls');
  end loop;
  update public.calls c set status = 'missed', ended_at = now()
   where c.status = 'ringing' and c.created_at < now() - make_interval(secs => public.setting_int('calls.ring_timeout_seconds'))
     and not exists (select 1 from public.call_participants p where p.call_id = c.id and p.role = 'guest' and p.status = 'joined');
  update public.calls c set status = 'ended', ended_at = now()
   where c.status in ('ringing','active') and (
         (c.consultation_id is not null and not exists (select 1 from public.consultations k where k.id = c.consultation_id
            and now() < k.starts_at + make_interval(mins => k.duration_min + public.setting_int('calls.window_after_min')) and k.status = 'confirmed'))
      or (c.group_session_id is not null and not exists (select 1 from public.group_sessions g where g.id = c.group_session_id
            and g.status = 'scheduled' and now() < g.starts_at + make_interval(mins => g.duration_min + public.setting_int('calls.window_after_min')))));
  update public.calls c set status = 'ended', ended_at = now()
   where c.status = 'active' and c.consultation_id is not null
     and not exists (select 1 from public.call_participants p where p.call_id = c.id and p.status = 'joined'
                       and coalesce(p.seen_at, p.joined_at, p.invited_at) > now() - interval '3 minutes');
  update public.call_participants p set status = 'left', left_at = coalesce(left_at, now())
    from public.calls c where c.id = p.call_id and c.status in ('ended','missed','declined','cancelled') and p.status in ('ringing','joined');
  perform public.free_alerts_run();   -- 030: a scholar became free
end $$;

revoke all on function public.consultation_note_save(uuid, text), public.free_alert_set(uuid, boolean), public.free_alerts_run(), public.worship_sync(jsonb) from public, anon, authenticated;
grant execute on function public.consultation_note_save(uuid, text), public.free_alert_set(uuid, boolean), public.worship_sync(jsonb) to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_030_applied', '030_notes_alerts_worship', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
declare x text;
begin
  if (select count(*) from m030_before) <> 2 or exists (
       select 1 from m030_before b join pg_proc p on p.oid = b.oid
        where (p.prosecdef, p.provolatile, p.proowner, p.prorettype) is distinct from (b.prosecdef, b.provolatile, b.proowner, b.prorettype)
           or p.proconfig is distinct from b.proconfig or p.proacl::text is distinct from b.acl) then
    raise exception 'SELF_CHECK_FAILED: attributes or permissions of a replaced function changed. Nothing was changed.';
  end if;
  foreach x in array array['consultation_notes','scholar_free_alerts','worship_days','worship_owed'] loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || x)::regclass) or has_table_privilege('anon', 'public.' || x, 'select')
       or has_table_privilege('authenticated', 'public.' || x, 'insert') or has_table_privilege('authenticated', 'public.' || x, 'update') then
      raise exception 'SELF_CHECK_FAILED: permissions of % are wider than planned. Nothing was changed.', x;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.worship_sync(jsonb)', 'execute') or has_function_privilege('anon', 'public.consultation_note_save(uuid, text)', 'execute')
     or has_function_privilege('anon', 'public.free_alert_set(uuid, boolean)', 'execute') or has_function_privilege('authenticated', 'public.free_alerts_run()', 'execute') then
    raise exception 'SELF_CHECK_FAILED: function permissions are wider than planned. Nothing was changed.';
  end if;
end $$;

commit;
