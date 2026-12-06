-- =====================================================================
-- Alfrzo Ilm migration 011_call_member_suspension.sql   *** NOT RUN ON PRODUCTION ***
-- Fixes the suspended-member gap of 009 (docs/CALLING_PLAN.md 11.1): a suspended group member could accept a session,
-- be rung, answer and receive a call_join result. Forward migration - 009 itself is not edited.
--   * new internal predicate public.call_participant_allowed(uuid): STABLE, SECURITY DEFINER, pinned search_path;
--     the one authorisation rule for a call participant (participant and host not suspended, booking / session rules,
--     STRICT deadline: at the deadline the call is no longer allowed). No client may execute it.
--   * call_join calls it in a SEPARATE statement after housekeeping, late join and reactivation (E0); all 009 checks
--     stay in place (answer first, capacity, ...)
--   * call_answer / group_session_respond: a suspended person cannot accept (declining stays possible)
--   * group_call_start: suspended members are not rung; call_incoming: shows nothing to a suspended person
--   * the five replaced functions keep signature, language, SECURITY DEFINER, search_path, volatility, owner and ACL
--     (checked at the end; any difference rolls everything back)
-- Requires 009 (not 010). Safe-run guard: refuses before 009 or a second time and changes nothing when it refuses.
-- Rollback (never automatic): supabase/rollback/011_revert_call_member_suspension.sql
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.call_join(uuid)') is null or to_regclass('public.calls') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '009_calls.sql';
  end if;
  if to_regprocedure('public.call_participant_allowed(uuid)') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '011_call_member_suspension.sql';
  end if;
end $$;

-- attributes, owner and permissions of the functions this migration replaces (compared at the end)
create temp table m011_before on commit drop as
  select p.oid, p.proname, p.prosecdef, p.provolatile, p.proisstrict, p.proparallel, p.proconfig, p.proowner, p.proacl::text as acl,
         p.prorettype, p.proargtypes::text as argtypes, coalesce(array_to_string(p.proargnames, ','), '') as argnames, p.prolang
    from pg_proc p where p.oid = any (array['public.call_answer(uuid, boolean)','public.group_session_respond(uuid, boolean)','public.group_call_start(uuid)','public.call_join(uuid)','public.call_incoming()']::regprocedure[]);

-- the shared authorisation predicate
create function public.call_participant_allowed(p_participant uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
      from public.call_participants p
      join public.calls c on c.id = p.call_id
      join public.profiles me on me.id = p.user_id and not me.suspended                 -- the participant, not auth.uid()
      left join public.consultations k on k.id = c.consultation_id
      left join public.group_sessions g on g.id = c.group_session_id
     where p.id = p_participant
       and p.status in ('ringing','joined')
       and c.status in ('ringing','active')
       and (
             (c.consultation_id is not null
              and p.user_id in (k.user_id, k.scholar_id)
              and now() < k.starts_at + make_interval(mins => k.duration_min + public.setting_int('calls.window_after_min'))  -- strict
              and public.consultation_callable(k, c.video))      -- status, start window, kind, payment, verified, nobody suspended
          or (c.group_session_id is not null
              and g.status = 'scheduled'
              and now() < g.starts_at + make_interval(mins => g.duration_min + public.setting_int('calls.window_after_min'))  -- strict
              and exists (select 1 from public.group_session_members m
                           where m.session_id = g.id and m.user_id = p.user_id and m.status = 'accepted')
              and exists (select 1 from public.profiles hp where hp.id = g.host_id and not hp.suspended))
           )
  );
$$;
revoke all on function public.call_participant_allowed(uuid) from public, anon, authenticated, service_role;

create or replace function public.call_answer(p_call uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.calls;
begin
  perform public.call_housekeeping();
  select * into c from public.calls where id = p_call for update;
  if not found or not exists (select 1 from public.call_participants where call_id = p_call and user_id = me and status = 'ringing') then
    return 'gone';                                         -- already missed, cancelled, ended or not mine
  end if;
  -- 011: a suspended person cannot take part in a call (declining stays possible)
  if p_accept and exists (select 1 from public.profiles where id = me and suspended) then return 'gone'; end if;
  if p_accept then
    update public.call_participants set status = 'joined', joined_at = now() where call_id = p_call and user_id = me;
    update public.calls set status = 'active', started_at = coalesce(started_at, now()) where id = p_call;
    return 'joined';
  end if;
  update public.call_participants set status = 'declined', left_at = now() where call_id = p_call and user_id = me;
  if c.consultation_id is not null then update public.calls set status = 'declined', ended_at = now() where id = p_call; end if;
  return 'declined';
end $$;

create or replace function public.group_session_respond(p_session uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.group_sessions;
begin
  select * into g from public.group_sessions where id = p_session;
  if not found or g.status <> 'scheduled' or now() > g.starts_at + make_interval(mins => g.duration_min) or g.host_id = auth.uid() then
    return 'gone';                                         -- cancelled, ended, over, unknown, or the host itself
  end if;
  -- 011: a suspended person cannot accept a session (declining stays possible)
  if coalesce(p_accept, false) and exists (select 1 from public.profiles where id = auth.uid() and suspended) then return 'gone'; end if;
  update public.group_session_members set status = case when coalesce(p_accept, false) then 'accepted' else 'declined' end, responded_at = now()
   where session_id = p_session and user_id = auth.uid() and status in ('invited','accepted','declined');   -- never 'removed'
  return case when not found then 'gone' when coalesce(p_accept, false) then 'accepted' else 'declined' end;
end $$;

create or replace function public.group_call_start(p_session uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare g public.group_sessions; cid uuid;
begin
  perform public.call_housekeeping();
  select * into g from public.group_sessions where id = p_session for update;
  if not found or g.host_id <> auth.uid() or g.status <> 'scheduled' or not public.group_host_ok()
     or now() not between g.starts_at - make_interval(mins => public.setting_int('calls.window_before_min')) and g.starts_at + make_interval(mins => g.duration_min) then
    raise exception 'CALL_NOT_ALLOWED' using errcode = 'P0001';
  end if;
  select id into cid from public.calls where group_session_id = p_session and status in ('ringing','active');
  if cid is not null then return cid; end if;                     -- one live call per session
  insert into public.calls (video, group_session_id, host_id, status, started_at) values (false, g.id, g.host_id, 'active', now()) returning id into cid;
  insert into public.call_participants (call_id, user_id, role, status, joined_at)
    select cid, m.user_id, case when m.user_id = g.host_id then 'host' else 'guest' end,
           case when m.user_id = g.host_id then 'joined' else 'ringing' end, case when m.user_id = g.host_id then now() end
      from public.group_session_members m join public.profiles pr on pr.id = m.user_id
     where m.session_id = g.id and m.status = 'accepted' and not pr.suspended;   -- 011: suspended members are not rung
  return cid;
end $$;

create or replace function public.call_join(p_call uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.calls; p public.call_participants; k public.consultations; n int;
begin
  perform public.call_housekeeping();
  select * into c from public.calls where id = p_call for update;
  select * into p from public.call_participants where call_id = p_call and user_id = me;
  -- a group member who accepted the session after its call started joins the running call (capacity checked below)
  if c.id is not null and p.id is null and c.group_session_id is not null and c.status in ('ringing','active')
     and exists (select 1 from public.group_session_members where session_id = c.group_session_id and user_id = me and status = 'accepted') then
    insert into public.call_participants (call_id, user_id, role, status) values (c.id, me, 'guest', 'ringing') returning * into p;
  end if;
  -- an accepted group member who declined the ring, missed it or left may (re)join while the call runs; 'removed' never
  if p.id is not null and c.group_session_id is not null and p.status in ('declined','missed','left') and c.status in ('ringing','active')
     and exists (select 1 from public.group_session_members where session_id = c.group_session_id and user_id = me and status = 'accepted') then
    update public.call_participants set status = 'ringing', left_at = null where id = p.id returning * into p;
  end if;
  if c.id is null or p.id is null or c.status not in ('ringing','active') or p.status not in ('joined','ringing') then
    raise exception 'CALL_NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p.status = 'ringing' and c.group_session_id is null then raise exception 'CALL_NOT_ALLOWED' using errcode = 'P0001'; end if;   -- answer first
  if c.consultation_id is not null then                       -- the booking must still allow the call (cancelled, refunded, expired...)
    select * into k from public.consultations where id = c.consultation_id;
    if not public.consultation_callable(k, c.video) then raise exception 'CALL_NOT_ALLOWED' using errcode = 'P0001'; end if;
  else
    if not exists (select 1 from public.group_session_members where session_id = c.group_session_id and user_id = me and status = 'accepted')
       or not exists (select 1 from public.group_sessions g join public.profiles hp on hp.id = g.host_id
                       where g.id = c.group_session_id and g.status = 'scheduled' and not hp.suspended) then
      raise exception 'CALL_NOT_ALLOWED' using errcode = 'P0001';
    end if;
    select count(*) into n from public.call_participants where call_id = p_call and status = 'joined';
    if p.status = 'ringing' and n >= (select least(capacity, public.setting_int('groups.max_capacity')) from public.group_sessions where id = c.group_session_id) then
      raise exception 'SESSION_FULL' using errcode = 'P0001';
    end if;
  end if;
  -- 011: the shared authorisation rule, in a SEPARATE statement after housekeeping, late join and reactivation
  -- (a STABLE function sees those earlier changes only from a later statement - E0, CALLING_PLAN 11.2)
  if not public.call_participant_allowed(p.id) then raise exception 'CALL_NOT_ALLOWED' using errcode = 'P0001'; end if;
  if p.status = 'ringing' then update public.call_participants set status = 'joined', joined_at = now() where id = p.id; end if;
  if c.status = 'ringing' and c.group_session_id is not null then update public.calls set status = 'active', started_at = now() where id = c.id; end if;
  -- the server turns this into a LiveKit token: this room only, short expiry, identity derived from the participant id
  -- (not the user id). camera_allowed: ONLY one-to-one calls of a video booking - never in a group (voice only).
  -- camera_on_start: the start state inside an allowed video call (setting calls.one_to_one_camera_on); never a permission.
  return jsonb_build_object('room', c.room_name, 'participant', p.id, 'video', c.video, 'host', p.role = 'host',
                            'group', c.group_session_id is not null,
                            'camera_allowed', c.video and c.group_session_id is null,
                            'camera_on_start', c.video and c.group_session_id is null and public.setting_bool('calls.one_to_one_camera_on'),
                            'name', coalesce(public.call_label(me), ''));
end $$;

create or replace function public.call_incoming() returns table (call_id uuid, video boolean, is_group boolean, caller_name text, title text, created_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.call_housekeeping();
  return query
    select c.id, c.video, c.group_session_id is not null, public.call_label(c.host_id), g.title, c.created_at
      from public.call_participants p join public.calls c on c.id = p.call_id left join public.group_sessions g on g.id = c.group_session_id
     where p.user_id = auth.uid() and p.status = 'ringing' and c.status in ('ringing','active')
       and not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.suspended)   -- 011
     order by c.created_at desc limit 5;
end $$;

-- self-check: everything kept, nothing a client can call newly; otherwise the whole migration is rolled back
do $$
declare bad text;
begin
  select string_agg(b.proname, ', ') into bad
    from m011_before b join pg_proc p on p.oid = b.oid
   where (p.prosecdef, p.provolatile, p.proisstrict, p.proparallel, p.proconfig, p.proowner, p.proacl::text, p.prorettype,
          p.proargtypes::text, coalesce(array_to_string(p.proargnames, ','), ''), p.prolang)
         is distinct from
         (b.prosecdef, b.provolatile, b.proisstrict, b.proparallel, b.proconfig, b.proowner, b.acl, b.prorettype,
          b.argtypes, b.argnames, b.prolang);
  if bad is not null or (select count(*) from m011_before) <> 5 then
    raise exception 'SELF_CHECK_FAILED: attributes, owner or permissions changed (%). Nothing was changed.', coalesce(bad, 'function missing');
  end if;
  if not exists (select 1 from pg_proc p where p.oid = 'public.call_participant_allowed(uuid)'::regprocedure
                  and p.provolatile = 's' and p.prosecdef and p.proconfig = array['search_path=public, pg_temp']
                  and p.proowner = (select relowner from pg_class where oid = 'public.calls'::regclass))
     or exists (select 1 from m011_before b where b.proowner <> (select relowner from pg_class where oid = 'public.calls'::regclass))
     or has_function_privilege('anon', 'public.call_participant_allowed(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.call_participant_allowed(uuid)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: predicate attributes, owner or permissions unexpected. Nothing was changed.';
  end if;
  if public.call_participant_allowed(gen_random_uuid()) then
    raise exception 'SELF_CHECK_FAILED: an unknown participant was allowed. Nothing was changed.';
  end if;
end $$;

commit;
