-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 021_search.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the search functions and search indexes, puts scholar_directory back exactly as 018 made it (same columns,
-- owner and permissions) and removes scholars.city / scholars.state (what scholars typed there is lost - the number
-- of filled profiles is kept in the audit row). pg_trgm and the schema "extensions" are removed only if 021 itself
-- installed them and nothing else uses them. No question, answer, article or other row is changed.
-- Guard: NOT_APPLIED if 021 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.search_norm(text)') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '021_search') then
      raise exception 'ALREADY_REVERTED: 021 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 021_search.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;

create temp table r021 on commit drop as
  select c.relowner, c.relacl,
         (select count(*) from public.scholars where city is not null or state is not null) as filled,
         coalesce((select (meta->>'installed_pg_trgm')::boolean from public.audit_logs where action = 'migration_021_applied' order by id desc limit 1), false) as made_trgm,
         coalesce((select (meta->>'created_schema_extensions')::boolean from public.audit_logs where action = 'migration_021_applied' order by id desc limit 1), false) as made_schema
    from pg_class c where c.oid = 'public.scholar_directory'::regclass;

drop function if exists public.search_all(text, int);
drop function if exists public.search_questions(text, int, text, text, text, int, int);
drop function if exists public.search_refs(text, text, int, int);
drop function if exists public.search_articles(text, int, text, text, int, int);
drop function if exists public.search_scholars(text, text, text, text, boolean, numeric, text, int, int);
drop function if exists public.search_categories(text, int);
drop function if exists public.scholar_cities();
drop index if exists public.questions_search_idx;
drop index if exists public.questions_title_search_idx;
drop index if exists public.answers_search_idx;
drop index if exists public.answers_refs_search_idx;
drop index if exists public.articles_search_idx;
drop index if exists public.scholars_city_idx;

-- a view cannot lose columns with "create or replace": drop it and create the 018 definition again,
-- then give back exactly the permissions it had (and its owner)
drop view public.scholar_directory;
create view public.scholar_directory as
select s.id, p.display_name, s.qualifications, s.specialties, s.bio, s.verified, s.answers_count,
       (select count(*) from public.scholar_followers f where f.scholar_id = s.id)::int as followers_count,
       case when p.suspended then null else p.avatar_path end as avatar_path,
       s.languages, s.experience_years, s.education,
       (s.available_now and not p.suspended and s.available_since > now() - interval '12 hours') as available_now,
       (select round(avg(r.rating)::numeric, 1) from public.scholar_review_feed r where r.scholar_id = s.id) as rating_avg,
       (select count(*) from public.scholar_review_feed r where r.scholar_id = s.id)::int as reviews_count
from public.scholars s join public.profiles p on p.id = s.id
where s.verified;
do $$
declare r record; own oid := (select relowner from r021);
begin
  execute format('alter view public.scholar_directory owner to %I', (select rolname from pg_roles where oid = own));
  revoke all on public.scholar_directory from public, anon, authenticated, service_role;
  for r in select a.grantee, a.privilege_type from r021, aclexplode(r021.relacl) a where a.grantee <> own loop
    execute format('grant %s on public.scholar_directory to %s', r.privilege_type,
                   case when r.grantee = 0 then 'public' else quote_ident((select rolname from pg_roles where oid = r.grantee)) end);
  end loop;
end $$;

revoke update (city, state) on public.scholars from authenticated;
alter table public.scholars drop column city, drop column state;
drop function if exists public.search_terms(text);
drop function if exists public.search_norm(text);

-- pg_trgm / "extensions": only what 021 itself added, and only when nothing else depends on it
do $$
begin
  if (select made_trgm from r021) and exists (select 1 from pg_extension where extname = 'pg_trgm')
     and not exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                      where e.extname = 'pg_trgm' and d.deptype = 'n') then
    drop extension pg_trgm;
  end if;
  if (select made_schema from r021) and to_regnamespace('extensions') is not null
     and not exists (select 1 from pg_class where relnamespace = 'extensions'::regnamespace)
     and not exists (select 1 from pg_proc where pronamespace = 'extensions'::regnamespace)
     and not exists (select 1 from pg_type where typnamespace = 'extensions'::regnamespace)
     and not exists (select 1 from pg_extension where extnamespace = 'extensions'::regnamespace) then
    drop schema extensions;
  end if;
end $$;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '021_search', jsonb_build_object('profiles_with_city', (select filled from r021)));

commit;
