-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 022_push.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes phone / desktop alerts: the device list, the alert queue, the queue trigger and the five functions.
-- Notifications themselves are not touched (022 never changed them); members keep seeing them in the app.
-- Devices that had alerts switched on simply stop receiving them (the number removed is written to audit_logs).
-- Guard: NOT_APPLIED if 022 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.push_subscriptions') is null and to_regprocedure('public.push_claim(integer)') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '022_push') then
      raise exception 'ALREADY_REVERTED: 022 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 022_push.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r022 on commit drop as select (select count(*) from public.push_subscriptions) as devices;

drop trigger if exists push_enqueue on public.notifications;
drop function if exists public.push_claim(int);
drop function if exists public.push_drop(uuid[]);
drop function if exists public.push_subscribe(text, text, text);
drop function if exists public.push_enqueue();
drop table if exists public.push_outbox;
drop table if exists public.push_subscriptions;
drop function if exists public.push_endpoint_ok(text);

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '022_push', jsonb_build_object('devices_removed', devices) from r022;

commit;
