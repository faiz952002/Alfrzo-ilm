-- =====================================================================
-- Alfrzo Ilm migration 027: Quran reading progress kept with the account (the same "continue reading" verse and
-- khatam progress on every device)
-- Requires 026. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * quran_progress: one row per member: the verse they last read (surah, verse, when) and their khatam progress
--     (the juz ticked in the current reading, how many full readings were finished, when that last changed).
--     The member reads and removes only their own row; it is written only through quran_progress_sync (checked).
--   * quran_progress_sync: signed-in members only. The device sends its last verse and / or its khatam progress, each
--     with the time it changed; for each of the two the NEWEST change is kept (sending the same again, or from two
--     devices, is safe). A time in the future counts as now. Returns the member's row so the device shows the same.
--   * Nothing existing is changed or removed. Nobody else (not even admins) can read a member's progress.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.bookmarks') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '026_bookmarks_sync.sql';
  end if;
  if to_regclass('public.quran_progress') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '027_quran_progress_sync.sql';
  end if;
end $$;

create table public.quran_progress (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_s smallint check (last_s between 1 and 114),
  last_v smallint check (last_v between 1 and 286),
  last_at timestamptz,
  juz_read smallint[] not null default '{}' check (cardinality(juz_read) <= 30 and juz_read <@ array[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30]::smallint[]),
  khatam_done integer not null default 0 check (khatam_done between 0 and 100000),
  khatam_at timestamptz,
  check ((last_s is null) = (last_v is null) and (last_s is null) = (last_at is null))
);
alter table public.quran_progress enable row level security;
create policy quran_progress_select on public.quran_progress for select using (user_id = auth.uid());
create policy quran_progress_delete on public.quran_progress for delete using (user_id = auth.uid());
revoke all on public.quran_progress from public, anon, authenticated;
grant select, delete on public.quran_progress to authenticated;

-- ---------------------------------------------------------------------
-- a member's device sends its progress and gets back the account's
--   p: {"last": {"s": 2, "v": 255, "t": 1765000000000}, "khatam": {"read": [1, 2], "done": 1, "t": 1765000000000}}
--      (both parts optional; t: time of the change, ms)
--   returns the same shape ("last" / "khatam" are null when the account has none)
-- ---------------------------------------------------------------------
create function public.quran_progress_sync(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); l jsonb; k jsonb; lt timestamptz; kt timestamptz; rd smallint[]; r public.quran_progress;
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) = 'null' then p := '{}'::jsonb; end if;
  if jsonb_typeof(p) <> 'object' or exists (select 1 from jsonb_object_keys(p) x where x not in ('last', 'khatam')) then
    raise exception 'BAD_DATA' using errcode = '22023';
  end if;
  l := p->'last'; k := p->'khatam';
  if l is not null and jsonb_typeof(l) <> 'null' then
    -- "is distinct from": a missing key gives null, which must count as wrong
    if jsonb_typeof(l) is distinct from 'object' or jsonb_typeof(l->'s') is distinct from 'number'
       or jsonb_typeof(l->'v') is distinct from 'number' or jsonb_typeof(l->'t') is distinct from 'number'
       or (l->>'s')::numeric not in (select g from generate_series(1, 114) g)
       or (l->>'v')::numeric not in (select g from generate_series(1, 286) g) then
      raise exception 'BAD_LAST' using errcode = '22023';
    end if;
    if (l->>'t')::numeric < 0 or (l->>'t')::numeric > 32503680000000 then raise exception 'BAD_TIME' using errcode = '22023'; end if;
    lt := least(to_timestamp((l->>'t')::numeric / 1000.0), now());
  end if;
  if k is not null and jsonb_typeof(k) <> 'null' then
    if jsonb_typeof(k) is distinct from 'object' or jsonb_typeof(k->'read') is distinct from 'array'
       or jsonb_typeof(k->'done') is distinct from 'number' or jsonb_typeof(k->'t') is distinct from 'number'
       or jsonb_array_length(k->'read') > 30
       or exists (select 1 from jsonb_array_elements(k->'read') e where jsonb_typeof(e) <> 'number' or e::text::numeric not in (select g from generate_series(1, 30) g))
       or (k->>'done')::numeric not in (select g from generate_series(0, 100000) g) then
      raise exception 'BAD_KHATAM' using errcode = '22023';
    end if;
    if (k->>'t')::numeric < 0 or (k->>'t')::numeric > 32503680000000 then raise exception 'BAD_TIME' using errcode = '22023'; end if;
    kt := least(to_timestamp((k->>'t')::numeric / 1000.0), now());
    select coalesce(array_agg(distinct e::text::smallint order by e::text::smallint), '{}') into rd from jsonb_array_elements(k->'read') e;
  end if;

  if lt is not null or kt is not null then   -- a call that only reads adds no row
    insert into public.quran_progress (user_id) values (me) on conflict (user_id) do nothing;
  end if;
  if lt is not null then
    update public.quran_progress set last_s = (l->>'s')::smallint, last_v = (l->>'v')::smallint, last_at = lt
     where user_id = me and (last_at is null or lt > last_at);
  end if;
  if kt is not null then
    update public.quran_progress set juz_read = rd, khatam_done = (k->>'done')::integer, khatam_at = kt
     where user_id = me and (khatam_at is null or kt > khatam_at);
  end if;
  select * into r from public.quran_progress where user_id = me;
  if not found then return jsonb_build_object('last', null, 'khatam', null); end if;
  return jsonb_build_object(
    'last', case when r.last_at is null then null else jsonb_build_object('s', r.last_s, 'v', r.last_v, 't', floor(extract(epoch from r.last_at) * 1000)::bigint) end,
    'khatam', case when r.khatam_at is null then null else jsonb_build_object('read', to_jsonb(r.juz_read), 'done', r.khatam_done, 't', floor(extract(epoch from r.khatam_at) * 1000)::bigint) end);
end $$;

revoke all on function public.quran_progress_sync(jsonb) from public, anon, authenticated;
grant execute on function public.quran_progress_sync(jsonb) to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_027_applied', '027_quran_progress_sync', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('anon', 'public.quran_progress_sync(jsonb)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: visitors must not sync reading progress. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.quran_progress', 'select') or has_table_privilege('authenticated', 'public.quran_progress', 'insert')
     or has_table_privilege('authenticated', 'public.quran_progress', 'update') then
    raise exception 'SELF_CHECK_FAILED: table permissions are too wide. Nothing was changed.';
  end if;
end $$;

commit;
