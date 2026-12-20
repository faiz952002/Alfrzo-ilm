-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 027_quran_progress_sync.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the Quran reading progress kept with accounts (the number of members is written to audit_logs) and the sync
-- function. The progress on members' devices stays there. Everything else stays as it is.
-- Guard: NOT_APPLIED if 027 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.quran_progress') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '027_quran_progress_sync') then
      raise exception 'ALREADY_REVERTED: 027 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 027_quran_progress_sync.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r027 on commit drop as select count(*) as members from public.quran_progress;

drop function if exists public.quran_progress_sync(jsonb);
drop table public.quran_progress;

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '027_quran_progress_sync', jsonb_build_object('members', members) from r027;

do $$
begin
  if to_regclass('public.quran_progress') is not null or to_regprocedure('public.quran_progress_sync(jsonb)') is not null then
    raise exception 'SELF_CHECK_FAILED: rollback incomplete. Nothing was changed.';
  end if;
end $$;

commit;
