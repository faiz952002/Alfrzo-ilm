-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 010_contact_info_digits.sql     *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Restores contains_contact_info(text) to the exact body of migration 001 (ASCII digits only) and removes
-- normalize_digits(text). Signature, properties and permissions of contains_contact_info stay as they are.
-- Guard: NOT_APPLIED if 010 is not present, ALREADY_REVERTED if it was reverted before (one audit_logs row marks a
-- revert; it is data, not schema). One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.normalize_digits(text)') is null then
    -- a revert leaves one audit row; without it, 010 was simply never applied here
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '010_contact_info_digits') then
      raise exception 'ALREADY_REVERTED: 010 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 010_contact_info_digits.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

-- exact body of migration 001 (md5 of the source must be 2a14311f7a4aaf2acd4bbe73af2cd404)
create or replace function public.contains_contact_info(t text) returns boolean
language sql immutable as $$
  select t ~ '(\+?\d[\s\-\.]?){10,}'
      or t ~* '[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}'
      or t ~* '(https?://|www\.|wa\.me|t\.me)';
$$;
drop function public.normalize_digits(text);
insert into public.audit_logs (actor_id, action, target, meta)
  values (null, 'migration_reverted', '010_contact_info_digits', jsonb_build_object('restored', 'contains_contact_info from 001'));

do $$
begin
  if (select md5(prosrc) from pg_proc where oid = 'public.contains_contact_info(text)'::regprocedure) <> '2a14311f7a4aaf2acd4bbe73af2cd404' then
    raise exception 'REVERT_CHECK_FAILED: contains_contact_info is not the 001 body. Nothing was changed.';
  end if;
end $$;

commit;
