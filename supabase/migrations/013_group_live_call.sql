-- =====================================================================
-- Alfrzo Ilm migration 013_group_live_call.sql          *** NOT RUN ON PRODUCTION ***
-- Fixes the late-accept gap of 009 (docs/CALLING_PLAN.md 12.2): a member who accepts a group session AFTER the host
-- started its call could not find that call. call_join (009/011) already lets an accepted member join a running call
-- (it adds the participant row, checks capacity, the strict deadline and the shared predicate), but the call id was
-- visible only through call_history, which lists calls the person already has a participant row for - a late
-- acceptor has none, and was never rung.
--   * public.group_session_list gets ONE new last column: live_call_id uuid
--       the id of the session's ringing / active call, read from public.calls (the only source of call state);
--       NULL unless the session is still scheduled, the viewer is its host or an ACCEPTED member (never invited,
--       declined or removed), and neither the viewer nor the host is suspended
--   * only the call id is shown - never the room name; joining still goes only through call_join (unchanged), so
--     capacity, suspension, strict deadline and removal rules stay exactly as they are
--   * the existing columns, their order, the view's owner and its permissions (SELECT for authenticated only) are kept
--     (checked at the end; any difference rolls everything back)
-- Requires 011 (not 012). Safe-run guard: refuses before 011 or a second time and changes nothing when it refuses.
-- Rollback (never automatic): supabase/rollback/013_revert_group_live_call.sql
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.call_participant_allowed(uuid)') is null or to_regclass('public.group_session_list') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '011_call_member_suspension.sql';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '013_group_live_call.sql';
  end if;
end $$;

-- owner, permissions and columns before (compared at the end)
create temp table m013_before on commit drop as
  select c.relowner, c.relacl::text as acl, coalesce(array_to_string(c.reloptions, ','), '') as opts,
         array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped order by a.attnum) as cols
    from pg_class c where c.oid = 'public.group_session_list'::regclass;

-- the 009 view, unchanged, plus live_call_id as the last column
create or replace view public.group_session_list as
select g.id, g.title, g.starts_at, g.duration_min, g.capacity, g.status, (g.host_id = auth.uid()) as i_am_host,
       case when hs.id is not null then hp.display_name when hp.default_anonymous then null else hp.display_name end as host_name,
       m.status as my_status,
       (select count(*) from public.group_session_members x where x.session_id = g.id and x.status = 'accepted')::int as accepted_count,
       -- 013: the running call of this session, for the host and accepted members only (call_join decides the rest)
       (select c.id from public.calls c
         where c.group_session_id = g.id and c.status in ('ringing','active')
           and g.status = 'scheduled'
           and (g.host_id = auth.uid() or m.status = 'accepted')
           and not exists (select 1 from public.profiles sp where sp.id in (auth.uid(), g.host_id) and sp.suspended)
         order by c.created_at desc limit 1) as live_call_id
  from public.group_sessions g
  join public.group_session_members m on m.session_id = g.id and m.user_id = auth.uid()
  join public.profiles hp on hp.id = g.host_id
  left join public.scholars hs on hs.id = g.host_id;

-- self-check: same owner, permissions and options; the old columns unchanged and in order; one new uuid column
do $$
declare b m013_before; nowcols text[];
begin
  select * into b from m013_before;
  select array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = 'public.group_session_list'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum) into nowcols;
  if nowcols <> b.cols || array['live_call_id:uuid'] then
    raise exception 'SELF_CHECK_FAILED: group_session_list columns are not the old ones plus live_call_id. Nothing was changed.';
  end if;
  if (select relowner from pg_class where oid = 'public.group_session_list'::regclass) <> b.relowner
     or (select relacl::text from pg_class where oid = 'public.group_session_list'::regclass) is distinct from b.acl
     or (select coalesce(array_to_string(reloptions, ','), '') from pg_class where oid = 'public.group_session_list'::regclass) <> b.opts then
    raise exception 'SELF_CHECK_FAILED: owner, permissions or options of group_session_list changed. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.group_session_list', 'select')
     or not has_table_privilege('authenticated', 'public.group_session_list', 'select')
     or has_table_privilege('authenticated', 'public.group_session_list', 'insert,update,delete') then
    raise exception 'SELF_CHECK_FAILED: group_session_list permissions are not SELECT for authenticated only. Nothing was changed.';
  end if;
end $$;

commit;
