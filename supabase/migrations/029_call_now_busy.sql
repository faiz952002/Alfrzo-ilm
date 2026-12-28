-- =====================================================================
-- Alfrzo Ilm migration 029: a scholar is "in another consultation" only while that is really so
-- Requires 028. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- The mistake: when a scholar accepts a "call now" request (019), a consultation of the full length of the service is made
-- (for example 60 minutes). When the call was over after one minute - or never came about - the scholar still counted as
-- busy for the rest of the hour, and everybody was told "The scholar is in another consultation".
-- What changes (only functions, one new empty column; no row is changed, nothing is removed):
--   * call_request_busy: a FREE "call now" consultation keeps the scholar busy only until its call is over, or for
--     2 minutes when no call was started. A call that rings or runs right now always counts. Booked times and paid
--     consultations count for their whole length, as before. A payment that never came counts for 15 minutes (as in 006).
--   * call_participants.seen_at: while a call is open, the app asks for its state every 3 seconds; the time is kept (at most
--     every 20 seconds). A one-to-one call where nobody was seen for 3 minutes (battery empty, app closed) is ended by
--     call_housekeeping, so it no longer blocks both people until the end of the booking.
-- Payments, bookings of slots, who may call whom and all permissions are NOT changed.
-- Rollback (never automatic): supabase/rollback/029_revert_call_now_busy.sql
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.library_reads') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '028_library.sql';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.call_participants'::regclass and attname = 'seen_at' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '029_call_now_busy.sql';
  end if;
end $$;

-- owner, attributes and permissions of the functions this migration replaces (compared at the end)
create temp table m029_before on commit drop as
  select p.oid, p.prosecdef, p.provolatile, p.proconfig, p.proowner, p.proacl::text as acl, p.prorettype
    from pg_proc p where p.oid = any (array['public.call_request_busy(uuid, int)','public.call_state(uuid)','public.call_housekeeping()']::regprocedure[]);

alter table public.call_participants add column seen_at timestamptz;

-- is the scholar taken for the next p_min minutes?
create or replace function public.call_request_busy(p_scholar uuid, p_min int) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (   -- a call that rings or runs now (any kind)
           select 1 from public.call_participants p join public.calls c on c.id = p.call_id
            where p.user_id = p_scholar and p.status in ('ringing','joined')
              and ((c.status = 'ringing' and c.created_at > now() - make_interval(secs => public.setting_int('calls.ring_timeout_seconds')))
                or (c.status = 'active' and exists (select 1 from public.call_participants s where s.call_id = c.id and s.status = 'joined'
                                                       and coalesce(s.seen_at, s.joined_at, s.invited_at) > now() - interval '3 minutes'))))
      or exists (   -- a booking that overlaps now .. now + p_min
           select 1 from public.consultations k
            where k.scholar_id = p_scholar
              and (k.status = 'confirmed' or (k.status = 'pending_payment' and k.created_at > now() - interval '15 minutes'))
              and k.starts_at < now() + make_interval(mins => p_min)
              and now() < k.starts_at + make_interval(mins => k.duration_min)
              and not (k.price_paise = 0 and k.slot_id is null   -- except a free "call now" whose call is over or never came
                       and exists (select 1 from public.call_requests r where r.consultation_id = k.id
                                    and (r.responded_at < now() - interval '2 minutes'
                                         or exists (select 1 from public.calls o where o.consultation_id = k.id)))));
$$;

-- as in 009, and: remember that this person's app is still in the call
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
    'i_am_host', c.host_id = auth.uid(),
    'people', (select jsonb_agg(jsonb_build_object('id', p.id, 'me', p.user_id = auth.uid(), 'host', p.role = 'host', 'status', p.status,
                                                   'name', public.call_label(p.user_id)) order by p.role, p.invited_at)
                 from public.call_participants p where p.call_id = p_call));
end $$;

-- as in 009, and: a one-to-one call where nobody was seen for 3 minutes is over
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
end $$;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_029_applied', '029_call_now_busy', '{}'::jsonb);

do $$
begin
  if (select count(*) from m029_before) <> 3 or exists (
       select 1 from m029_before b join pg_proc p on p.oid = b.oid
        where (p.prosecdef, p.provolatile, p.proowner, p.prorettype) is distinct from (b.prosecdef, b.provolatile, b.proowner, b.prorettype)
           or p.proconfig is distinct from b.proconfig or p.proacl::text is distinct from b.acl) then
    raise exception 'SELF_CHECK_FAILED: attributes or permissions of a replaced function changed. Nothing was changed.';
  end if;
  if has_function_privilege('authenticated', 'public.call_request_busy(uuid, int)', 'execute')
     or has_function_privilege('authenticated', 'public.call_housekeeping()', 'execute')
     or has_table_privilege('authenticated', 'public.call_participants', 'select') or has_table_privilege('anon', 'public.call_participants', 'select') then
    raise exception 'SELF_CHECK_FAILED: permissions are not as expected. Nothing was changed.';
  end if;
end $$;

commit;
