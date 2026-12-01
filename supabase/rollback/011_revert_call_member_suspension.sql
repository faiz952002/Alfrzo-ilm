-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 011_call_member_suspension.sql     *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- WARNING: this brings back the suspended-member gap of 009 (docs/CALLING_PLAN.md 11.1): a suspended group member
-- can again accept, be rung, answer and pass call_join.
-- Restores the exact 009 bodies of call_answer, group_session_respond, group_call_start, call_join, call_incoming
-- (attributes, owner and permissions stay as they are) and removes call_participant_allowed(uuid).
-- Guard: NOT_APPLIED if 011 is not present, ALREADY_REVERTED if it was reverted before (one audit_logs row marks a
-- revert), DEPENDENT_PRESENT while migration 012 (call_room_status) uses the predicate. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.call_participant_allowed(uuid)') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '011_call_member_suspension') then
      raise exception 'ALREADY_REVERTED: 011 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 011_call_member_suspension.sql is not applied on this project. Nothing was changed.';
  end if;
  if to_regprocedure('public.call_room_status(text[])') is not null then
    raise exception 'DEPENDENT_PRESENT: migration 012 (call_room_status) uses 011. Revert 012 first. Nothing was changed.';
  end if;
end $$;

create temp table r011_before on commit drop as
  select p.oid, p.proname, p.prosecdef, p.provolatile, p.proisstrict, p.proparallel, p.proconfig, p.proowner, p.proacl::text as acl
    from pg_proc p where p.oid = any (array['public.call_answer(uuid, boolean)','public.group_session_respond(uuid, boolean)','public.group_call_start(uuid)','public.call_join(uuid)','public.call_incoming()']::regprocedure[]);

-- exact bodies of migration 009
create or replace function public.call_answer(p_call uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); c public.calls;
begin
  perform public.call_housekeeping();
  select * into c from public.calls where id = p_call for update;
  if not found or not exists (select 1 from public.call_participants where call_id = p_call and user_id = me and status = 'ringing') then
    return 'gone';                                         -- already missed, cancelled, ended or not mine
  end if;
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
      from public.group_session_members m where m.session_id = g.id and m.status = 'accepted';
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
     order by c.created_at desc limit 5;
end $$;

drop function public.call_participant_allowed(uuid);
insert into public.audit_logs (actor_id, action, target, meta)
  values (null, 'migration_reverted', '011_call_member_suspension', jsonb_build_object('restored', 'call functions from 009'));

-- md5 of each restored source must equal migration 009 (values measured on a database built with 001-009)
do $$
declare bad text;
begin
  select string_agg(x.f, ', ') into bad from (values
      ('public.call_answer(uuid, boolean)', '948eee2682e8c239d9a078e6926d2a79'),
      ('public.group_session_respond(uuid, boolean)', 'c690187c883f94a5420952ed2937bc60'),
      ('public.group_call_start(uuid)', 'dacd7fb80437d6e62168130fd0036b5a'),
      ('public.call_join(uuid)', '0fbf3cf93757db6cb0b679ebcf68b518'),
      ('public.call_incoming()', 'ffaad5254fd1f0452b70d958c568312e')) x(f, want)
   where (select md5(prosrc) from pg_proc where oid = x.f::regprocedure) is distinct from x.want;
  if bad is not null then raise exception 'REVERT_CHECK_FAILED: not the 009 body: %. Nothing was changed.', bad; end if;
  select string_agg(b.proname, ', ') into bad from r011_before b join pg_proc p on p.oid = b.oid
   where (p.prosecdef, p.provolatile, p.proisstrict, p.proparallel, p.proconfig, p.proowner, p.proacl::text)
         is distinct from (b.prosecdef, b.provolatile, b.proisstrict, b.proparallel, b.proconfig, b.proowner, b.acl);
  if bad is not null or to_regprocedure('public.call_participant_allowed(uuid)') is not null then
    raise exception 'REVERT_CHECK_FAILED: attributes changed or predicate still present (%). Nothing was changed.', coalesce(bad, '-');
  end if;
end $$;

commit;
