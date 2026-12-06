-- =====================================================================
-- Alfrzo Ilm migration 021: global search (Phase 8)
-- Requires 020. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * pg_trgm (in schema "extensions", as on Supabase) - only if it is not installed yet.
--   * search_norm(text): one spelling for searching (Unicode NFC, lower case, Arabic / Urdu letter variants made one,
--     harakat and tatweel removed, Hindi nukta and chandrabindu made one, Arabic / Urdu / Hindi digits -> 0-9).
--   * trigram indexes on the searchable text of questions, answers (body + Quran / Hadith references) and articles.
--   * scholars.city and scholars.state (optional, city level only - no address, no location tracking); the scholar
--     edits them like the other profile fields; scholar_directory gets them as 2 LAST columns.
--   * read-only search functions (STABLE, SECURITY INVOKER): they read only the public views (question_feed,
--     article_feed, scholar_directory) and answers under its own row-level security, so private, pending, rejected
--     or hidden content and drafts are never found, and anonymous askers stay anonymous - exactly as on the pages.
--     Suspended scholars are left out (scholar_is_verified).
--   * nothing is stored about who searched what: no table, no log.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.admin_analytics(integer)') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '020_dashboards.sql';
  end if;
  if to_regprocedure('public.search_norm(text)') is not null
     or exists (select 1 from pg_attribute where attrelid = 'public.scholars'::regclass and attname = 'city' and not attisdropped) then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '021_search.sql';
  end if;
end $$;

create temp table m021_before on commit drop as
  select c.relowner, c.relacl::text as acl, coalesce(array_to_string(c.reloptions, ','), '') as opts,
         array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped order by a.attnum) as cols,
         to_regnamespace('extensions') is null as made_schema,
         not exists (select 1 from pg_extension where extname = 'pg_trgm') as made_trgm
    from pg_class c where c.oid = 'public.scholar_directory'::regclass;

-- ---------------------------------------------------------------------
-- pg_trgm (Supabase keeps extensions in the schema "extensions")
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_trgm') then
    if to_regnamespace('extensions') is null then
      create schema extensions;
      grant usage on schema extensions to anon, authenticated, service_role;
    end if;
    create extension pg_trgm with schema extensions;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- one spelling for searching
-- ---------------------------------------------------------------------
create function public.search_norm(t text) returns text
language sql immutable strict parallel safe set search_path = pg_catalog, pg_temp as $$
  select lower(translate(normalize(t, NFC),
    U&'\0623\0625\0622\0671\064A\0649\0626\0643\0629\06C1\06C3\0624\0901\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9\0966\0967\0968\0969\096A\096B\096C\096D\096E\096F\064B\064C\064D\064E\064F\0650\0651\0652\0670\0640\0654\0655\093C\200C\200D\00AD\200F\200E',
    U&'\0627\0627\0627\0627\06CC\06CC\06CC\06A9\0647\0647\0647\0648\0902012345678901234567890123456789'))
$$;
revoke all on function public.search_norm(text) from public, anon, authenticated;
grant execute on function public.search_norm(text) to anon, authenticated, service_role;

-- the words of a search, each made safe for LIKE (at most 6 words; empty words dropped)
create function public.search_terms(p_q text) returns text[]
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg('%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%' order by n), '{}')
    from (select w, n from regexp_split_to_table(btrim(public.search_norm(coalesce(p_q, ''))), '\s+') with ordinality x(w, n)
           where w <> '' limit 6) t
$$;
revoke all on function public.search_terms(text) from public, anon, authenticated;
grant execute on function public.search_terms(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- indexes (trigram: also fast for words inside other words and for any script)
-- ---------------------------------------------------------------------
do $$
declare ops text := (select quote_ident(n.nspname) || '.gin_trgm_ops' from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm');
begin
  execute format('create index questions_search_idx on public.questions using gin (public.search_norm(coalesce(title, '''') || '' '' || coalesce(body, '''')) %s)', ops);
  execute format('create index questions_title_search_idx on public.questions using gin (public.search_norm(title) %s)', ops);
  execute format('create index answers_search_idx on public.answers using gin (public.search_norm(coalesce(body, '''') || '' '' || coalesce(quran_refs, '''') || '' '' || coalesce(hadith_refs, '''')) %s)', ops);
  execute format('create index answers_refs_search_idx on public.answers using gin (public.search_norm(coalesce(quran_refs, '''') || '' '' || coalesce(hadith_refs, '''')) %s)
                    where coalesce(quran_refs, '''') <> '''' or coalesce(hadith_refs, '''') <> ''''', ops);
  execute format('create index articles_search_idx on public.articles using gin (public.search_norm(coalesce(title, '''') || '' '' || coalesce(summary, '''') || '' '' || coalesce(body, '''')) %s)', ops);
end $$;

-- ---------------------------------------------------------------------
-- city / state of a scholar (city level only)
-- ---------------------------------------------------------------------
alter table public.scholars
  add column city text check (city is null or (char_length(btrim(city)) between 2 and 60 and city !~ '[0-9@:/\\<>]')),
  add column state text check (state is null or (char_length(btrim(state)) between 2 and 60 and state !~ '[0-9@:/\\<>]'));
grant update (city, state) on public.scholars to authenticated;
create index scholars_city_idx on public.scholars (public.search_norm(city)) where city is not null;

-- directory: the 018 view, unchanged, plus 2 last columns
create or replace view public.scholar_directory as
select s.id, p.display_name, s.qualifications, s.specialties, s.bio, s.verified, s.answers_count,
       (select count(*) from public.scholar_followers f where f.scholar_id = s.id)::int as followers_count,
       case when p.suspended then null else p.avatar_path end as avatar_path,
       s.languages, s.experience_years, s.education,
       (s.available_now and not p.suspended and s.available_since > now() - interval '12 hours') as available_now,
       (select round(avg(r.rating)::numeric, 1) from public.scholar_review_feed r where r.scholar_id = s.id) as rating_avg,
       (select count(*) from public.scholar_review_feed r where r.scholar_id = s.id)::int as reviews_count,
       -- 021
       s.city, s.state
from public.scholars s join public.profiles p on p.id = s.id
where s.verified;

-- ---------------------------------------------------------------------
-- search functions (read-only, SECURITY INVOKER: what a person may see is decided by the same views and policies)
-- ---------------------------------------------------------------------

-- questions and answers: public questions only (question_feed); a match in a published answer counts too
create function public.search_questions(p_q text, p_category int default null, p_status text default null, p_lang text default null,
                                        p_sort text default 'relevant', p_limit int default 20, p_offset int default 0)
returns table (id uuid, category_id int, title text, body text, status text, language text, likes_count int, created_at timestamptz,
               has_image boolean, asker_name text, answers_count int, answer_excerpt text, score numeric, total bigint)
language plpgsql stable security invoker set search_path = public, extensions, pg_temp as $$
declare pats text[] := public.search_terms(p_q); main text; phrase text := public.search_norm(btrim(coalesce(p_q, '')));
begin
  if char_length(phrase) < 2 or char_length(phrase) > 100 then raise exception 'BAD_QUERY: 2 to 100 characters' using errcode = '22023'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 or p_offset is null or p_offset < 0 or p_offset > 1000 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  select x into main from unnest(pats) x order by char_length(x) desc limit 1;
  phrase := '%' || replace(replace(replace(phrase, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  -- matches first (only the few columns ranking needs); the full rows are read for the returned page only
  with hit as (
    select f.id, f.title, f.category_id, f.status, f.language, f.likes_count, f.created_at, null::text as excerpt, true as in_q
      from question_feed f
     where public.search_norm(coalesce(f.title, '') || ' ' || coalesce(f.body, '')) like main
       and public.search_norm(coalesce(f.title, '') || ' ' || coalesce(f.body, '')) like all (pats)
    union all
    select f.id, f.title, f.category_id, f.status, f.language, f.likes_count, f.created_at, a.body, false
      from answers a join question_feed f on f.id = a.question_id
     where a.status = 'published'
       and public.search_norm(coalesce(a.body, '') || ' ' || coalesce(a.quran_refs, '') || ' ' || coalesce(a.hadith_refs, '')) like main
       and public.search_norm(coalesce(a.body, '') || ' ' || coalesce(a.quran_refs, '') || ' ' || coalesce(a.hadith_refs, '')) like all (pats)
  ), one as (
    select distinct on (h.id) h.*, (
             case when public.search_norm(h.title) like phrase then 6 when public.search_norm(h.title) like all (pats) then 4 else 0 end
           + case when h.in_q then 2 else 1 end
           + least(h.likes_count, 50) / 25.0)::numeric as sc
      from hit h
     where (p_category is null or h.category_id = p_category or h.category_id in (select c.id from categories c where c.parent_id = p_category))
       and (p_status is null or h.status = p_status)
       and (p_lang is null or h.language = p_lang)
     order by h.id, h.in_q desc
  ), page as (
    select o.*, count(*) over () as n from one o
     order by case when p_sort = 'newest' then null else
                case p_sort when 'popular' then o.likes_count::numeric
                            when 'answers' then (select count(*) from answers x where x.question_id = o.id and x.status = 'published')::numeric
                            else o.sc end end desc nulls last,
              o.created_at desc
     limit p_limit offset p_offset
  )
  select g.id, g.category_id, g.title, f.body, g.status, g.language, g.likes_count, g.created_at, f.has_image, f.asker_name,
         f.answers_count, case when g.in_q then null else left(g.excerpt, 400) end, round(g.sc, 2), g.n
    from page g join question_feed f on f.id = g.id
   order by case when p_sort = 'newest' then null else
              case p_sort when 'popular' then g.likes_count::numeric when 'answers' then f.answers_count::numeric else g.sc end end desc nulls last,
            g.created_at desc;
end $$;

-- Quran and Hadith references given in published answers to public questions (Option A: no new religious text)
create function public.search_refs(p_q text, p_kind text default null, p_limit int default 20, p_offset int default 0)
returns table (answer_id uuid, question_id uuid, question_title text, category_id int, quran_refs text, hadith_refs text,
               scholar_id uuid, scholar_name text, created_at timestamptz, total bigint)
language plpgsql stable security invoker set search_path = public, extensions, pg_temp as $$
declare pats text[] := public.search_terms(p_q); main text; phrase text := public.search_norm(btrim(coalesce(p_q, '')));
begin
  if char_length(phrase) < 2 or char_length(phrase) > 100 then raise exception 'BAD_QUERY: 2 to 100 characters' using errcode = '22023'; end if;
  if p_kind is not null and p_kind not in ('quran', 'hadith') then raise exception 'BAD_KIND' using errcode = '22023'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 or p_offset is null or p_offset < 0 or p_offset > 1000 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  select x into main from unnest(pats) x order by char_length(x) desc limit 1;
  return query
  select a.id, f.id, f.title, f.category_id,
         case when p_kind = 'hadith' then null else nullif(a.quran_refs, '') end,
         case when p_kind = 'quran' then null else nullif(a.hadith_refs, '') end,
         d.id, d.display_name, a.created_at, count(*) over ()
    from answers a join question_feed f on f.id = a.question_id
    left join scholar_directory d on d.id = a.scholar_id
   where a.status = 'published'
     and (coalesce(a.quran_refs, '') <> '' or coalesce(a.hadith_refs, '') <> '')
     and public.search_norm(coalesce(a.quran_refs, '') || ' ' || coalesce(a.hadith_refs, '')) like main
     and case p_kind when 'quran' then public.search_norm(coalesce(a.quran_refs, '')) like all (pats)
                     when 'hadith' then public.search_norm(coalesce(a.hadith_refs, '')) like all (pats)
                     else public.search_norm(coalesce(a.quran_refs, '') || ' ' || coalesce(a.hadith_refs, '')) like all (pats) end
   order by a.helpful_count desc, a.created_at desc
   limit p_limit offset p_offset;
end $$;

-- published articles (article_feed)
create function public.search_articles(p_q text, p_category int default null, p_lang text default null, p_sort text default 'relevant',
                                       p_limit int default 20, p_offset int default 0)
returns table (id uuid, category_id int, title text, summary text, lang text, author_name text, by_admin boolean,
               published_at timestamptz, saves_count int, score numeric, total bigint)
language plpgsql stable security invoker set search_path = public, extensions, pg_temp as $$
declare pats text[] := public.search_terms(p_q); main text; phrase text := public.search_norm(btrim(coalesce(p_q, '')));
begin
  if char_length(phrase) < 2 or char_length(phrase) > 100 then raise exception 'BAD_QUERY: 2 to 100 characters' using errcode = '22023'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 or p_offset is null or p_offset < 0 or p_offset > 1000 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  select x into main from unnest(pats) x order by char_length(x) desc limit 1;
  phrase := '%' || replace(replace(replace(phrase, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  select r.id, r.category_id, r.title, r.summary, r.lang, r.author_name, r.by_admin, r.published_at, r.saves_count, round(r.sc, 2), count(*) over ()
    from (select a.*, (case when public.search_norm(a.title) like phrase then 6 when public.search_norm(a.title) like all (pats) then 4 else 1 end
                       + least(a.saves_count, 50) / 25.0)::numeric as sc
            from article_feed a
           where public.search_norm(coalesce(a.title, '') || ' ' || coalesce(a.summary, '') || ' ' || coalesce(a.body, '')) like all (pats)
             and (p_category is null or a.category_id = p_category or a.category_id in (select c.id from categories c where c.parent_id = p_category))
             and (p_lang is null or a.lang = p_lang)) r
   order by case when p_sort = 'newest' then null when p_sort = 'popular' then r.saves_count::numeric else r.sc end desc nulls last,
            r.published_at desc nulls last
   limit p_limit offset p_offset;
end $$;

-- scholars: by words (name, specialties, bio, languages, city ...) and / or filters; a near spelling of a name also
-- matches when nothing else does. Empty search with filters = discovery (e.g. all scholars in a city).
create function public.search_scholars(p_q text default null, p_city text default null, p_state text default null, p_lang text default null,
                                       p_available boolean default null, p_min_rating numeric default null, p_sort text default 'relevant',
                                       p_limit int default 20, p_offset int default 0)
returns table (id uuid, display_name text, qualifications text, specialties text[], bio text, answers_count int, followers_count int,
               avatar_path text, languages text[], experience_years int, available_now boolean, rating_avg numeric, reviews_count int,
               city text, state text, score numeric, total bigint)
language plpgsql stable security invoker set search_path = public, extensions, pg_temp as $$
declare pats text[] := public.search_terms(p_q); qn text := public.search_norm(btrim(coalesce(p_q, ''))); near boolean := false; n int;
begin
  if char_length(qn) > 100 or char_length(coalesce(p_city, '')) > 60 or char_length(coalesce(p_state, '')) > 60 or char_length(coalesce(p_lang, '')) > 30 then
    raise exception 'BAD_QUERY: too long' using errcode = '22023';
  end if;
  if char_length(qn) = 1 then raise exception 'BAD_QUERY: 2 to 100 characters' using errcode = '22023'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 or p_offset is null or p_offset < 0 or p_offset > 1000 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  if qn <> '' then
    select count(*) into n from scholar_directory d
     where public.search_norm(d.display_name || ' ' || coalesce(d.qualifications, '') || ' ' || array_to_string(d.specialties, ' ') || ' ' || coalesce(d.bio, '') || ' '
             || array_to_string(d.languages, ' ') || ' ' || coalesce(d.education, '') || ' ' || coalesce(d.city, '') || ' ' || coalesce(d.state, '')) like all (pats);
    near := n = 0;
  end if;
  return query
  select r.id, r.display_name, r.qualifications, r.specialties, r.bio, r.answers_count, r.followers_count, r.avatar_path, r.languages,
         r.experience_years, r.available_now, r.rating_avg, r.reviews_count, r.city, r.state, round(r.sc, 2), count(*) over ()
    from (select d.*, (case when qn = '' then 0
                            when public.search_norm(d.display_name) like all (pats) then 6
                            when public.search_norm(array_to_string(d.specialties, ' ') || ' ' || coalesce(d.city, '')) like all (pats) then 4
                            when near then 3 * word_similarity(qn, public.search_norm(d.display_name))
                            else 1 end
                       + coalesce(d.rating_avg, 0) / 5.0 + least(d.answers_count, 100) / 100.0 + case when d.available_now then 0.5 else 0 end)::numeric as sc
            from scholar_directory d
           where public.scholar_is_verified(d.id)
             and (qn = '' or (not near and public.search_norm(d.display_name || ' ' || coalesce(d.qualifications, '') || ' ' || array_to_string(d.specialties, ' ') || ' '
                    || coalesce(d.bio, '') || ' ' || array_to_string(d.languages, ' ') || ' ' || coalesce(d.education, '') || ' ' || coalesce(d.city, '') || ' '
                    || coalesce(d.state, '')) like all (pats))
                  or (near and word_similarity(qn, public.search_norm(d.display_name)) >= 0.5))
             and (p_city is null or public.search_norm(d.city) = public.search_norm(btrim(p_city)))
             and (p_state is null or public.search_norm(d.state) = public.search_norm(btrim(p_state)))
             and (p_lang is null or exists (select 1 from unnest(d.languages) l where public.search_norm(l) = public.search_norm(p_lang)))
             and (p_available is null or coalesce(d.available_now, false) = p_available)
             and (p_min_rating is null or coalesce(d.rating_avg, 0) >= p_min_rating)) r
   order by case p_sort when 'rating' then coalesce(r.rating_avg, 0) when 'answers' then r.answers_count::numeric
                        when 'followers' then r.followers_count::numeric when 'name' then null else r.sc end desc nulls last,
            r.display_name
   limit p_limit offset p_offset;
end $$;

-- categories (active ones), with a near spelling when nothing matches
create function public.search_categories(p_q text, p_limit int default 20)
returns table (id int, slug text, name_en text, name_hi text, icon text, parent_id int, is_group boolean, score numeric)
language plpgsql stable security invoker set search_path = public, extensions, pg_temp as $$
declare pats text[] := public.search_terms(p_q); qn text := public.search_norm(btrim(coalesce(p_q, '')));
begin
  if char_length(qn) < 2 or char_length(qn) > 100 then raise exception 'BAD_QUERY: 2 to 100 characters' using errcode = '22023'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  return query
  with m as (
    select c.*, (case when public.search_norm(c.name_en || ' ' || c.name_hi) like all (pats) then 5 else 1 end)::numeric as sc
      from categories c
     where c.active and public.search_norm(c.name_en || ' ' || c.name_hi || ' ' || c.slug || ' ' || coalesce(c.description_en, '') || ' ' || coalesce(c.description_hi, '')) like all (pats))
  select m.id, m.slug, m.name_en, m.name_hi, m.icon, m.parent_id, m.is_group, m.sc from m
  union all
  select c.id, c.slug, c.name_en, c.name_hi, c.icon, c.parent_id, c.is_group,
         round(greatest(word_similarity(qn, public.search_norm(c.name_en)), word_similarity(qn, public.search_norm(c.name_hi)))::numeric, 2)
    from categories c
   where c.active and not exists (select 1 from m)
     and greatest(word_similarity(qn, public.search_norm(c.name_en)), word_similarity(qn, public.search_norm(c.name_hi))) >= 0.5
   order by 8 desc, 2
   limit p_limit;
end $$;

-- everything at once, a few of each, with the number found per kind (suggestions and the "All" tab)
create function public.search_all(p_q text, p_per int default 3) returns jsonb
language plpgsql stable security invoker set search_path = public, extensions, pg_temp as $$
declare r jsonb; s jsonb; q jsonb; f jsonb; a jsonb; c jsonb;
begin
  if p_per is null or p_per < 1 or p_per > 10 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) - 'bio' - 'score' - 'total'), '[]'), coalesce(max(x.total), 0) into s, r
    from public.search_scholars(p_q, p_limit => p_per) x;
  select jsonb_build_object('scholars', s, 'scholars_n', r) into r;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'category_id', x.category_id, 'status', x.status,
           'answers_count', x.answers_count, 'answer_excerpt', left(x.answer_excerpt, 160), 'body', left(x.body, 200))), '[]'), coalesce(max(x.total), 0)
    into q, f from public.search_questions(p_q, p_limit => p_per) x;
  r := r || jsonb_build_object('questions', q, 'questions_n', f);
  select coalesce(jsonb_agg(to_jsonb(x) - 'total'), '[]'), coalesce(max(x.total), 0) into q, f from public.search_refs(p_q, p_limit => p_per) x;
  r := r || jsonb_build_object('refs', q, 'refs_n', f);
  select coalesce(jsonb_agg(to_jsonb(x) - 'score' - 'total'), '[]'), coalesce(max(x.total), 0) into a, f from public.search_articles(p_q, p_limit => p_per) x;
  r := r || jsonb_build_object('articles', a, 'articles_n', f);
  select coalesce(jsonb_agg(to_jsonb(x) - 'score'), '[]') into c from public.search_categories(p_q, 20) x;
  r := r || jsonb_build_object('categories', (select coalesce(jsonb_agg(e), '[]') from (select e from jsonb_array_elements(c) e limit p_per) t), 'categories_n', jsonb_array_length(c));
  return r;
end $$;

-- cities that have at least one listed scholar (for the city filter)
create function public.scholar_cities() returns table (city text, state text, scholars bigint)
language sql stable security invoker set search_path = public, pg_temp as $$
  select min(d.city), min(d.state), count(*) from scholar_directory d
   where d.city is not null and public.scholar_is_verified(d.id)
   group by public.search_norm(d.city), public.search_norm(coalesce(d.state, ''))
   order by count(*) desc, min(d.city) limit 300
$$;

revoke all on function public.search_questions(text, int, text, text, text, int, int), public.search_refs(text, text, int, int),
  public.search_articles(text, int, text, text, int, int), public.search_scholars(text, text, text, text, boolean, numeric, text, int, int),
  public.search_categories(text, int), public.search_all(text, int), public.scholar_cities() from public, anon, authenticated;
grant execute on function public.search_questions(text, int, text, text, text, int, int), public.search_refs(text, text, int, int),
  public.search_articles(text, int, text, text, int, int), public.search_scholars(text, text, text, text, boolean, numeric, text, int, int),
  public.search_categories(text, int), public.search_all(text, int), public.scholar_cities() to anon, authenticated, service_role;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_021_applied', '021_search',
        (select jsonb_build_object('created_schema_extensions', made_schema, 'installed_pg_trgm', made_trgm) from m021_before));

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
declare b m021_before; nowcols text[];
begin
  select * into b from m021_before;
  select array(select a.attname::text || ':' || format_type(a.atttypid, a.atttypmod) from pg_attribute a
                where a.attrelid = 'public.scholar_directory'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum) into nowcols;
  if nowcols <> b.cols || array['city:text', 'state:text'] then
    raise exception 'SELF_CHECK_FAILED: scholar_directory columns are not the old ones plus city and state. Nothing was changed.';
  end if;
  if (select relowner from pg_class where oid = 'public.scholar_directory'::regclass) <> b.relowner
     or (select relacl::text from pg_class where oid = 'public.scholar_directory'::regclass) is distinct from b.acl
     or (select coalesce(array_to_string(reloptions, ','), '') from pg_class where oid = 'public.scholar_directory'::regclass) <> b.opts then
    raise exception 'SELF_CHECK_FAILED: owner, permissions or options of scholar_directory changed. Nothing was changed.';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname like 'search\_%' and (prosecdef or provolatile = 'v'))
     or exists (select 1 from pg_proc where oid = 'public.scholar_cities()'::regprocedure and (prosecdef or provolatile = 'v')) then
    raise exception 'SELF_CHECK_FAILED: the search functions must be read-only and run with the caller''s rights. Nothing was changed.';
  end if;
  if has_column_privilege('authenticated', 'public.scholars', 'verified', 'update') or has_table_privilege('anon', 'public.scholars', 'select') then
    raise exception 'SELF_CHECK_FAILED: permissions of scholars are wider than planned. Nothing was changed.';
  end if;
  if public.search_norm(U&'\0623\0644\0643\0650\062A\064E\0627\0628') <> public.search_norm(U&'\0627\0644\06A9\062A\0627\0628')
     or public.search_norm(U&'\091C\093C\0915\093E\0924') <> public.search_norm(U&'\095B\0915\093E\0924') then
    raise exception 'SELF_CHECK_FAILED: search_norm does not join the spellings. Nothing was changed.';
  end if;
end $$;

commit;
