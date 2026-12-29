-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 030_notes_alerts_worship.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- REMOVES the scholars' notes, the open "tell me when free" wishes and the members' prayer / fasting record, and puts back
-- call_state and call_housekeeping exactly as they were (029). Calls, bookings and notifications stay as they are.
-- Guard: NOT_APPLIED if 030 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.consultation_notes') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '030_notes_alerts_worship') then
      raise exception 'ALREADY_REVERTED: 030 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 030_notes_alerts_worship.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create or replace function public.call_state(p_call uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.calls;
begin
  select * into c from public.calls where id = p_call;
  if not found or not exists (select 1 from public.call_participants where call_id = p_call and user_id = auth.uid()) then return null; end if;
  if c.status in ('ringing','active') then
    update public.call_participants set seen_at = now()
     where call_id = p_call and user_id = auth.uid() and status = 'joined' and (seen_at is null or seen_at < now() - interval '20 seconds');
  end if;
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
  update public.calls c set status = 'ended', ended_at = now()
   where c.status = 'active' and c.consultation_id is not null
     and not exists (select 1 from public.call_participants p where p.call_id = c.id and p.status = 'joined'
                       and coalesce(p.seen_at, p.joined_at, p.invited_at) > now() - interval '3 minutes');
  update public.call_participants p set status = 'left', left_at = coalesce(left_at, now())
    from public.calls c where c.id = p.call_id and c.status in ('ended','missed','declined','cancelled') and p.status in ('ringing','joined');
end $$;

drop function public.worship_sync(jsonb);
drop function public.free_alerts_run();
drop function public.free_alert_set(uuid, boolean);
drop function public.consultation_note_save(uuid, text);
drop table public.worship_owed;
drop table public.worship_days;
drop table public.scholar_free_alerts;
drop table public.consultation_notes;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '030_notes_alerts_worship', '{}'::jsonb);

commit;
