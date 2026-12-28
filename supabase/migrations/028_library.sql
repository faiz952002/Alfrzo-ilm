-- =====================================================================
-- Alfrzo Ilm migration 028: how often the articles of the library are read ("Popular" and "Most read")
-- Requires 027. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * library_reads: one row per article and month with a number. No name, no account, no device, no address: only
--     "this article was opened so many times in this month". Nobody can read or write the table directly.
--   * library_read(slug): the page calls it when an article is opened (once a day for each article on a device). It
--     counts only names of articles that can exist: the topics of the categories table and two articles beside them.
--     Any other name is ignored, so the table cannot be filled with rubbish.
--   * library_stats(): for everybody: article, reads altogether, reads in this and the last month.
--   * Nothing existing is changed or removed. Without this file the site works the same, only without the two lists.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.quran_progress') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '027_quran_progress_sync.sql';
  end if;
  if to_regclass('public.library_reads') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '028_library.sql';
  end if;
end $$;

create table public.library_reads (
  slug text not null check (slug ~ '^[a-z][a-z0-9-]{1,59}$'),
  month date not null check (month = date_trunc('month', month)::date),
  reads bigint not null default 0 check (reads >= 0),
  primary key (slug, month)
);
alter table public.library_reads enable row level security;   -- no policy: only the two functions below reach it
revoke all on public.library_reads from public, anon, authenticated;

create function public.library_read(p_slug text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_slug is null or not (p_slug in ('wuzu', 'nikah-talaq') or exists (select 1 from categories c where c.slug = p_slug and not c.is_group)) then
    return;   -- not an article
  end if;
  insert into library_reads as r (slug, month, reads) values (p_slug, date_trunc('month', (now() at time zone 'utc'))::date, 1)
  on conflict (slug, month) do update set reads = r.reads + 1;
end $$;

create function public.library_stats()
returns table (slug text, reads bigint, recent bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.slug, sum(r.reads)::bigint,
         coalesce(sum(r.reads) filter (where r.month >= (date_trunc('month', (now() at time zone 'utc')) - interval '1 month')::date), 0)::bigint
    from library_reads r group by r.slug order by 2 desc, 1 limit 1000;
$$;

revoke all on function public.library_read(text), public.library_stats() from public, anon, authenticated;
grant execute on function public.library_read(text), public.library_stats() to anon, authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_028_applied', '028_library', '{}'::jsonb);

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.library_reads'::regclass)
     or has_table_privilege('anon', 'public.library_reads', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'public.library_reads', 'select, insert, update, delete')
     or not has_function_privilege('anon', 'public.library_stats()', 'execute')
     or not has_function_privilege('anon', 'public.library_read(text)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: 028 permissions are not as expected. Nothing was changed.';
  end if;
end $$;

commit;
