-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 017_articles.sql                   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the view article_feed, the tables articles and article_saves, and their trigger functions.
-- Guard: refuses (HAS_ARTICLES) while any article exists, so no written content is ever lost by a rollback:
-- export or delete the articles first. NOT_APPLIED if 017 is not present, ALREADY_REVERTED if it was reverted.
-- Nothing else is changed. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.articles') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '017_articles') then
      raise exception 'ALREADY_REVERTED: 017 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 017_articles.sql is not applied on this project. Nothing was changed.';
  end if;
  if exists (select 1 from public.articles) then
    raise exception 'HAS_ARTICLES: % article(s) exist. Export or delete them first. Nothing was changed.', (select count(*) from public.articles);
  end if;
end $$;

drop view if exists public.article_feed;
drop table if exists public.article_saves;
drop table if exists public.articles;
drop function if exists public.articles_before_write();
drop function if exists public.article_saves_before_insert();

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '017_articles', '{}'::jsonb);

commit;
