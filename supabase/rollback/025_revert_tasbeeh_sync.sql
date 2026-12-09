-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 025_tasbeeh_sync.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the tasbeeh counts kept with accounts (the number of members and rows is written to audit_logs)
-- and the sync function. Counts on members' devices stay there. Everything else stays as it is.
-- Guard: NOT_APPLIED if 025 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.tasbeeh_counts') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '025_tasbeeh_sync') then
      raise exception 'ALREADY_REVERTED: 025 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 025_tasbeeh_sync.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r025 on commit drop as select count(distinct user_id) as members, count(*) as rows from public.tasbeeh_counts;

drop function if exists public.tasbeeh_sync(jsonb);
drop table public.tasbeeh_counts;

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '025_tasbeeh_sync', jsonb_build_object('members', members, 'rows', rows) from r025;

do $$
begin
  if to_regclass('public.tasbeeh_counts') is not null or to_regprocedure('public.tasbeeh_sync(jsonb)') is not null then
    raise exception 'SELF_CHECK_FAILED: rollback incomplete. Nothing was changed.';
  end if;
end $$;

commit;
