-- =====================================================================
-- Alfrzo Ilm migration 012_call_room_status.sql        *** NOT RUN ON PRODUCTION ***
-- One read-only status function for the server's LiveKit room reconciler (docs/CALLING_PLAN.md 4.8 / 11):
--   public.call_room_status(p_rooms text[]) -> one row per requested room name:
--     room                  the requested name
--     known                 a call with this room name exists
--     live                  the call is ringing / active, its booking or session still allows it, and its deadline
--                           (start + duration + calls.window_after_min) has not been reached (STRICT, like 011)
--     seconds_remaining     seconds until that deadline (database clock), 0 when not live, NULL when unknown
--     allowed_participants  ids of the participants who are joined AND pass public.call_participant_allowed (011)
--   Nothing else: no names, user ids, e-mail addresses or booking details.
--   * read-only (STABLE, no writes, does not run housekeeping); unknown rooms are reported as known = false, never as
--     "may be deleted"; every name must match ^c_[0-9a-f]{32}$; at most 200 names per call
--   * SECURITY DEFINER, search_path pinned, row_security = off; owned by the owner of the call tables;
--     EXECUTE only for service_role (the server), never anon / authenticated / public.
--     Any other owner or permission makes the self-check at the end fail and rolls everything back.
-- Requires 011. Safe-run guard: refuses before 011 or a second time and changes nothing when it refuses.
-- Rollback (never automatic): supabase/rollback/012_revert_call_room_status.sql
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.call_participant_allowed(uuid)') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '011_call_member_suspension.sql';
  end if;
  if to_regprocedure('public.call_room_status(text[])') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '012_call_room_status.sql';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'MISSING_ROLE: the role service_role does not exist. Nothing was changed.';
  end if;
end $$;

create function public.call_room_status(p_rooms text[])
returns table (room text, known boolean, live boolean, seconds_remaining integer, allowed_participants uuid[])
language plpgsql stable security definer set search_path = public, pg_temp set row_security = off as $$
begin
  if p_rooms is null or cardinality(p_rooms) = 0 or cardinality(p_rooms) > 200 then
    raise exception 'BAD_REQUEST: between 1 and 200 room names' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_rooms) r(name) where r.name is null or r.name !~ '^c_[0-9a-f]{32}$') then
    raise exception 'BAD_REQUEST: invalid room name' using errcode = 'P0001';
  end if;
  return query
    with req as (select distinct r.name from unnest(p_rooms) r(name)),
    st as (
      select q.name, c.id as call_id,
             case when c.group_session_id is not null
                  then g.starts_at + make_interval(mins => g.duration_min + public.setting_int('calls.window_after_min'))
                  else k.starts_at + make_interval(mins => k.duration_min + public.setting_int('calls.window_after_min')) end as deadline,
             coalesce(c.status in ('ringing','active')
                      and case when c.group_session_id is not null then g.status = 'scheduled' else k.status = 'confirmed' end, false) as ok_state
        from req q
        left join public.calls c on c.room_name = q.name
        left join public.consultations k on k.id = c.consultation_id
        left join public.group_sessions g on g.id = c.group_session_id
    )
    select st.name,
           st.call_id is not null,
           coalesce(st.ok_state and now() < st.deadline, false),
           case when st.call_id is null then null
                when st.ok_state and now() < st.deadline then greatest(0, floor(extract(epoch from st.deadline - now())))::integer
                else 0 end,
           case when st.call_id is not null and st.ok_state and now() < st.deadline
                then array(select p.id from public.call_participants p
                            where p.call_id = st.call_id and p.status = 'joined' and public.call_participant_allowed(p.id)
                            order by p.id)
                else array[]::uuid[] end
      from st
     order by st.name;
end $$;

revoke all on function public.call_room_status(text[]) from public, anon, authenticated;
grant execute on function public.call_room_status(text[]) to service_role;

-- self-check: owner, attributes and permissions exactly as intended; otherwise everything is rolled back
do $$
begin
  if not exists (select 1 from pg_proc p where p.oid = 'public.call_room_status(text[])'::regprocedure
                  and p.prosecdef and p.provolatile = 's'
                  and p.proconfig @> array['search_path=public, pg_temp', 'row_security=off'] and cardinality(p.proconfig) = 2
                  and p.proowner = (select relowner from pg_class where oid = 'public.calls'::regclass)
                  and p.proowner = (select proowner from pg_proc where oid = 'public.call_participant_allowed(uuid)'::regprocedure)) then
    raise exception 'SELF_CHECK_FAILED: owner or attributes of call_room_status are unexpected. Nothing was changed.';
  end if;
  if has_function_privilege('anon', 'public.call_room_status(text[])', 'execute')
     or has_function_privilege('authenticated', 'public.call_room_status(text[])', 'execute')
     or not has_function_privilege('service_role', 'public.call_room_status(text[])', 'execute')
     or exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                 where p.oid = 'public.call_room_status(text[])'::regprocedure and a.privilege_type = 'EXECUTE'
                   and a.grantee not in (p.proowner, (select oid from pg_roles where rolname = 'service_role'))) then
    raise exception 'SELF_CHECK_FAILED: execute permission of call_room_status is not service_role only. Nothing was changed.';
  end if;
  if (select count(*) from public.call_room_status(array['c_00000000000000000000000000000000']) s where not s.known) <> 1 then
    raise exception 'SELF_CHECK_FAILED: an unknown room was not reported as unknown. Nothing was changed.';
  end if;
end $$;

commit;
