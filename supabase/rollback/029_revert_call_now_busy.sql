-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 029_call_now_busy.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Puts back the three functions exactly as they were (009 and 019) and removes the column seen_at (only the time an app
-- was last seen in a call). Calls, bookings and requests stay as they are.
-- Guard: NOT_APPLIED if 029 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.call_participants'::regclass and attname = 'seen_at' and not attisdropped) then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '029_call_now_busy') then
      raise exception 'ALREADY_REVERTED: 029 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 029_call_now_busy.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create or replace function public.call_request_busy(p_scholar uuid, p_min int) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.consultations c
                  where c.scholar_id = p_scholar and c.status in ('pending_payment','confirmed')
                    and c.starts_at < now() + make_interval(mins => p_min)
                    and now() < c.starts_at + make_interval(mins => c.duration_min));
$$;

create or replace function public.call_state(p_call uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.calls;
begin
  select * into c from public.calls where id = p_call;
  if not found or not exists (select 1 from public.call_participants where call_id = p_call and user_id = auth.uid()) then return null; end if;
  return jsonb_build_object('status', c.status, 'video', c.video, 'group', c.group_session_id is not null, 'started_at', c.started_at,
    'i_am_host', c.host_id = auth.uid(),
    'people', (select jsonb_agg(jsonb_build_object('id', p.id, 'me', p.user_id = auth.uid(), 'host', p.role = 'host', 'status', p.status,
                                                   'name', public.call_label(p.user_id)) order by p.role, p.invited_at)
                 from public.call_participants p where p.call_id = p_call));
end $$;

create or replace function public.call_housekeeping() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record;
begin
  for r in
    update public.call_participants p set status = 'missed'
      from public.calls c
     where c.id = p.call_id and p.status = 'ringing' and p.role = 'guest' and c.created_at < now() - make_interval(secs => public.setting_int('calls.ring_timeout_seconds'))
     returning p.user_id, c.id, c.video, c.group_session_id
  loop
    insert into public.notifications (user_id, type, data, link)
      values (r.user_id, 'call', jsonb_build_object('msg', 'missed', 'video', r.video, 'group', r.group_session_id is not null), '/calls');
  end loop;
  update public.calls c set status = 'missed', ended_at = now()
   where c.status = 'ringing' and c.created_at < now() - make_interval(secs => public.setting_int('calls.ring_timeout_seconds'))
     and not exists (select 1 from public.call_participants p where p.call_id = c.id and p.role = 'guest' and p.status = 'joined');
  update public.calls c set status = 'ended', ended_at = now()
   where c.status in ('ringing','active') and (
         (c.consultation_id is not null and not exists (select 1 from public.consultations k where k.id = c.consultation_id
            and now() < k.starts_at + make_interval(mins => k.duration_min + public.setting_int('calls.window_after_min')) and k.status = 'confirmed'))
      or (c.group_session_id is not null and not exists (select 1 from public.group_sessions g where g.id = c.group_session_id
            and g.status = 'scheduled' and now() < g.starts_at + make_interval(mins => g.duration_min + public.setting_int('calls.window_after_min')))));
  update public.call_participants p set status = 'left', left_at = coalesce(left_at, now())
    from public.calls c where c.id = p.call_id and c.status in ('ended','missed','declined','cancelled') and p.status in ('ringing','joined');
end $$;

alter table public.call_participants drop column seen_at;

insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_reverted', '029_call_now_busy', '{}'::jsonb);

do $$
begin
  if exists (select 1 from pg_proc where oid = any (array['public.call_request_busy(uuid, int)','public.call_state(uuid)','public.call_housekeeping()']::regprocedure[]) and prosrc like '%seen_at%') then
    raise exception 'SELF_CHECK_FAILED: rollback incomplete. Nothing was changed.';
  end if;
end $$;

commit;
