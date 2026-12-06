-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 016_category_groups.sql            *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Removes the category groups: the two triggers and their functions, the 8 groups, the subcategories 016 added
-- (ids from the audit row 'migration_016_created'), and the columns parent_id, is_group, color, image,
-- description_hi, description_en. Existing categories get their old order back.
-- A subcategory 016 added that is already used by a question or a reel is NOT deleted (the question keeps its
-- category); it simply stays as a normal category without a group. Nothing else is deleted.
-- Guard: NOT_APPLIED if 016 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if not exists (select 1 from pg_attribute where attrelid = 'public.categories'::regclass and attname = 'is_group' and not attisdropped) then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '016_category_groups') then
      raise exception 'ALREADY_REVERTED: 016 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 016_category_groups.sql is not applied on this project. Nothing was changed.';
  end if;
  if not exists (select 1 from public.audit_logs where action = 'migration_016_created') then
    raise exception 'NO_RECORD: the audit row of 016 is missing; cannot tell which categories 016 added. Nothing was changed.';
  end if;
end $$;

create temp table r016 on commit drop as
  select x::int as id
    from (select meta from public.audit_logs where action = 'migration_016_created' order by id desc limit 1) a,
         jsonb_array_elements_text(a.meta->'category_ids') x;
create temp table r016_prev on commit drop as
  select key::int as id, value::int as sort_order
    from (select meta from public.audit_logs where action = 'migration_016_created' order by id desc limit 1) a,
         jsonb_each_text(a.meta->'previous_sort');

drop trigger if exists questions_category_not_group on public.questions;
drop trigger if exists reels_category_not_group on public.reels;
drop trigger if exists categories_tree on public.categories;
drop function if exists public.category_not_group_check();
drop function if exists public.categories_tree_check();

update public.categories set parent_id = null where parent_id is not null;
update public.categories c set sort_order = p.sort_order from r016_prev p where p.id = c.id;
delete from public.categories c
 where c.id in (select id from r016)
   and not exists (select 1 from public.questions q where q.category_id = c.id)
   and not exists (select 1 from public.reels r where r.category_id = c.id);

drop index if exists public.categories_parent_idx;
alter table public.categories drop column parent_id, drop column is_group, drop column color, drop column image,
  drop column description_hi, drop column description_en;

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_reverted', '016_category_groups', jsonb_build_object('kept_in_use', (select count(*) from public.categories where id in (select id from r016))));

commit;
