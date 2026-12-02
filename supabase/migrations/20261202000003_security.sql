-- Zimbo Eats: Row Level Security, column grants, function grants, realtime.
-- Principle: deny by default. Supabase grants broad table privileges to anon/authenticated,
-- so we revoke everything first and grant back only what each role needs.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

alter table public.campuses enable row level security;
alter table public.drop_spots enable row level security;
alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.cooks enable row level security;
alter table public.cook_private enable row level security;
alter table public.cook_delivery_options enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.order_status_transitions enable row level security;
alter table public.payment_events enable row level security;
alter table public.complaints enable row level security;
alter table public.campus_waitlist enable row level security;
alter table public.audit_log enable row level security;
alter table public.platform_settings enable row level security;

-- ---------- public reference data (read-only for everyone) ----------
grant select on public.campuses, public.drop_spots, public.order_status_transitions to anon, authenticated;
create policy "campuses readable" on public.campuses for select using (true);
create policy "drop spots readable" on public.drop_spots for select using (active or public.is_admin());
create policy "transitions readable" on public.order_status_transitions for select using (true);
create policy "admins manage campuses" on public.campuses for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admins manage drop spots" on public.drop_spots for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant insert, update on public.campuses, public.drop_spots to authenticated;

-- ---------- profiles ----------
grant select on public.profiles to authenticated;
grant update (full_name, phone, campus_id) on public.profiles to authenticated;
create policy "own profile read" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---------- admins (only admins can see who the admins are; managed via SQL/service role) ----------
grant select on public.admins to authenticated;
create policy "admins read admins" on public.admins for select to authenticated using (public.is_admin());

-- ---------- cooks ----------
grant select on public.cooks to anon, authenticated;
grant update (display_name, bio, emoji, cover_path, accepting_orders, serves_from, serves_until,
              pickup_spot, allows_pickup, payment_methods, tags) on public.cooks to authenticated;
create policy "approved cooks are public" on public.cooks for select
  using (status = 'APPROVED' or owner_id = auth.uid() or public.is_admin());
create policy "owner edits own listing" on public.cooks for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
-- Inserts happen only via apply_as_cook(); status changes only via admin_review_cook() (+ guard trigger).

grant select on public.cook_private to authenticated;
grant update (phone, ecocash_number, innbucks_number, id_document_path) on public.cook_private to authenticated;
create policy "owner or admin reads private" on public.cook_private for select to authenticated
  using (public.owns_cook(cook_id) or public.is_admin());
create policy "owner updates private" on public.cook_private for update to authenticated
  using (public.owns_cook(cook_id)) with check (public.owns_cook(cook_id));

grant select on public.cook_delivery_options to anon, authenticated;
grant insert, update, delete on public.cook_delivery_options to authenticated;
create policy "delivery options readable" on public.cook_delivery_options for select using (true);
create policy "owner manages delivery options" on public.cook_delivery_options for all to authenticated
  using (public.owns_cook(cook_id)) with check (public.owns_cook(cook_id));

-- ---------- menu ----------
grant select on public.menu_items to anon, authenticated;
grant insert (cook_id, name, description, price, emoji, image_path, category, available, plates_left, sort),
      update (name, description, price, emoji, image_path, category, available, plates_left, sort),
      delete on public.menu_items to authenticated;
create policy "menus of approved cooks are public" on public.menu_items for select
  using (exists (select 1 from public.cooks c where c.id = cook_id and (c.status = 'APPROVED' or c.owner_id = auth.uid()))
         or public.is_admin());
create policy "owner manages menu" on public.menu_items for all to authenticated
  using (public.owns_cook(cook_id)) with check (public.owns_cook(cook_id));

-- ---------- orders (read-only to clients; all writes via RPC) ----------
grant select on public.orders, public.order_items, public.order_events, public.payment_events to authenticated;
create policy "parties read order" on public.orders for select to authenticated
  using (buyer_id = auth.uid() or public.owns_cook(cook_id) or public.is_admin());
create policy "parties read items" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = auth.uid() or public.owns_cook(o.cook_id) or public.is_admin())));
create policy "parties read events" on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = auth.uid() or public.owns_cook(o.cook_id) or public.is_admin())));
create policy "parties read payment events" on public.payment_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = auth.uid() or public.owns_cook(o.cook_id) or public.is_admin())));

-- ---------- complaints ----------
grant select, insert on public.complaints to authenticated;
grant update (status, admin_response, resolved_at) on public.complaints to authenticated;
create policy "buyer reads own complaints" on public.complaints for select to authenticated
  using (buyer_id = auth.uid() or public.is_admin());
create policy "buyer files complaint on own order" on public.complaints for insert to authenticated
  with check (buyer_id = auth.uid() and status = 'OPEN' and admin_response is null
              and exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = auth.uid()));
create policy "admin handles complaints" on public.complaints for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- waitlist ----------
grant select, insert, delete on public.campus_waitlist to authenticated;
create policy "own waitlist" on public.campus_waitlist for all to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid());

-- ---------- audit + settings ----------
grant select on public.audit_log to authenticated;
create policy "admin reads audit" on public.audit_log for select to authenticated using (public.is_admin());
grant select on public.platform_settings to anon, authenticated;
create policy "settings readable" on public.platform_settings for select using (true);

-- ---------- callable RPCs (everything else stays internal) ----------
grant execute on function public.cook_is_open(uuid) to anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.owns_cook(uuid) to authenticated;
grant execute on function public.place_order(text, uuid, jsonb, text, text, public.fulfilment, text, text, text, public.payment_method) to authenticated;
grant execute on function public.transition_order(uuid, public.order_status, text) to authenticated;
grant execute on function public.submit_payment_reference(uuid, text) to authenticated;
grant execute on function public.cook_confirm_payment(uuid, boolean) to authenticated;
grant execute on function public.rate_order(uuid, int, text) to authenticated;
grant execute on function public.apply_as_cook(text, text, text, text, boolean, text, text, text, text, boolean, boolean) to authenticated;
grant execute on function public.admin_review_cook(uuid, public.cook_status, text, boolean) to authenticated;
-- RLS policies call is_admin()/owns_cook(); anon needs them for the public select policies too.
grant execute on function public.is_admin() to anon;
grant execute on function public.owns_cook(uuid) to anon;

-- ---------- realtime: buyers/cooks get live order updates (RLS applies to postgres_changes) ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.menu_items, public.cooks;
  end if;
end $$;
