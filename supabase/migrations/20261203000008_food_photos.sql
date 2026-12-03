-- Zimbo Eats: cooks upload real photos of their own food (replaces the labelled sample photos).
-- Files live in the public Storage bucket `food-photos` under <cook_id>/...; the app compresses them to
-- ~1000 px WebP/JPEG (usually 60–200 KB) before upload to keep campus data costs low.
-- menu_items.image_path and cooks.cover_path already exist (0001) and cooks may already update them (0003).

-- A path must sit inside the owning cook's own folder: no pointing at someone else's photo.
alter table public.menu_items add constraint menu_items_image_in_own_folder check (
  image_path is null or (image_path like cook_id::text || '/%' and length(image_path) <= 200 and image_path !~ '\.\.'));
alter table public.cooks add constraint cooks_cover_in_own_folder check (
  cover_path is null or (cover_path like id::text || '/%' and length(cover_path) <= 200 and cover_path !~ '\.\.'));

-- Does the caller own the kitchen whose folder this object is in? (safe against non-uuid folder names)
create or replace function private.owns_cook_folder(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_folder text := split_part(coalesce(p_name, ''), '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return private.owns_cook(v_folder::uuid);
end $$;
revoke execute on function private.owns_cook_folder(text) from public;
grant execute on function private.owns_cook_folder(text) to authenticated;

-- Storage (Supabase only; skipped in local PGlite tests).
do $$ begin
  if to_regclass('storage.objects') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('food-photos', 'food-photos', true, 1048576, array['image/webp', 'image/jpeg'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

    -- Public bucket: anyone can fetch a photo by URL. No SELECT policy, so nobody can list the bucket.
    execute $p$create policy "cooks upload own food photos" on storage.objects for insert to authenticated
      with check (bucket_id = 'food-photos' and private.owns_cook_folder(name))$p$;
    execute $p$create policy "cooks replace own food photos" on storage.objects for update to authenticated
      using (bucket_id = 'food-photos' and private.owns_cook_folder(name))
      with check (bucket_id = 'food-photos' and private.owns_cook_folder(name))$p$;
    execute $p$create policy "cooks or admins delete food photos" on storage.objects for delete to authenticated
      using (bucket_id = 'food-photos' and (private.owns_cook_folder(name) or private.is_admin()))$p$;
  end if;
end $$;
