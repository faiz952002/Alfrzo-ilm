# Writes supabase/migrations/031_wallpapers.sql = tools/wallpapers/031_head.sql + the rows of public/data/wallpapers.json + checks.
import json
d = json.load(open('public/data/wallpapers.json'))
q = lambda v: 'null' if v in (None, '') else "'" + str(v).replace("'", "''") + "'"
out = [open('tools/wallpapers/031_head.sql').read()]
out.append('insert into public.wallpaper_categories (slug, name, name_hi, name_ur, name_ar, blurb, layout, accent, sort_order) values')
out.append(',\n'.join(f"  ({q(c['slug'])}, {q(c['name'])}, {q(c['name_hi'])}, {q(c['name_ur'])}, {q(c['name_ar'])}, {q(c['blurb'])}, {q(c['layout'])}, {q(c['accent'])}, {c['sort_order']})" for c in d['categories']) + ';')
out.append('\ninsert into public.wallpapers (id, category, title, description, full_url, thumb_url, width, height, source_url, photographer, license, license_url, attribution, rights_verified, published, featured, created_by, published_at) values')
out.append(',\n'.join(f"  ({q(w['id'])}, {q(w['category'])}, {q(w['title'])}, {q(w['description'])}, {q(w['full_url'])}, {q(w['thumb_url'])}, {w['width']}, {w['height']}, {q(w['source_url'])}, {q(w['photographer'])}, {q(w['license'])}, {q(w['license_url'])}, {q(w['attribution'])}, true, true, {'true' if w['featured'] else 'false'}, null, {q(w['published_at'])})" for w in d['wallpapers']) + ';')
n = len(d['wallpapers'])
out.append(f"""select set_config('alfrzo.wp_seed', 'off', true);

insert into public.audit_logs (actor_id, action, target, meta)
values (null, 'migration_031_applied', '031_wallpapers', jsonb_build_object('wallpapers', {n}));

do $$
begin
  if (select count(*) from public.wallpaper_categories) <> {len(d['categories'])} or (select count(*) from public.wallpapers where published) <> {n}
     or not (select relrowsecurity from pg_class where oid = 'public.wallpapers'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.wallpaper_favorites'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.wallpaper_downloads'::regclass)
     or has_table_privilege('anon', 'public.wallpapers', 'insert, update, delete')
     or has_table_privilege('anon', 'public.wallpaper_favorites', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'public.wallpaper_downloads', 'insert, update, delete')
     or not has_function_privilege('anon', 'public.wallpaper_seen(uuid)', 'execute')
     or not has_function_privilege('anon', 'public.wallpaper_downloaded(uuid)', 'execute') then
    raise exception 'SELF_CHECK_FAILED: 031 is not as expected. Nothing was changed.';
  end if;
end $$;

commit;
""")
open('supabase/migrations/031_wallpapers.sql', 'w').write('\n'.join(out))
print('rows', n)
