-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 034_odia.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Puts the 11 languages of 033 back. Members who chose Odia get English on their account (their own device keeps Odia).
-- Guard: NOT_APPLIED if 034 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_language_check' and pg_get_constraintdef(oid) like '%''or''%') then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '034_odia') then
      raise exception 'ALREADY_REVERTED: 034 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 034_odia.sql is not applied on this project. Nothing was changed.';
  end if;
  alter table public.profiles drop constraint profiles_language_check;
  update public.profiles set language = 'en' where language = 'or';
  alter table public.profiles add constraint profiles_language_check
    check (language in ('hi','en','ur','ar','bn','gu','mr','ta','te','ml','kn'));
  insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_reverted', '034_odia', '{}'::jsonb);
end $$;
commit;
