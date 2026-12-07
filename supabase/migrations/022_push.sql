-- =====================================================================
-- Alfrzo Ilm migration 022: phone / desktop alerts (Web Push) - Phase 9
-- Requires 021. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * push_subscriptions: one row per device that switched alerts on (the browser's push address and its two public
--     encryption keys - no password, no secret of ours). A member sees and removes only their own devices; adding goes
--     through push_subscribe() so a shared phone moves to whoever signed in last. Only the push services of Google,
--     Mozilla, Apple and Microsoft are accepted as addresses, so the server can never be pointed at another site.
--   * push_outbox: a short queue. A new notification is queued ONLY for members who have a device switched on.
--     Nobody but the server (service role) can read it.
--   * push_claim(): the server takes up to N queued alerts (oldest first, at most 15 minutes old; older ones are
--     dropped) with the member's language and devices. Unread notifications only.
--   * push_drop(): the server removes devices the push service reported as gone (HTTP 404 / 410).
--   * Nothing existing is changed: the notifications table, its rows and its permissions stay exactly as they are.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.search_norm(text)') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '021_search.sql';
  end if;
  if to_regclass('public.push_subscriptions') is not null or to_regprocedure('public.push_claim(integer)') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '022_push.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- which push addresses are accepted (the browsers' own push services only)
-- ---------------------------------------------------------------------
create function public.push_endpoint_ok(e text) returns boolean
language sql immutable strict parallel safe set search_path = pg_catalog, pg_temp as $$
  select char_length(e) <= 1000
     and e ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_:/.~%=+?&-]+$'
$$;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique check (public.push_endpoint_ok(endpoint)),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{86,88}={0,2}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22,24}={0,2}$'),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy push_sub_select on public.push_subscriptions for select using (user_id = auth.uid());
create policy push_sub_delete on public.push_subscriptions for delete using (user_id = auth.uid());
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

create table public.push_outbox (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index push_outbox_notification_idx on public.push_outbox (notification_id);
alter table public.push_outbox enable row level security;   -- no policy: members and visitors see nothing
revoke all on public.push_outbox from public, anon, authenticated;
revoke all on sequence public.push_outbox_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- a member switches alerts on for this device (max 10 devices; the oldest goes first)
-- ---------------------------------------------------------------------
create function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p_endpoint is null or not public.push_endpoint_ok(p_endpoint) then raise exception 'BAD_PUSH_ENDPOINT' using errcode = '22023'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;          -- a shared device follows the last sign-in
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (me, p_endpoint, p_p256dh, p_auth);
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = me order by created_at desc, id offset 10);
end $$;

-- ---------------------------------------------------------------------
-- queue: a new notification for a member with at least one device switched on
-- ---------------------------------------------------------------------
create function public.push_enqueue() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id) then
    insert into public.push_outbox (notification_id) values (new.id);
  end if;
  return null;
end $$;
create trigger push_enqueue after insert on public.notifications for each row execute function public.push_enqueue();

-- ---------------------------------------------------------------------
-- server only (service role): take queued alerts / drop devices that are gone
-- ---------------------------------------------------------------------
create function public.push_claim(p_limit int default 50)
returns table (notification_id uuid, user_id uuid, type text, data jsonb, link text, language text, devices jsonb)
language sql volatile security definer set search_path = public, pg_temp as $$
  with stale as (delete from public.push_outbox where created_at < now() - interval '15 minutes'),
  taken as (
    delete from public.push_outbox o where o.id in (
      select id from public.push_outbox where created_at >= now() - interval '15 minutes'
       order by id limit least(greatest(coalesce(p_limit, 50), 1), 200) for update skip locked)
    returning o.notification_id)
  select n.id, n.user_id, n.type, n.data, n.link, p.language,
         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by s.created_at)
                     from public.push_subscriptions s where s.user_id = n.user_id), '[]'::jsonb)
    from taken t join public.notifications n on n.id = t.notification_id join public.profiles p on p.id = n.user_id
   where not n.read
$$;

create function public.push_drop(p_ids uuid[]) returns integer
language sql volatile security definer set search_path = public, pg_temp as $$
  with d as (delete from public.push_subscriptions where id = any (coalesce(p_ids, '{}')) returning 1) select count(*)::int from d
$$;

revoke all on function public.push_endpoint_ok(text), public.push_subscribe(text, text, text), public.push_enqueue(),
                       public.push_claim(int), public.push_drop(uuid[]) from public, anon, authenticated;
grant execute on function public.push_subscribe(text, text, text) to authenticated;
grant execute on function public.push_claim(int), public.push_drop(uuid[]) to service_role;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_022_applied', '022_push', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('authenticated', 'public.push_claim(integer)', 'execute') or has_function_privilege('anon', 'public.push_claim(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.push_drop(uuid[])', 'execute') or has_function_privilege('anon', 'public.push_subscribe(text,text,text)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: only the server may take alerts. Nothing was changed.';
  end if;
  if has_table_privilege('authenticated', 'public.push_outbox', 'select') or has_table_privilege('anon', 'public.push_subscriptions', 'select')
     or has_table_privilege('authenticated', 'public.push_subscriptions', 'insert') or has_table_privilege('authenticated', 'public.push_subscriptions', 'update') then
    raise exception 'SELF_CHECK_FAILED: table permissions are too wide. Nothing was changed.';
  end if;
  if not public.push_endpoint_ok('https://fcm.googleapis.com/fcm/send/abc:DEF_1-2') or public.push_endpoint_ok('https://evil.example/fcm.googleapis.com/x')
     or public.push_endpoint_ok('http://fcm.googleapis.com/fcm/send/x') or public.push_endpoint_ok('https://fcm.googleapis.com.evil.example/x') then
    raise exception 'SELF_CHECK_FAILED: push address rule. Nothing was changed.';
  end if;
end $$;

commit;
