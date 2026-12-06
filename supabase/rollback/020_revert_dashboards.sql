-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 020_dashboards.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the three read-only dashboard functions (scholar figures, scholar earnings, admin analytics).
-- No table, row or setting is touched: 020 only added functions that read data. The dashboard pages then hide
-- the new tabs and keep working as before 020.
-- Guard: NOT_APPLIED if 020 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.admin_analytics(integer)') is null and to_regprocedure('public.scholar_dashboard_stats(integer)') is null
     and to_regprocedure('public.scholar_earnings(integer, integer)') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '020_dashboards') then
      raise exception 'ALREADY_REVERTED: 020 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 020_dashboards.sql is not applied on this project. Nothing was changed.';
  end if;
  -- only remove what 020 made: each function must still be the read-only version it created
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
              and proname in ('admin_analytics', 'scholar_dashboard_stats', 'scholar_earnings') and provolatile <> 's') then
    raise exception 'CHANGED_SINCE: a dashboard function was changed after 020. Check it by hand. Nothing was changed.';
  end if;
end $$;

drop function if exists public.admin_analytics(int);
drop function if exists public.scholar_earnings(int, int);
drop function if exists public.scholar_dashboard_stats(int);

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '020_dashboards', '{}'::jsonb);

commit;
