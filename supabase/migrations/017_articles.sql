-- =====================================================================
-- Alfrzo Ilm migration 017_articles.sql                         *** NOT RUN ON PRODUCTION ***
-- Articles (learning content) per subcategory, and saved articles.
--   * articles: written by verified scholars and admins only, in a subcategory (never a group).
--     A scholar's article is a draft, then "pending" (sent for review); only an admin publishes or rejects it.
--     Editing a published article sends it back for review. An admin's own article can be published directly.
--     Title / summary / body: no phone numbers, e-mails or links (same rule as questions and answers).
--     At most 20 new articles per author per day.
--   * article_feed (view): published articles of authors who are not suspended - the only public read.
--     Drafts, pending and rejected articles are seen only by their author and by admins.
--   * article_saves: a signed-in user saves published articles; each user sees only their own.
--   * every admin review (publish / reject / hide) is written to audit_logs.
-- Questions, answers, categories, payments, calls and all other rows are NOT changed. No data is added.
-- Requires 016. Safe-run guard: refuses before 016 or a second time; changes nothing when it refuses. One transaction.
-- Rollback (never automatic): supabase/rollback/017_revert_articles.sql
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.categories'::regclass and attname = 'is_group' and not attisdropped) then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '016_category_groups.sql';
  end if;
  if to_regclass('public.articles') is not null or to_regclass('public.article_saves') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '017_articles.sql';
  end if;
end $$;

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  category_id int not null references public.categories(id) on delete restrict,
  title text not null check (char_length(title) between 5 and 150),
  summary text not null default '' check (char_length(summary) <= 300),
  body text not null check (char_length(body) between 50 and 20000),
  lang text not null default 'en' check (lang in ('hi','en')),
  status text not null default 'draft' check (status in ('draft','pending','published','rejected','hidden')),
  review_note text check (review_note is null or char_length(review_note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index articles_category_idx on public.articles(category_id, published_at desc) where status = 'published';
create index articles_author_idx on public.articles(author_id, created_at desc);
create index articles_pending_idx on public.articles(created_at) where status = 'pending';

create table public.article_saves (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  article_id uuid not null references public.articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);
create index article_saves_article_idx on public.article_saves(article_id);

-- ---------------------------------------------------------------------
-- rules (trigger): who may write what
-- ---------------------------------------------------------------------
create function public.articles_before_write() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare adm boolean := public.is_admin();
begin
  if auth.uid() is not null and exists (select 1 from public.profiles where id = auth.uid() and suspended) then
    raise exception 'SUSPENDED: this account is suspended' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.categories where id = new.category_id and is_group) then
    raise exception 'CATEGORY_IS_GROUP' using errcode = '23514';
  end if;
  new.title := trim(new.title); new.summary := trim(new.summary); new.body := trim(new.body);
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      if not (adm or public.is_scholar()) then raise exception 'NOT_ALLOWED: only verified scholars and admins write articles' using errcode = '42501'; end if;
      new.author_id := auth.uid();
      if (select count(*) from public.articles where author_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
        raise exception 'RATE_LIMIT: too many articles today' using errcode = 'P0001';
      end if;
    end if;
    new.created_at := now(); new.review_note := case when adm then new.review_note end;
  else
    if new.author_id <> old.author_id or new.created_at <> old.created_at then raise exception 'NOT_ALLOWED' using errcode = '42501'; end if;
  end if;
  new.updated_at := now();
  if auth.uid() is not null and not adm then
    -- an author: draft or sent for review only; an edit of a published / rejected article goes back for review;
    -- an article hidden by an admin cannot be changed (it can still be deleted)
    if tg_op = 'UPDATE' and old.status = 'hidden' then
      raise exception 'NOT_ALLOWED: this article was hidden by an admin' using errcode = '42501';
    end if;
    if new.status not in ('draft','pending') then
      if tg_op = 'INSERT' or new.status <> old.status then
        raise exception 'NOT_ALLOWED: only an admin publishes articles' using errcode = '42501';
      end if;
      if (new.title, new.summary, new.body, new.category_id, new.lang) is distinct from (old.title, old.summary, old.body, old.category_id, old.lang) then
        new.status := 'pending';
      end if;
    end if;
    if tg_op = 'UPDATE' then new.review_note := old.review_note; end if;
    if public.contains_contact_info(new.title || ' ' || new.summary || ' ' || new.body) then
      raise exception 'CONTACT_INFO: articles must not contain phone, email or links' using errcode = 'P0001';
    end if;
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then new.published_at := now(); end if;
  if new.status <> 'published' then new.published_at := null; end if;
  if adm and tg_op = 'UPDATE' and new.status <> old.status and old.author_id <> auth.uid() then
    insert into public.audit_logs (actor_id, action, target, meta)
    values (auth.uid(), 'article_review', new.id::text, jsonb_build_object('from', old.status, 'to', new.status, 'note', new.review_note));
  end if;
  return new;
end $$;
create trigger articles_rules before insert or update on public.articles for each row execute function public.articles_before_write();

-- saving: only published articles; the usual per-hour limit
create function public.article_saves_before_insert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.articles a join public.profiles p on p.id = a.author_id
                  where a.id = new.article_id and a.status = 'published' and not p.suspended) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  return new;
end $$;
create trigger article_saves_rules before insert on public.article_saves for each row execute function public.article_saves_before_insert();
create trigger article_saves_limit before insert on public.article_saves for each row execute function public.limit_user_actions();

revoke all on function public.articles_before_write() from public, anon, authenticated;
revoke all on function public.article_saves_before_insert() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- RLS + permissions
-- ---------------------------------------------------------------------
alter table public.articles enable row level security;
alter table public.article_saves enable row level security;

create policy articles_select on public.articles for select to authenticated using (author_id = auth.uid() or public.is_admin());
create policy articles_insert on public.articles for insert to authenticated
  with check (author_id = auth.uid() and (public.is_scholar() or public.is_admin()));
create policy articles_update on public.articles for update to authenticated
  using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
create policy articles_delete on public.articles for delete to authenticated using (author_id = auth.uid() or public.is_admin());

create policy article_saves_select on public.article_saves for select to authenticated using (user_id = auth.uid());
create policy article_saves_insert on public.article_saves for insert to authenticated with check (user_id = auth.uid());
create policy article_saves_delete on public.article_saves for delete to authenticated using (user_id = auth.uid());

revoke all on public.articles, public.article_saves from public, anon, authenticated;
grant select, delete on public.articles to authenticated;
grant insert (category_id, title, summary, body, lang, status) on public.articles to authenticated;
grant update (category_id, title, summary, body, lang, status, review_note) on public.articles to authenticated;
grant select, insert (article_id), delete on public.article_saves to authenticated;

-- public read: published articles of authors who are not suspended (no drafts, no review notes)
create view public.article_feed with (security_barrier = true) as
select a.id, a.category_id, a.author_id, p.display_name as author_name, p.role = 'admin' as by_admin,
       a.title, a.summary, a.body, a.lang, a.published_at, a.updated_at,
       (select count(*) from public.article_saves s where s.article_id = a.id)::int as saves_count
  from public.articles a join public.profiles p on p.id = a.author_id
 where a.status = 'published' and not p.suspended;
revoke all on public.article_feed from public, anon, authenticated;
grant select on public.article_feed to anon, authenticated;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_017_applied', '017_articles', '{}'::jsonb);

-- ---------------------------------------------------------------------
-- self-check
-- ---------------------------------------------------------------------
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.articles'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.article_saves'::regclass) then
    raise exception 'SELF_CHECK_FAILED: RLS is off. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.articles', 'select') or has_table_privilege('anon', 'public.articles', 'insert')
     or has_table_privilege('anon', 'public.article_saves', 'select') or has_table_privilege('anon', 'public.article_saves', 'insert') then
    raise exception 'SELF_CHECK_FAILED: visitors must not read or write articles directly. Nothing was changed.';
  end if;
  if has_column_privilege('authenticated', 'public.articles', 'author_id', 'update')
     or has_column_privilege('authenticated', 'public.articles', 'published_at', 'update') then
    raise exception 'SELF_CHECK_FAILED: author / publish date must not be writable. Nothing was changed.';
  end if;
  if has_table_privilege('anon', 'public.article_feed', 'insert') or has_table_privilege('authenticated', 'public.article_feed', 'update')
     or has_table_privilege('anon', 'public.article_feed', 'delete') then
    raise exception 'SELF_CHECK_FAILED: article_feed must be read-only. Nothing was changed.';
  end if;
  if has_function_privilege('authenticated', 'public.articles_before_write()', 'execute') then
    raise exception 'SELF_CHECK_FAILED: trigger function must not be callable. Nothing was changed.';
  end if;
end $$;

commit;
