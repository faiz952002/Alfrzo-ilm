-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 028_library.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the numbers of how often articles were read (their sum is written to audit_logs) and the two functions.
-- The articles stay; only the lists "Popular" and "Most read" disappear.
-- Guard: NOT_APPLIED if 028 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.library_reads') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '028_library') then
      raise exception 'ALREADY_REVERTED: 028 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 028_library.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r028 on commit drop as select count(distinct slug) as articles, coalesce(sum(reads), 0) as reads from public.library_reads;

drop function if exists public.library_read(text);
drop function if exists public.library_stats();
drop table public.library_reads;

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '028_library', jsonb_build_object('articles', articles, 'reads', reads) from r028;

do $$
begin
  if to_regclass('public.library_reads') is not null or to_regprocedure('public.library_read(text)') is not null or to_regprocedure('public.library_stats()') is not null then
    raise exception 'SELF_CHECK_FAILED: rollback incomplete. Nothing was changed.';
  end if;
end $$;

commit;
