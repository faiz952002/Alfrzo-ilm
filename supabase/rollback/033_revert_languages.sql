-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 033_languages.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Puts the earlier rule for profiles.language back. Members who chose a language that it does not accept get English
-- on their account (their own device keeps the language they chose).
-- Guard: NOT_APPLIED if 033 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
declare was text;
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_language_check' and pg_get_constraintdef(oid) like '%''kn''%') then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '033_languages') then
      raise exception 'ALREADY_REVERTED: 033 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 033_languages.sql is not applied on this project. Nothing was changed.';
  end if;
  select meta->>'was' into was from public.audit_logs where action = 'migration_033_applied' order by id desc limit 1;
  if coalesce(was, '') !~ '^CHECK \(' then was := 'CHECK (language in (''hi'',''en'',''ur'',''ar''))'; end if;
  alter table public.profiles drop constraint profiles_language_check;
  update public.profiles set language = 'en' where position('''' || language || '''' in was) = 0;
  execute 'alter table public.profiles add constraint profiles_language_check ' || was;
  insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_reverted', '033_languages', '{}'::jsonb);
end $$;
commit;
