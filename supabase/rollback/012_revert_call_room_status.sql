-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 012_call_room_status.sql     *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes public.call_room_status(text[]). Without it the server's LiveKit room reconciler cannot check rooms;
-- switch LiveKit calling off first (CALLS_PROVIDER=jitsi). Nothing else is changed; 011 stays in place.
-- Guard: NOT_APPLIED if 012 is not present, ALREADY_REVERTED if it was reverted before (one audit_logs row marks a
-- revert). One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.call_room_status(text[])') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '012_call_room_status') then
      raise exception 'ALREADY_REVERTED: 012 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 012_call_room_status.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

drop function public.call_room_status(text[]);
insert into public.audit_logs (actor_id, action, target, meta)
  values (null, 'migration_reverted', '012_call_room_status', jsonb_build_object('removed', 'call_room_status'));

do $$
begin
  if to_regprocedure('public.call_room_status(text[])') is not null
     or to_regprocedure('public.call_participant_allowed(uuid)') is null then
    raise exception 'REVERT_CHECK_FAILED: call_room_status still present or 011 missing. Nothing was changed.';
  end if;
end $$;

commit;
