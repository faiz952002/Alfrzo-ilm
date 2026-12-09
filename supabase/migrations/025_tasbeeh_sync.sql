-- =====================================================================
-- Alfrzo Ilm migration 025: tasbeeh counts kept with the account (same counts on every device of the member)
-- Requires 024. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * tasbeeh_counts: one row per member, day and phrase (the six fixed words of remembrance) with the count.
--     The member reads and removes only their own rows; rows are written only through tasbeeh_sync (checked).
--   * tasbeeh_sync: signed-in members only. The device sends its counts of the last days; for each day and phrase the
--     HIGHER count is kept (sending the same counts again, or from two devices, never adds twice and never lowers a count).
--     Returns the member's counts of the last 60 days so the device can show the same numbers.
--     Days older than 60 days are ignored; rows older than 400 days are removed for that member.
--   * Nothing existing is changed or removed. Nobody else (not even admins) can read the counts.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.prayer_reminders') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '024_prayer_reminders.sql';
  end if;
  if to_regclass('public.tasbeeh_counts') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '025_tasbeeh_sync.sql';
  end if;
end $$;

create table public.tasbeeh_counts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  phrase text not null check (phrase in ('subhan', 'hamd', 'akbar', 'tahlil', 'istighfar', 'salawat')),
  count int not null check (count between 0 and 100000),
  updated_at timestamptz not null default now(),
  primary key (user_id, day, phrase)
);
alter table public.tasbeeh_counts enable row level security;
create policy tasbeeh_counts_select on public.tasbeeh_counts for select using (user_id = auth.uid());
create policy tasbeeh_counts_delete on public.tasbeeh_counts for delete using (user_id = auth.uid());
revoke all on public.tasbeeh_counts from public, anon, authenticated;
grant select, delete on public.tasbeeh_counts to authenticated;

-- ---------------------------------------------------------------------
-- a member's device sends its counts and gets back the account's counts
--   p_days: {"2026-12-09": {"subhan": 33, "hamd": 10}, ...}   (at most 400 numbers per call)
--   returns the same shape for the last 60 days
-- ---------------------------------------------------------------------
create function public.tasbeeh_sync(p_days jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); d record; p record; dy date; n int := 0; v numeric; res jsonb;
begin
  if me is null then raise exception 'NOT_SIGNED_IN' using errcode = '42501'; end if;
  if p_days is null or jsonb_typeof(p_days) = 'null' then p_days := '{}'::jsonb; end if;
  if jsonb_typeof(p_days) <> 'object' then raise exception 'BAD_DATA' using errcode = '22023'; end if;
  for d in select key, value from jsonb_each(p_days) loop
    if d.key !~ '^\d{4}-\d{2}-\d{2}$' or jsonb_typeof(d.value) <> 'object' then raise exception 'BAD_DAY' using errcode = '22023'; end if;
    begin dy := d.key::date; exception when others then raise exception 'BAD_DAY' using errcode = '22023'; end;
    if dy > current_date + 1 then raise exception 'BAD_DAY' using errcode = '22023'; end if;   -- time zones are at most a day ahead of UTC
    for p in select key, value from jsonb_each(d.value) loop
      n := n + 1;
      if n > 400 then raise exception 'TOO_MUCH' using errcode = '22023'; end if;
      if p.key not in ('subhan', 'hamd', 'akbar', 'tahlil', 'istighfar', 'salawat') then raise exception 'BAD_PHRASE' using errcode = '22023'; end if;
      if jsonb_typeof(p.value) <> 'number' then raise exception 'BAD_COUNT' using errcode = '22023'; end if;
      v := (p.value #>> '{}')::numeric;
      if v <> trunc(v) or v < 0 or v > 100000 then raise exception 'BAD_COUNT' using errcode = '22023'; end if;
      if dy >= current_date - 60 and v > 0 then
        insert into public.tasbeeh_counts (user_id, day, phrase, count) values (me, dy, p.key, v::int)
        on conflict (user_id, day, phrase) do update set count = greatest(public.tasbeeh_counts.count, excluded.count),
          updated_at = case when excluded.count > public.tasbeeh_counts.count then now() else public.tasbeeh_counts.updated_at end;
      end if;
    end loop;
  end loop;
  delete from public.tasbeeh_counts where user_id = me and day < current_date - 400;
  select coalesce(jsonb_object_agg(x.dk, x.dv), '{}'::jsonb) into res from (
    select to_char(t.day, 'YYYY-MM-DD') dk, jsonb_object_agg(t.phrase, t.count) dv from public.tasbeeh_counts t
     where t.user_id = me and t.day >= current_date - 60 group by t.day) x;
  return res;
end $$;

revoke all on function public.tasbeeh_sync(jsonb) from public, anon, authenticated;
grant execute on function public.tasbeeh_sync(jsonb) to authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_025_applied', '025_tasbeeh_sync', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if has_function_privilege('anon', 'public.tasbeeh_sync(jsonb)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: visitors must not sync counts. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.tasbeeh_counts', 'select') or has_table_privilege('authenticated', 'public.tasbeeh_counts', 'insert')
     or has_table_privilege('authenticated', 'public.tasbeeh_counts', 'update') then
    raise exception 'SELF_CHECK_FAILED: table permissions are too wide. Nothing was changed.';
  end if;
end $$;

commit;
