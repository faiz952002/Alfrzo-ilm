-- =====================================================================
-- Alfrzo Ilm migration 026: Quran, hadith and dua bookmarks kept with the account (the same bookmarks on every device)
-- Requires 025. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * bookmarks: one row per member and bookmark: what it points to (a Quran verse, a hadith or a dua - checked), whether
--     it is saved or was removed, and when that last changed. A removed bookmark stays as a "removed" row for a while,
--     so a device that still has it learns that it was removed (and does not bring it back).
--     The member reads and removes only their own rows; rows are written only through bookmarks_sync (checked).
--   * bookmarks_sync: signed-in members only. The device sends its bookmarks and the ones it removed, each with the time
--     of the change; for each bookmark the NEWEST change is kept (sending the same again, or from two devices, is safe).
--     A time in the future counts as now. Returns all of the member's rows so the device can show the same bookmarks.
--     At most 1000 saved bookmarks per member; "removed" rows older than 400 days are cleared.
--   * Nothing existing is changed or removed. Nobody else (not even admins) can read a member's bookmarks.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.tasbeeh_counts') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '025_tasbeeh_sync.sql';
  end if;
  if to_regclass('public.bookmarks') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '026_bookmarks_sync.sql';
  end if;
end $$;

-- what a bookmark may point to: "surah:verse", "collection:book:number" or "section:number"
create function public.bookmark_ref_ok(k text, r text) returns boolean
language sql immutable strict parallel safe set search_path = pg_catalog, pg_temp as $$
  select char_length(r) <= 40 and case k
    when 'quran'  then r ~ '^[1-9][0-9]{0,2}:[1-9][0-9]{0,2}$'
    when 'hadith' then r ~ '^(bukhari|muslim|abudawud|tirmidhi|nasai|ibnmajah|nawawi|qudsi):[0-9]{1,3}:[1-9][0-9]{0,4}$'
    when 'dua'    then r ~ '^(morning-dhikr|evening-dhikr|dhikr-after-salah|daily-dua|selected-dua):[1-9][0-9]{0,2}$'
    else false end
$$;

create table public.bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('quran', 'hadith', 'dua')),
  ref text not null,
  saved boolean not null,
  changed_at timestamptz not null default now(),
  primary key (user_id, kind, ref),
  check (public.bookmark_ref_ok(kind, ref))
);
alter table public.bookmarks enable row level security;
create policy bookmarks_select on public.bookmarks for select using (user_id = auth.uid());
create policy bookmarks_delete on public.bookmarks for delete using (user_id = auth.uid());
revoke all on public.bookmarks from public, anon, authenticated;
grant select, delete on public.bookmarks to authenticated;

-- ---------------------------------------------------------------------
-- a member's device sends its bookmarks (and removals) and gets back the account's
--   p_items: [{"k": "quran", "r": "2:255", "on": true, "t": 1765000000000}, ...]   (t: time of the change, ms; at most 1200)
--   returns the same shape for all of the member's rows
-- ---------------------------------------------------------------------
create function public.bookmarks_sync(p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); x jsonb; tv numeric; ts timestamptz; res jsonb;
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) = 'null' then p_items := '[]'::jsonb; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'BAD_DATA' using errcode = '22023'; end if;
  if jsonb_array_length(p_items) > 1200 then raise exception 'TOO_MUCH' using errcode = '22023'; end if;
  for x in select value from jsonb_array_elements(p_items) loop
    -- "is distinct from": a missing key gives null, which must count as wrong (not as unknown)
    if jsonb_typeof(x) is distinct from 'object' or jsonb_typeof(x->'k') is distinct from 'string'
       or jsonb_typeof(x->'r') is distinct from 'string' or jsonb_typeof(x->'on') is distinct from 'boolean'
       or jsonb_typeof(x->'t') is distinct from 'number' then
      raise exception 'BAD_ITEM' using errcode = '22023';
    end if;
    if not coalesce(public.bookmark_ref_ok(x->>'k', x->>'r'), false) then raise exception 'BAD_REF' using errcode = '22023'; end if;
    tv := (x->>'t')::numeric;
    if tv < 0 or tv > 32503680000000 then raise exception 'BAD_TIME' using errcode = '22023'; end if;
    ts := least(to_timestamp(tv / 1000.0), now());       -- a device clock ahead of the server counts as now
    insert into public.bookmarks (user_id, kind, ref, saved, changed_at) values (me, x->>'k', x->>'r', (x->>'on')::boolean, ts)
    on conflict (user_id, kind, ref) do update set saved = excluded.saved, changed_at = excluded.changed_at
      where excluded.changed_at > public.bookmarks.changed_at;
  end loop;
  if (select count(*) from public.bookmarks where user_id = me and saved) > 1000 then
    raise exception 'TOO_MANY_BOOKMARKS' using errcode = '22023';
  end if;
  delete from public.bookmarks where user_id = me and not saved and changed_at < now() - interval '400 days';
  select coalesce(jsonb_agg(jsonb_build_object('k', b.kind, 'r', b.ref, 'on', b.saved, 't', floor(extract(epoch from b.changed_at) * 1000)::bigint)
                            order by b.changed_at desc, b.kind, b.ref), '[]'::jsonb)
    into res from public.bookmarks b where b.user_id = me;
  return res;
end $$;

revoke all on function public.bookmark_ref_ok(text, text), public.bookmarks_sync(jsonb) from public, anon, authenticated;
grant execute on function public.bookmarks_sync(jsonb) to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_026_applied', '026_bookmarks_sync', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('anon', 'public.bookmarks_sync(jsonb)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: visitors must not sync bookmarks. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.bookmarks', 'select') or has_table_privilege('authenticated', 'public.bookmarks', 'insert')
     or has_table_privilege('authenticated', 'public.bookmarks', 'update') then
    raise exception 'SELF_CHECK_FAILED: table permissions are too wide. Nothing was changed.';
  end if;
  if not public.bookmark_ref_ok('quran', '2:255') or not public.bookmark_ref_ok('hadith', 'tirmidhi:33:2158') or not public.bookmark_ref_ok('dua', 'daily-dua:5')
     or public.bookmark_ref_ok('quran', '2:255;drop') or public.bookmark_ref_ok('hadith', 'nope:1:1') or public.bookmark_ref_ok('dua', 'x:1') or public.bookmark_ref_ok('other', '1') then
    raise exception 'SELF_CHECK_FAILED: bookmark rule. Nothing was changed.';
  end if;
end $$;

commit;
