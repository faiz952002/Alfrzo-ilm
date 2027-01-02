-- =====================================================================
-- Alfrzo Ilm migration 034: Odia is the 12th language a member can keep on the account
-- Requires 033. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- profiles.language accepted the 11 languages of 033; now also Odia ('or'). Until this file is run the app works in Odia
-- too, but the choice stays on the device and phone alerts come in the earlier language.
-- No row is changed or deleted. Rollback (never automatic): supabase/rollback/034_revert_odia.sql
-- =====================================================================
begin;
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint
    where conrelid = 'public.profiles'::regclass and contype = 'c' and conname = 'profiles_language_check';
  if def like '%''or''%' then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '034_odia.sql';
  end if;
  if def is null or def not like '%''kn''%' then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '033_languages.sql';
  end if;
  alter table public.profiles drop constraint profiles_language_check;
  alter table public.profiles add constraint profiles_language_check
    check (language in ('hi','en','ur','ar','bn','gu','mr','ta','te','ml','kn','or'));
  insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_034_applied', '034_odia', '{}'::jsonb);
  if (select count(*) from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_language_check'
        and convalidated and pg_get_constraintdef(oid) like '%''or''%') <> 1 then
    raise exception 'SELF_CHECK_FAILED: 034 is not as expected. Nothing was changed.';
  end if;
end $$;
commit;
