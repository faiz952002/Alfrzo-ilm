-- =====================================================================
-- Alfrzo Ilm ROLLBACK for 032_wallpapers_privacy.sql   *** NEVER RUN AUTOMATICALLY ***
-- Not part of the migration sequence. Only with the owner's explicit approval, after a backup.
-- Puts the gallery back to 031: the permission note is readable by everybody again, guests' downloads are stored
-- without a limit, and admins cannot delete pictures from the bucket. No row is changed.
-- Guard: NOT_APPLIED if 032 is not present, ALREADY_REVERTED if it was reverted before. One transaction.
-- =====================================================================
begin;
do $$
begin
  if to_regprocedure('public.wallpaper_admin_notes()') is null then
    if exists (select 1 from public.audit_logs where action = 'migration_reverted' and target = '032_wallpapers_privacy') then
      raise exception 'ALREADY_REVERTED: 032 was already reverted on this project. Nothing was changed.';
    end if;
    raise exception 'NOT_APPLIED: 032_wallpapers_privacy.sql is not applied on this project. Nothing was changed.';
  end if;
end $$;
drop policy if exists wallpapers_obj_select on storage.objects;
drop function public.wallpaper_admin_notes();
revoke select on public.wallpapers from anon, authenticated;
grant select on public.wallpapers to anon, authenticated;
create or replace function public.wallpaper_downloaded(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from wallpapers where id = p_id and published) then return; end if;
  perform set_config('alfrzo.wp_count', 'on', true);
  update wallpapers set downloads = downloads + 1 where id = p_id;
  perform set_config('alfrzo.wp_count', 'off', true);
  insert into wallpaper_downloads (wallpaper_id, user_id) values (p_id, auth.uid());
end $$;
insert into public.audit_logs (actor_id, action, target, meta) values (null, 'migration_reverted', '032_wallpapers_privacy', '{}'::jsonb);
commit;
