-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 026_bookmarks_sync.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the bookmarks kept with accounts (the number of members and rows is written to audit_logs) and the sync
-- function. Bookmarks on members' devices stay there. Everything else stays as it is.
-- Guard: NOT_APPLIED if 026 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.bookmarks') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '026_bookmarks_sync') then
      raise exception 'ALREADY_REVERTED: 026 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 026_bookmarks_sync.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r026 on commit drop as select count(distinct user_id) as members, count(*) as rows from public.bookmarks;

drop function if exists public.bookmarks_sync(jsonb);
drop table public.bookmarks;
drop function if exists public.bookmark_ref_ok(text, text);

insert into public.audit_logs (actor_id, action, target, meta)
select null, 'migration_reverted', '026_bookmarks_sync', jsonb_build_object('members', members, 'rows', rows) from r026;

do $$
begin
  if to_regclass('public.bookmarks') is not null or to_regprocedure('public.bookmarks_sync(jsonb)') is not null
     or to_regprocedure('public.bookmark_ref_ok(text,text)') is not null then
    raise exception 'SELF_CHECK_FAILED: rollback incomplete. Nothing was changed.';
  end if;
end $$;

commit;
