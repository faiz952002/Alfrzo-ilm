-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 024_prayer_reminders.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the prayer reminder settings (the number of members who had reminders on is written to audit_logs)
-- and the two functions. Alert devices (022) and everything else stay as they are.
-- Guard: NOT_APPLIED if 024 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.prayer_reminders') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '024_prayer_reminders') then
      raise exception 'ALREADY_REVERTED: 024 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 024_prayer_reminders.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r024 on commit drop as select count(*) as members from public.prayer_reminders;

drop function if exists public.prayer_reminder_targets(int);
drop function if exists public.prayer_reminder_set(numeric, numeric, text, text, text, text[], int);
drop table public.prayer_reminders;

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '024_prayer_reminders', jsonb_build_object('members_with_reminders', members) from r024;

do $$
begin
  if to_regclass('public.prayer_reminders') is not null or to_regprocedure('public.prayer_reminder_targets(integer)') is not null then
    raise exception 'SELF_CHECK_FAILED: rollback incomplete. Nothing was changed.';
  end if;
end $$;

commit;
