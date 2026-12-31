-- =====================================================================
-- Alfrzo Ilm migration 031: the photo wallpaper gallery (/wallpapers)
-- Requires 030. One transaction; refuses to run twice (ALREADY_APPLIED) or out of order (MISSING_PREVIOUS).
--
-- What it adds:
--   * wallpaper_categories: the 20 categories (name in four languages, short text, layout, colour, order).
--     Everybody reads them; only admins change them.
--   * wallpapers: one row per photo with its source page, photographer, licence, licence link, attribution and
--     permission note. Everybody reads PUBLISHED photos; admins read and change all. A photo can be published only
--     when its rights are recorded: an https source link, a photographer, an allowed licence (CC0, public domain,
--     CC BY, CC BY-SA, own photo, written permission), the attribution text for CC BY / CC BY-SA, a permission note
--     for own / permitted photos, and "rights checked" by an admin (constraint wallpapers_rights: also for admins).
--     Picture addresses must be the site's own files (/wallpapers/...) or this project's public "wallpapers" bucket.
--   * wallpaper_favorites: a member's own favourites (nobody else reads them).
--   * wallpaper_downloads: one row per download (photo, member or nobody, time). Nobody reads it directly; a member
--     reads only their own rows. Written only by wallpaper_downloaded().
--   * wallpaper_seen(id) / wallpaper_downloaded(id): count a view / a download of a published photo (anyone).
--   * storage bucket "wallpapers" (public pictures, 12 MB, jpeg/png/webp): only admins upload, replace or delete.
--   * the published photos shipped with the site (public/wallpapers/..., from Wikimedia Commons) as rows.
-- Nothing existing is changed. Rollback (never automatic): supabase/rollback/031_revert_wallpapers.sql
-- =====================================================================
begin;
do $$
begin
  if to_regclass('public.consultation_notes') is null then
    raise exception 'MISSING_PREVIOUS: run % first. Nothing was changed.', '030_notes_alerts_worship.sql';
  end if;
  if to_regclass('public.wallpapers') is not null then
    raise exception 'ALREADY_APPLIED: % was already run on this project. Nothing was changed. Do not run it again.', '031_wallpapers.sql';
  end if;
end $$;

create table public.wallpaper_categories (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{1,39}$'),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  name_hi text check (char_length(name_hi) <= 80), name_ur text check (char_length(name_ur) <= 80), name_ar text check (char_length(name_ar) <= 80),
  blurb text check (char_length(blurb) <= 300),
  layout text not null default 'grid' check (layout in ('grid', 'masonry', 'mosaic', 'feature', 'strip', 'framed', 'dark')),
  accent text not null default '#0a5c47' check (accent ~ '^#[0-9a-fA-F]{6}$'),
  sort_order integer not null default 100 check (sort_order between 0 and 100000),
  created_at timestamptz not null default now()
);

create table public.wallpapers (
  id uuid primary key default gen_random_uuid(),
  category text not null references public.wallpaper_categories(slug) on update cascade on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  description text check (char_length(description) <= 600),
  full_url text not null check (full_url ~ '^(/wallpapers/[a-z0-9/_.-]+\.(webp|jpg|jpeg|png)|https://[a-z0-9.-]+/storage/v1/object/public/wallpapers/[A-Za-z0-9/_.-]+)$'),
  thumb_url text not null check (thumb_url ~ '^(/wallpapers/[a-z0-9/_.-]+\.(webp|jpg|jpeg|png)|https://[a-z0-9.-]+/storage/v1/object/public/wallpapers/[A-Za-z0-9/_.-]+)$'),
  width integer not null check (width between 200 and 10000),
  height integer not null check (height between 200 and 10000),
  source_url text check (source_url is null or (char_length(source_url) <= 500 and source_url ~ '^https://\S+$')),
  photographer text check (char_length(photographer) <= 200),
  license text check (char_length(license) <= 40),
  license_url text check (license_url is null or license_url ~ '^https://\S+$'),
  attribution text check (char_length(attribution) <= 400),
  permission_note text check (char_length(permission_note) <= 400),
  rights_verified boolean not null default false,
  published boolean not null default false,
  featured boolean not null default false,
  views bigint not null default 0 check (views >= 0),
  downloads bigint not null default 0 check (downloads >= 0),
  created_by uuid default auth.uid(),   -- who added it (no foreign key: removing an account never removes photos)
  created_at timestamptz not null default now(),
  published_at timestamptz,
  constraint wallpapers_rights check (not published or (
    rights_verified
    and source_url ~ '^https://\S+$'
    and nullif(btrim(photographer), '') is not null
    and license ~ '^(CC0 1\.0|Public domain|CC BY(-SA)? (2\.0|2\.5|3\.0|4\.0)|Own photo|Written permission)$'
    and (license !~ '^CC BY' or nullif(btrim(attribution), '') is not null)
    and (license not in ('Own photo', 'Written permission') or nullif(btrim(permission_note), '') is not null)))
);
create index wallpapers_cat_idx on public.wallpapers (category, published_at desc) where published;
create index wallpapers_new_idx on public.wallpapers (published_at desc) where published;
create index wallpapers_views_idx on public.wallpapers (views desc) where published;
create index wallpapers_dl_idx on public.wallpapers (downloads desc) where published;
create index wallpapers_featured_idx on public.wallpapers (published_at desc) where published and featured;

-- the first publication time; views and downloads are changed only by the two counters below
create function public.wallpapers_touch() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.published and (tg_op = 'INSERT' or not old.published) and new.published_at is null then new.published_at := now(); end if;
  if tg_op = 'UPDATE' and current_setting('alfrzo.wp_count', true) is distinct from 'on' then
    new.views := old.views; new.downloads := old.downloads;
  end if;
  if tg_op = 'INSERT' and current_setting('alfrzo.wp_seed', true) is distinct from 'on' then
    new.views := 0; new.downloads := 0;
  end if;
  return new;
end $$;
create trigger wallpapers_touch before insert or update on public.wallpapers for each row execute function public.wallpapers_touch();

create table public.wallpaper_favorites (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  wallpaper_id uuid not null references public.wallpapers(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, wallpaper_id)
);
create index wallpaper_favorites_user_idx on public.wallpaper_favorites (user_id, created_at desc);

create table public.wallpaper_downloads (
  id bigint generated always as identity primary key,
  wallpaper_id uuid not null references public.wallpapers(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index wallpaper_downloads_wp_idx on public.wallpaper_downloads (wallpaper_id, created_at desc);
create index wallpaper_downloads_user_idx on public.wallpaper_downloads (user_id, created_at desc) where user_id is not null;

alter table public.wallpaper_categories enable row level security;
alter table public.wallpapers enable row level security;
alter table public.wallpaper_favorites enable row level security;
alter table public.wallpaper_downloads enable row level security;
revoke all on public.wallpaper_categories, public.wallpapers, public.wallpaper_favorites, public.wallpaper_downloads from public, anon, authenticated;
grant select on public.wallpaper_categories, public.wallpapers to anon, authenticated;
grant insert, update, delete on public.wallpaper_categories, public.wallpapers to authenticated;
grant select, insert, delete on public.wallpaper_favorites to authenticated;
grant select on public.wallpaper_downloads to authenticated;
revoke all on sequence public.wallpaper_downloads_id_seq from public, anon, authenticated;   -- written only by wallpaper_downloaded()

create policy wpc_read on public.wallpaper_categories for select using (true);
create policy wpc_admin_ins on public.wallpaper_categories for insert to authenticated with check (public.is_admin());
create policy wpc_admin_upd on public.wallpaper_categories for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy wpc_admin_del on public.wallpaper_categories for delete to authenticated using (public.is_admin());
create policy wp_read on public.wallpapers for select using (published or public.is_admin());
create policy wp_admin_ins on public.wallpapers for insert to authenticated with check (public.is_admin());
create policy wp_admin_upd on public.wallpapers for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy wp_admin_del on public.wallpapers for delete to authenticated using (public.is_admin());
create policy wpf_own_read on public.wallpaper_favorites for select to authenticated using (user_id = auth.uid());
create policy wpf_own_ins on public.wallpaper_favorites for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.wallpapers w where w.id = wallpaper_id and w.published));
create policy wpf_own_del on public.wallpaper_favorites for delete to authenticated using (user_id = auth.uid());
create policy wpd_own_read on public.wallpaper_downloads for select to authenticated using (user_id = auth.uid());

create function public.wallpaper_seen(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('alfrzo.wp_count', 'on', true);
  update wallpapers set views = views + 1 where id = p_id and published;
  perform set_config('alfrzo.wp_count', 'off', true);
end $$;

create function public.wallpaper_downloaded(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from wallpapers where id = p_id and published) then return; end if;
  perform set_config('alfrzo.wp_count', 'on', true);
  update wallpapers set downloads = downloads + 1 where id = p_id;
  perform set_config('alfrzo.wp_count', 'off', true);
  insert into wallpaper_downloads (wallpaper_id, user_id) values (p_id, auth.uid());
end $$;
revoke all on function public.wallpaper_seen(uuid), public.wallpaper_downloaded(uuid), public.wallpapers_touch() from public, anon, authenticated;
grant execute on function public.wallpaper_seen(uuid), public.wallpaper_downloaded(uuid) to anon, authenticated;

-- public pictures; only admins upload, replace or delete
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wallpapers', 'wallpapers', true, 12582912, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy wallpapers_obj_insert on storage.objects for insert to authenticated with check (bucket_id = 'wallpapers' and public.is_admin());
create policy wallpapers_obj_update on storage.objects for update to authenticated using (bucket_id = 'wallpapers' and public.is_admin()) with check (bucket_id = 'wallpapers' and public.is_admin());
create policy wallpapers_obj_delete on storage.objects for delete to authenticated using (bucket_id = 'wallpapers' and public.is_admin());

-- ---------------------------------------------------------------------
-- categories and the photos shipped with the site (generated from public/data/wallpapers.json)
-- ---------------------------------------------------------------------
select set_config('alfrzo.wp_seed', 'on', true);
