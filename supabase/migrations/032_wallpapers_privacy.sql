-- =====================================================================
-- Alfrzo Ilm migration 032: three corrections to the wallpaper gallery (031), found in the security check
-- Requires 031. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
--   1. The permission note of a photo (who allowed it, when) and the id of the admin who added it could be read by
--      everybody through the API. Now only admins read the note (wallpaper_admin_notes()), nobody the id.
--   2. Every download by a guest added a row to wallpaper_downloads, without any limit: anybody could fill the
--      database. Now a guest's download is only counted; a member gets one row per photo and day, at most 200 a day.
--   3. Admins could not delete a picture from the "wallpapers" bucket (Storage also needs a read rule to delete), so
--      the file of a deleted photo stayed public.
-- No row is changed or deleted. Rollback (never automatic): supabase/rollback/032_revert_wallpapers_privacy.sql
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.wallpapers') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '031_wallpapers.sql';
  end if;
  if to_regprocedure('public.wallpaper_admin_notes()') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '032_wallpapers_privacy.sql';
  end if;
end $$;

-- 1. every column except permission_note and created_by
revoke select on public.wallpapers from anon, authenticated;
grant select (id, category, title, description, full_url, thumb_url, width, height, source_url, photographer, license, license_url, attribution, rights_verified, published, featured, views, downloads, created_at, published_at)
  on public.wallpapers to anon, authenticated;

create function public.wallpaper_admin_notes() returns table (id uuid, permission_note text)
language sql stable security definer set search_path = public, pg_temp as $$
  select w.id, w.permission_note from wallpapers w where public.is_admin() and w.permission_note is not null
$$;
revoke all on function public.wallpaper_admin_notes() from public, anon, authenticated;
grant execute on function public.wallpaper_admin_notes() to authenticated;

-- 2. downloads
create or replace function public.wallpaper_downloaded(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from wallpapers where id = p_id and published) then return; end if;
  perform set_config('alfrzo.wp_count', 'on', true);
  update wallpapers set downloads = downloads + 1 where id = p_id;
  perform set_config('alfrzo.wp_count', 'off', true);
  if me is null then return; end if;
  if not exists (select 1 from wallpaper_downloads where user_id = me and wallpaper_id = p_id and created_at > now() - interval '1 day')
     and (select count(*) from wallpaper_downloads where user_id = me and created_at > now() - interval '1 day') < 200 then
    insert into wallpaper_downloads (wallpaper_id, user_id) values (p_id, me);
  end if;
end $$;

-- 3. deleting a picture
create policy wallpapers_obj_select on storage.objects for select to authenticated using (bucket_id = 'wallpapers' and public.is_admin());

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_032_applied', '032_wallpapers_privacy', '{}'::jsonb);

do $$
begin
  if has_column_privilege('anon', 'public.wallpapers', 'permission_note', 'select') or has_column_privilege('authenticated', 'public.wallpapers', 'permission_note', 'select')
     or has_column_privilege('anon', 'public.wallpapers', 'created_by', 'select') or has_column_privilege('authenticated', 'public.wallpapers', 'created_by', 'select')
     or not has_column_privilege('anon', 'public.wallpapers', 'title', 'select') or not has_column_privilege('authenticated', 'public.wallpapers', 'title', 'select')
     or has_function_privilege('anon', 'public.wallpaper_admin_notes()', 'execute')
     or not has_function_privilege('anon', 'public.wallpaper_downloaded(uuid)', 'execute')
     or not (select prosecdef from pg_proc where oid = 'public.wallpaper_downloaded(uuid)'::regprocedure) then
    raise exception 'SELF_CHECK_FAILED: 032 is not as expected. Nothing was changed.';
  end if;
end $$;

commit;
