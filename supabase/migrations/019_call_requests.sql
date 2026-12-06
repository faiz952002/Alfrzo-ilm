-- =====================================================================
-- Alfrzo Ilm migration 019_call_requests.sql                    *** NOT RUN ON PRODUCTION ***
-- "Call now": a signed-in person asks a scholar who is "available now" (018) for a voice or video call.
--   * call_requests: who asked whom, voice / video, an optional topic, status pending -> accepted / declined /
--     cancelled / expired. A request waits 2 minutes, then it expires.
--   * The scholar accepts -> a normal consultation is made for NOW with the price and length of the scholar's own
--     active voice / video service (the same rules as a booked slot):
--       - free service: the consultation is confirmed at once (confirm_consultation_internal, as for a free slot);
--       - paid service: the consultation waits for payment ('pending_payment') and is paid through the EXISTING,
--         unchanged payment flow (server order -> verified payment). The call only opens after that payment
--         (consultation_callable from 009 is unchanged). Unpaid holds are released after 15 minutes as before.
--     Calls then work exactly as for any booking (call_start, call_join, LiveKit tokens by the server).
--   * Only a verified, not suspended scholar who is "available now" can be asked; not yourself; not while
--     suspended; one open request per person; at most 6 requests per person per hour; the scholar must not have
--     another consultation at that time (BUSY). Topic: up to 300 characters, no phone / e-mail / links.
--   * Nobody writes call_requests directly: only the functions below, which take the caller from auth.uid().
--     Each side reads only their own requests (RLS). The scholar sees the asker by the chat name rule
--     (call_label: a person who keeps questions anonymous stays anonymous).
--   * Notifications (type 'call', already allowed): the scholar is told about a request that expired unanswered
--     ("missed call request"); the asker is told when it was accepted, declined or expired.
--   * Missed-call notification: when a caller cancels a one-to-one call while it is still ringing, the person who
--     was called now gets a "missed call" notification (before 019 only an unanswered ring that timed out did).
-- Payments, payment functions, bookings of slots, calls and all existing rows are NOT changed. No data is added.
-- Requires 018. Safe-run guard: refuses before 018 or a second time; changes nothing when it refuses. One transaction.
-- Rollback (never automatic): supabase/rollback/019_revert_call_requests.sql
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.scholars'::regclass and attname = 'available_now' and not attisdropped) then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '018_scholar_profile_reviews.sql';
  end if;
  if to_regclass('public.call_requests') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '019_call_requests.sql';
  end if;
end $$;

create table public.call_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  scholar_id uuid not null references public.scholars(id) on delete cascade,
  kind text not null check (kind in ('audio','video')),
  topic text not null default '' check (char_length(topic) <= 300),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired')),
  consultation_id uuid references public.consultations(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 minutes',
  responded_at timestamptz
);
create index call_requests_scholar_idx on public.call_requests(scholar_id, created_at desc) where status = 'pending';
create index call_requests_user_idx on public.call_requests(user_id, created_at desc);
create unique index call_requests_one_open on public.call_requests(user_id) where status = 'pending';

alter table public.call_requests enable row level security;
create policy call_requests_select on public.call_requests for select to authenticated
  using (user_id = auth.uid() or scholar_id = auth.uid());
revoke all on public.call_requests from public, anon, authenticated;
grant select on public.call_requests to authenticated;

-- ---------------------------------------------------------------------
-- internal: requests older than 2 minutes expire; both sides are told
-- ---------------------------------------------------------------------
create function public.call_request_housekeeping() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in
    update public.call_requests set status = 'expired', responded_at = now()
     where status = 'pending' and expires_at <= now()
     returning user_id, scholar_id, kind
  loop
    insert into public.notifications (user_id, type, data, link) values
      (r.scholar_id, 'call', jsonb_build_object('msg', 'request_missed', 'video', r.kind = 'video', 'name', public.call_label(r.user_id)), '/dashboard'),
      (r.user_id,    'call', jsonb_build_object('msg', 'request_expired', 'video', r.kind = 'video', 'name', public.call_label(r.scholar_id)), '/ulama');
  end loop;
end $$;

-- the scholar has another booking (waiting for payment or confirmed) that overlaps now .. now + p_min
create function public.call_request_busy(p_scholar uuid, p_min int) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.consultations c
                  where c.scholar_id = p_scholar and c.status in ('pending_payment','confirmed')
                    and c.starts_at < now() + make_interval(mins => p_min)
                    and now() < c.starts_at + make_interval(mins => c.duration_min));
$$;

-- ---------------------------------------------------------------------
-- the asker
-- ---------------------------------------------------------------------
create function public.call_request_create(p_scholar uuid, p_kind text, p_topic text default '') returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); sv public.scholar_services; rid uuid; tp text := trim(coalesce(p_topic, ''));
begin
  if me is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = me and suspended) then raise exception 'SUSPENDED: this account is suspended' using errcode = 'P0001'; end if;
  if p_kind not in ('audio','video') then raise exception 'BAD_KIND' using errcode = '22023'; end if;
  if p_scholar = me then raise exception 'CANNOT_BOOK_SELF' using errcode = 'P0001'; end if;
  if char_length(tp) > 300 then raise exception 'TOO_LONG' using errcode = '22001'; end if;
  if public.contains_contact_info(tp) then raise exception 'CONTACT_INFO: do not include phone, email or links' using errcode = 'P0001'; end if;
  perform public.call_request_housekeeping();
  if not exists (select 1 from public.scholars s join public.profiles p on p.id = s.id
                  where s.id = p_scholar and s.verified and not p.suspended
                    and s.available_now and s.available_since > now() - interval '12 hours') then
    raise exception 'SCHOLAR_UNAVAILABLE: this scholar is not available right now' using errcode = 'P0001';
  end if;
  select * into sv from public.scholar_services where scholar_id = p_scholar and kind = p_kind and active;
  if not found then raise exception 'SERVICE_UNAVAILABLE' using errcode = 'P0001'; end if;
  if exists (select 1 from public.call_requests where user_id = me and status = 'pending') then
    raise exception 'ALREADY_WAITING: you already have a request waiting' using errcode = 'P0001';
  end if;
  if (select count(*) from public.call_requests where user_id = me and created_at > now() - interval '1 hour') >= 6 then
    raise exception 'RATE_LIMIT: too many call requests' using errcode = 'P0001';
  end if;
  if public.call_request_busy(p_scholar, sv.duration_min) then raise exception 'BUSY: the scholar is in another consultation' using errcode = 'P0001'; end if;
  insert into public.call_requests (user_id, scholar_id, kind, topic) values (me, p_scholar, p_kind, tp) returning id into rid;
  return rid;
end $$;

create function public.call_request_cancel(p_request uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.call_requests set status = 'cancelled', responded_at = now()
   where id = p_request and user_id = auth.uid() and status = 'pending';
  return case when found then 'cancelled' else 'gone' end;
end $$;

-- status for the asker (polled while waiting): status, the consultation made, its price and status
create function public.call_request_state(p_request uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.call_requests; k public.consultations;
begin
  perform public.call_request_housekeeping();
  select * into r from public.call_requests where id = p_request and user_id = auth.uid();
  if not found then return null; end if;
  if r.consultation_id is not null then select * into k from public.consultations where id = r.consultation_id; end if;
  return jsonb_build_object('status', r.status, 'kind', r.kind, 'expires_at', r.expires_at, 'consultation_id', r.consultation_id,
                            'price_paise', k.price_paise, 'consultation_status', k.status);
end $$;

-- ---------------------------------------------------------------------
-- the scholar
-- ---------------------------------------------------------------------
create function public.call_requests_incoming() returns table (id uuid, kind text, topic text, caller_name text, price_paise int, duration_min int, expires_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.call_request_housekeeping();
  return query
    select r.id, r.kind, r.topic, public.call_label(r.user_id), sv.price_paise, sv.duration_min, r.expires_at
      from public.call_requests r left join public.scholar_services sv on sv.scholar_id = r.scholar_id and sv.kind = r.kind
     where r.scholar_id = auth.uid() and r.status = 'pending'
     order by r.created_at;
end $$;

create function public.call_request_respond(p_request uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); r public.call_requests; sv public.scholar_services; kid uuid;
begin
  if me is null then raise exception 'NOT_AUTHENTICATED' using errcode = '42501'; end if;
  perform public.call_request_housekeeping();
  select * into r from public.call_requests where id = p_request and scholar_id = me for update;
  if not found or r.status <> 'pending' then return jsonb_build_object('status', 'gone'); end if;
  if not p_accept then
    update public.call_requests set status = 'declined', responded_at = now() where id = r.id;
    insert into public.notifications (user_id, type, data, link)
      values (r.user_id, 'call', jsonb_build_object('msg', 'request_declined', 'video', r.kind = 'video', 'name', public.call_label(me)), '/ulama');
    return jsonb_build_object('status', 'declined');
  end if;
  -- the same checks as a booking: both sides allowed, the service still offered, no other consultation now
  if not public.is_scholar() then raise exception 'NOT_ALLOWED: only a verified scholar who is not suspended' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = r.user_id and suspended) then
    update public.call_requests set status = 'cancelled', responded_at = now() where id = r.id;
    return jsonb_build_object('status', 'gone');
  end if;
  select * into sv from public.scholar_services where scholar_id = me and kind = r.kind and active;
  if not found then raise exception 'SERVICE_UNAVAILABLE' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('consult:' || me::text));
  if public.call_request_busy(me, sv.duration_min) then raise exception 'BUSY: you have another consultation now' using errcode = 'P0001'; end if;
  insert into public.consultations (user_id, scholar_id, slot_id, kind, price_paise, duration_min, starts_at, topic, status)
    values (r.user_id, me, null, sv.kind, sv.price_paise, sv.duration_min, now(), r.topic, 'pending_payment')
    returning id into kid;
  if sv.price_paise = 0 then perform public.confirm_consultation_internal(kid); end if;
  update public.call_requests set status = 'accepted', responded_at = now(), consultation_id = kid where id = r.id;
  insert into public.notifications (user_id, type, data, link)
    values (r.user_id, 'call', jsonb_build_object('msg', 'request_accepted', 'video', r.kind = 'video', 'name', public.call_label(me), 'paid', sv.price_paise > 0), '/consultations');
  insert into public.audit_logs (actor_id, action, target, meta)
    values (me, 'call_request_accepted', r.id::text, jsonb_build_object('consultation', kid, 'price_paise', sv.price_paise));
  return jsonb_build_object('status', 'accepted', 'consultation_id', kid, 'price_paise', sv.price_paise);
end $$;

-- ---------------------------------------------------------------------
-- missed-call notification when the caller cancels a ringing one-to-one call
-- (call_hangup marks the call 'cancelled' first, then the person called 'missed'. A ring that times out is
--  notified by call_housekeeping from 009, where the call is still 'ringing' at that moment: not notified twice.)
-- ---------------------------------------------------------------------
create function public.call_participant_missed_notify() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.calls;
begin
  select * into c from public.calls where id = new.call_id;
  if c.status = 'cancelled' and c.consultation_id is not null then
    insert into public.notifications (user_id, type, data, link)
      values (new.user_id, 'call', jsonb_build_object('msg', 'missed', 'video', c.video, 'group', false, 'name', public.call_label(c.host_id)), '/calls');
  end if;
  return null;
end $$;
create trigger call_participant_missed_notify after update of status on public.call_participants
  for each row when (old.status = 'ringing' and new.status = 'missed' and new.role = 'guest')
  execute function public.call_participant_missed_notify();

revoke all on function public.call_request_housekeeping(), public.call_request_busy(uuid, int), public.call_participant_missed_notify(),
  public.call_request_create(uuid, text, text), public.call_request_cancel(uuid), public.call_request_state(uuid),
  public.call_requests_incoming(), public.call_request_respond(uuid, boolean) from public, anon, authenticated;
grant execute on function public.call_request_create(uuid, text, text), public.call_request_cancel(uuid), public.call_request_state(uuid),
  public.call_requests_incoming(), public.call_request_respond(uuid, boolean) to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_019_applied', '019_call_requests', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.call_requests'::regclass) then
    raise exception 'SELF_CHECK_FAILED: RLS is off. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.call_requests', 'select') or has_table_privilege('authenticated', 'public.call_requests', 'insert')
     or has_table_privilege('authenticated', 'public.call_requests', 'update') or has_table_privilege('authenticated', 'public.call_requests', 'delete') then
    raise exception 'SELF_CHECK_FAILED: call_requests must be changed only through its functions. Nothing was changed.';
  end if;
  if has_function_privilege('anon', 'public.call_request_create(uuid, text, text)', 'execute')
     or has_function_privilege('authenticated', 'public.call_request_housekeeping()', 'execute')
     or has_function_privilege('authenticated', 'public.call_request_busy(uuid, int)', 'execute')
     or has_function_privilege('authenticated', 'public.call_participant_missed_notify()', 'execute') then
    raise exception 'SELF_CHECK_FAILED: function permissions are wider than planned. Nothing was changed.';
  end if;
end $$;

commit;
