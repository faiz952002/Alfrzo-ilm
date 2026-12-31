-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 031_wallpapers.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- REMOVES the wallpaper categories, the wallpaper rows (with their counts), members' favourites and the download
-- history, the two counters and the storage policies of the "wallpapers" bucket. Pictures already uploaded to the
-- bucket are NOT deleted (empty and delete the bucket in Supabase Storage by hand if wanted). Without 031 the site
-- shows the photos shipped in public/data/wallpapers.json.
-- Guard: NOT_APPLIED if 031 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.wallpapers') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '031_wallpapers') then
      raise exception 'ALREADY_REVERTED: 031 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 031_wallpapers.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;
-- the two things 032 adds, when it was not reverted first
drop policy if exists wallpapers_obj_select on storage.objects;
drop function if exists public.wallpaper_admin_notes();
drop policy if exists wallpapers_obj_insert on storage.objects;
drop policy if exists wallpapers_obj_update on storage.objects;
drop policy if exists wallpapers_obj_delete on storage.objects;
drop function public.wallpaper_seen(uuid);
drop function public.wallpaper_downloaded(uuid);
drop table public.wallpaper_downloads;
drop table public.wallpaper_favorites;
drop table public.wallpapers;
drop function public.wallpapers_touch();
drop table public.wallpaper_categories;
insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_reverted', '031_wallpapers', '{}'::jsonb);
commit;
