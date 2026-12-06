-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 013_group_live_call.sql      *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Restores public.group_session_list exactly as migration 009 created it (without live_call_id). This REINTRODUCES
-- the late-accept gap: a member who accepts after the call started cannot find it in the app again. The app keeps
-- working (the browser falls back to call_history). Nothing else is changed; 011 / 012 stay in place.
-- A view column cannot be removed with CREATE OR REPLACE, so the view is dropped and created again; its owner and
-- permissions are restored and checked (owner = owner of the call tables, SELECT for authenticated only).
-- Guard: NOT_APPLIED if 013 is not present, ALREADY_REVERTED if it was reverted before (one audit_logs row marks a
-- revert), DEPENDENT_PRESENT if another view depends on group_session_list. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.group_session_list') is null
     or not exists (select 1 from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id' and not attisdropped) then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '013_group_live_call') then
      raise exception 'ALREADY_REVERTED: 013 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 013_group_live_call.sql is not applied on this project. Nothing was changed.';
  end if;
  if exists (select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
              where d.refobjid = 'public.group_session_list'::regclass and r.ev_class <> 'public.group_session_list'::regclass) then
    raise exception 'DEPENDENT_PRESENT: another view depends on group_session_list. Nothing was changed.';
  end if;
end $$;

create temp table r013_owner on commit drop as
  select pg_get_userbyid(relowner) as owner from pg_class where oid = 'public.calls'::regclass;

drop view public.group_session_list;
-- exactly the 009 definition
create view public.group_session_list as
select g.id, g.title, g.starts_at, g.duration_min, g.capacity, g.status, (g.host_id = auth.uid()) as i_am_host,
       case when hs.id is not null then hp.display_name when hp.default_anonymous then null else hp.display_name end as host_name,
       m.status as my_status,
       (select count(*) from public.group_session_members x where x.session_id = g.id and x.status = 'accepted')::int as accepted_count
  from public.group_sessions g
  join public.group_session_members m on m.session_id = g.id and m.user_id = auth.uid()
  join public.profiles hp on hp.id = g.host_id
  left join public.scholars hs on hs.id = g.host_id;
do $$ begin execute format('alter view public.group_session_list owner to %I', (select owner from r013_owner)); end $$;
revoke all on public.group_session_list from public, anon, authenticated;
grant select on public.group_session_list to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
  values (null, 'migration_reverted', '013_group_live_call', jsonb_build_object('removed', 'group_session_list.live_call_id'));

do $$
begin
  if exists (select 1 from pg_attribute where attrelid = 'public.group_session_list'::regclass and attname = 'live_call_id' and not attisdropped)
     or (select count(*) from pg_attribute where attrelid = 'public.group_session_list'::regclass and attnum > 0 and not attisdropped) <> 10
     or (select relowner from pg_class where oid = 'public.group_session_list'::regclass) <> (select relowner from pg_class where oid = 'public.calls'::regclass)
     or has_table_privilege('anon', 'public.group_session_list', 'select')
     or not has_table_privilege('authenticated', 'public.group_session_list', 'select')
     or has_table_privilege('authenticated', 'public.group_session_list', 'insert,update,delete') then
    raise exception 'REVERT_CHECK_FAILED: group_session_list is not back to its 009 form, owner or permissions. Nothing was changed.';
  end if;
end $$;

commit;
