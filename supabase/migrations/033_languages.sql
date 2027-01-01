-- =====================================================================
-- Alfrzo Ilm migration 033: the language of a member can be any of the app's 11 languages
-- Requires 032. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- profiles.language accepted Hindi, English (and Urdu, Arabic where that was added by hand). Now also Bengali, Gujarati,
-- Marathi, Tamil, Telugu, Malayalam and Kannada. Until this file is run the app works in these languages too, but the
-- choice stays on the device and phone alerts come in the earlier language.
-- No row is changed or deleted. Rollback (never automatic): supabase/rollback/033_revert_languages.sql
-- =====================================================================
begin;
do $$
declare c record; was text := '';
begin
  if to_regprocedure('public.wallpaper_admin_notes()') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '032_wallpapers_privacy.sql';
  end if;
  for c in select k.conname, pg_get_constraintdef(k.oid) as def from pg_constraint k
    where k.conrelid = 'public.profiles'::regclass and k.contype = 'c'
      and k.conkey = array[(select a.attnum from pg_attribute a where a.attrelid = k.conrelid and a.attname = 'language')] loop
    if c.def like '%''kn''%' then
      raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '033_languages.sql';
    end if;
    was := c.def;
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
  alter table public.profiles add constraint profiles_language_check
    check (language in ('hi','en','ur','ar','bn','gu','mr','ta','te','ml','kn'));
  -- (the earlier rule is kept for the rollback)
  insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_033_applied', '033_languages', jsonb_build_object('was', was));
  if (select count(*) from pg_constraint where conrelid = 'public.profiles'::regclass and conname = 'profiles_language_check' and convalidated) <> 1 then
    raise exception 'SELF_CHECK_FAILED: 033 is not as expected. Nothing was changed.';
  end if;
end $$;
commit;
