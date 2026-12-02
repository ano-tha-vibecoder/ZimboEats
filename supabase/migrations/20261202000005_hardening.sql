-- Zimbo Eats: hardening after Supabase advisors (2026-12-02).
-- 1. Policy helpers move to a non-exposed `private` schema (not reachable via /rest/v1/rpc).
-- 2. auth.uid() wrapped in (select ...) so it is evaluated once per query, not per row.
-- 3. "for all" admin/owner policies split so SELECT has a single permissive policy.
-- 4. Covering indexes for foreign keys.

create schema if not exists private;
grant usage on schema private to anon, authenticated;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

create or replace function private.owns_cook(p_cook_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cooks c where c.id = p_cook_id and c.owner_id = (select auth.uid()));
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.owns_cook(uuid) to anon, authenticated;

-- The public copies stay for internal use by SECURITY DEFINER RPCs only.
revoke execute on function public.is_admin() from anon, authenticated;
revoke execute on function public.owns_cook(uuid) from anon, authenticated;
revoke execute on function public.cook_is_open(uuid) from anon, authenticated;  -- clients compute "open" for display; place_order enforces it

-- Guard trigger runs as the caller, so it must use the callable private helper.
create or replace function public.guard_cook_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if private.is_admin() or current_user in ('postgres', 'service_role', 'supabase_admin') then return new; end if;
  if new.status is distinct from old.status or new.is_verified is distinct from old.is_verified
     or new.commission_rate is distinct from old.commission_rate or new.rating_sum is distinct from old.rating_sum
     or new.rating_count is distinct from old.rating_count or new.owner_id is distinct from old.owner_id
     or new.campus_id is distinct from old.campus_id or new.approved_at is distinct from old.approved_at then
    raise exception 'You can''t change that field.' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------- recreate policies ----------
drop policy "drop spots readable" on public.drop_spots;
drop policy "admins manage campuses" on public.campuses;
drop policy "admins manage drop spots" on public.drop_spots;
drop policy "own profile read" on public.profiles;
drop policy "own profile update" on public.profiles;
drop policy "admins read admins" on public.admins;
drop policy "approved cooks are public" on public.cooks;
drop policy "owner edits own listing" on public.cooks;
drop policy "owner or admin reads private" on public.cook_private;
drop policy "owner updates private" on public.cook_private;
drop policy "owner manages delivery options" on public.cook_delivery_options;
drop policy "menus of approved cooks are public" on public.menu_items;
drop policy "owner manages menu" on public.menu_items;
drop policy "parties read order" on public.orders;
drop policy "parties read items" on public.order_items;
drop policy "parties read events" on public.order_events;
drop policy "parties read payment events" on public.payment_events;
drop policy "buyer reads own complaints" on public.complaints;
drop policy "buyer files complaint on own order" on public.complaints;
drop policy "admin handles complaints" on public.complaints;
drop policy "own waitlist" on public.campus_waitlist;
drop policy "admin reads audit" on public.audit_log;

create policy "drop spots readable" on public.drop_spots for select using (active or private.is_admin());
create policy "admins insert campuses" on public.campuses for insert to authenticated with check (private.is_admin());
create policy "admins update campuses" on public.campuses for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "admins insert drop spots" on public.drop_spots for insert to authenticated with check (private.is_admin());
create policy "admins update drop spots" on public.drop_spots for update to authenticated using (private.is_admin()) with check (private.is_admin());

create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()) or private.is_admin());
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "admins read admins" on public.admins for select to authenticated using (user_id = (select auth.uid()) or private.is_admin());

create policy "approved cooks are public" on public.cooks for select
  using (status = 'APPROVED' or owner_id = (select auth.uid()) or private.is_admin());
create policy "owner edits own listing" on public.cooks for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "owner or admin reads private" on public.cook_private for select to authenticated
  using (private.owns_cook(cook_id) or private.is_admin());
create policy "owner updates private" on public.cook_private for update to authenticated
  using (private.owns_cook(cook_id)) with check (private.owns_cook(cook_id));

create policy "owner adds delivery options" on public.cook_delivery_options for insert to authenticated with check (private.owns_cook(cook_id));
create policy "owner updates delivery options" on public.cook_delivery_options for update to authenticated
  using (private.owns_cook(cook_id)) with check (private.owns_cook(cook_id));
create policy "owner deletes delivery options" on public.cook_delivery_options for delete to authenticated using (private.owns_cook(cook_id));

create policy "menus of approved cooks are public" on public.menu_items for select
  using (exists (select 1 from public.cooks c where c.id = cook_id and (c.status = 'APPROVED' or c.owner_id = (select auth.uid())))
         or private.is_admin());
create policy "owner adds menu items" on public.menu_items for insert to authenticated with check (private.owns_cook(cook_id));
create policy "owner updates menu items" on public.menu_items for update to authenticated
  using (private.owns_cook(cook_id)) with check (private.owns_cook(cook_id));
create policy "owner deletes menu items" on public.menu_items for delete to authenticated using (private.owns_cook(cook_id));

create policy "parties read order" on public.orders for select to authenticated
  using (buyer_id = (select auth.uid()) or private.owns_cook(cook_id) or private.is_admin());
create policy "parties read items" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = (select auth.uid()) or private.owns_cook(o.cook_id) or private.is_admin())));
create policy "parties read events" on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = (select auth.uid()) or private.owns_cook(o.cook_id) or private.is_admin())));
create policy "parties read payment events" on public.payment_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = (select auth.uid()) or private.owns_cook(o.cook_id) or private.is_admin())));

create policy "buyer reads own complaints" on public.complaints for select to authenticated
  using (buyer_id = (select auth.uid()) or private.is_admin());
create policy "buyer files complaint on own order" on public.complaints for insert to authenticated
  with check (buyer_id = (select auth.uid()) and status = 'OPEN' and admin_response is null
              and exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = (select auth.uid())));
create policy "admin handles complaints" on public.complaints for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

create policy "own waitlist read" on public.campus_waitlist for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
create policy "own waitlist add" on public.campus_waitlist for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own waitlist remove" on public.campus_waitlist for delete to authenticated using (user_id = (select auth.uid()));

create policy "admin reads audit" on public.audit_log for select to authenticated using (private.is_admin());

-- campuses/drop_spots: no delete for anyone via API (deactivate instead).
revoke delete on public.campuses, public.drop_spots from authenticated;

-- ---------- FK covering indexes ----------
create index if not exists campus_waitlist_user_idx on public.campus_waitlist (user_id);
create index if not exists complaints_buyer_idx on public.complaints (buyer_id);
create index if not exists complaints_order_idx on public.complaints (order_id);
create index if not exists cook_delivery_options_spot_idx on public.cook_delivery_options (drop_spot_id);
create index if not exists order_items_menu_item_idx on public.order_items (menu_item_id);
create index if not exists orders_campus_idx on public.orders (campus_id);
create index if not exists orders_drop_spot_idx on public.orders (drop_spot_id);
create index if not exists profiles_campus_idx on public.profiles (campus_id);
