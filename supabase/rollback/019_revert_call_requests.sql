-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 019_call_requests.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the "call now" requests table, its functions and the missed-call notification trigger.
-- Consultations made from accepted requests stay exactly as they are (they are normal consultations); their
-- link to the request is lost. The number of requests removed is kept in the audit row.
-- Guard: refuses (HAS_OPEN_REQUESTS) while a request is still waiting for an answer. NOT_APPLIED if 019 is not
-- present, ALREADY_REVERTED if it was reverted before. Nothing else is changed. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.call_requests') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '019_call_requests') then
      raise exception 'ALREADY_REVERTED: 019 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 019_call_requests.sql is not applied on this project. Nothing was changed.';
  end if;
  if exists (select 1 from public.call_requests where status = 'pending' and expires_at > now()) then
    raise exception 'HAS_OPEN_REQUESTS: a call request is waiting for an answer. Try again in 2 minutes. Nothing was changed.';
  end if;
end $$;

create temp table r019 on commit drop as
  select count(*) as n, count(*) filter (where status = 'accepted') as accepted from public.call_requests;

drop trigger if exists call_participant_missed_notify on public.call_participants;
drop function if exists public.call_participant_missed_notify();
drop function if exists public.call_request_respond(uuid, boolean);
drop function if exists public.call_requests_incoming();
drop function if exists public.call_request_state(uuid);
drop function if exists public.call_request_cancel(uuid);
drop function if exists public.call_request_create(uuid, text, text);
drop function if exists public.call_request_busy(uuid, int);
drop function if exists public.call_request_housekeeping();
drop table if exists public.call_requests;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '019_call_requests', (select jsonb_build_object('requests', n, 'accepted', accepted) from r019));

commit;
