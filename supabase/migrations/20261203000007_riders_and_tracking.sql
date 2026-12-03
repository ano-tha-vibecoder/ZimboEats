-- Zimbo Eats: riders (delivery partners) + in-app live tracking.
-- Decided 2026-12-03 (D-27, D-28):
--   * Three roles: students order, cooks cook, riders deliver. A cook may still deliver their own orders,
--     and the buyer may still collect for free.
--   * The cook chooses at acceptance: "I'll deliver" (courier = COOK) or "Get a rider" (courier = RIDER).
--   * Online riders on the campus see the job; the first to accept gets it.
--   * The rider keeps the full drop-off fee, paid by the buyer directly to the rider. Zimbo Eats still takes
--     10% of food only. On rider orders the buyer pays the cook for food only.
--   * Live tracking: fast positions go over private Realtime Broadcast channels (not stored);
--     the latest point per party is kept in order_locations and deleted when the order ends.

-- ---------- enums ----------
create type public.rider_status as enum ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED');
create type public.rider_vehicle as enum ('FOOT', 'BICYCLE', 'MOTORBIKE');
create type public.courier_kind as enum ('COOK', 'RIDER');
create type public.location_party as enum ('BUYER', 'COURIER');

-- ---------- riders ----------
create table public.riders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id),   -- one rider profile per account
  campus_id text not null references public.campuses (id),
  display_name text not null check (length(display_name) between 2 and 40),
  vehicle public.rider_vehicle not null default 'FOOT',
  is_student boolean not null default false,
  is_verified boolean not null default false,
  status public.rider_status not null default 'PENDING_APPROVAL',
  is_online boolean not null default false,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
create index riders_campus_idx on public.riders (campus_id);

create table public.rider_private (
  rider_id uuid primary key references public.riders (id) on delete cascade,
  legal_name text not null,
  phone text not null check (phone ~ '^\+2637[1378][0-9]{7}$'),
  ecocash_number text check (ecocash_number is null or ecocash_number ~ '^\+2637[1378][0-9]{7}$'),
  student_number text,
  review_note text,
  terms_accepted_at timestamptz not null
);

-- ---------- orders: who delivers ----------
alter table public.orders
  add column courier public.courier_kind,                 -- null until accepted, and always null for pickup
  add column rider_id uuid references public.riders (id),
  add column rider_name text,                             -- snapshots, copied in when a rider takes the job
  add column rider_phone text,
  add column rider_payee_number text,                     -- rider's EcoCash for the drop-off fee (optional)
  add column rider_requested_at timestamptz,
  add column rider_assigned_at timestamptz,
  add constraint orders_courier_only_for_delivery check (courier is null or fulfilment = 'DELIVERY'),
  add constraint orders_rider_needs_rider_courier check (rider_id is null or courier = 'RIDER');
create index orders_rider_idx on public.orders (rider_id, created_at desc);
create index orders_open_jobs_idx on public.orders (campus_id, created_at) where courier = 'RIDER' and rider_id is null;

insert into public.order_status_transitions (from_status, to_status, actor_kind, reason_required) values
  ('READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'RIDER', false),   -- rider collected the food from the cook
  ('OUT_FOR_DELIVERY', 'DELIVERED', 'RIDER', false),
  ('OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'RIDER', true);

-- ---------- live tracking ----------
create table public.order_locations (
  order_id uuid not null references public.orders (id) on delete cascade,
  party public.location_party not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m integer check (accuracy_m is null or accuracy_m >= 0),
  heading real,
  speed_mps real,
  updated_at timestamptz not null default now(),
  primary key (order_id, party)            -- latest point only: no movement history is kept
);

-- Optional coordinates so drop spots (hostels, gate, library) can be drawn on the map. Filled during the D-24 walk.
alter table public.drop_spots add column lat double precision, add column lng double precision;

-- ---------- helpers ----------
create or replace function private.owns_rider(p_rider_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.riders r where r.id = p_rider_id and r.owner_id = (select auth.uid()));
$$;

create or replace function private.is_order_party(p_order_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o where o.id = p_order_id and (
      o.buyer_id = (select auth.uid()) or private.owns_cook(o.cook_id)
      or (o.rider_id is not null and private.owns_rider(o.rider_id)) or private.is_admin()));
$$;

-- Is the caller the person delivering this order right now?
create or replace function private.is_courier(p_order public.orders)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_order.courier = 'RIDER' then p_order.rider_id is not null and private.owns_rider(p_order.rider_id)
    when p_order.courier = 'COOK' then private.owns_cook(p_order.cook_id)
    else false end;
$$;

-- Realtime Authorization for the private channels  order:<id>:courier  and  order:<id>:buyer.
-- Every party may listen to both; only the courier may send on :courier and only the buyer on :buyer.
create or replace function private.tracking_topic_allowed(p_topic text, p_send boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_party text;
begin
  if p_topic is null or p_topic !~ '^order:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:(courier|buyer)$' then
    return false;
  end if;
  select * into v_order from public.orders o where o.id = split_part(p_topic, ':', 2)::uuid;
  if not found then return false; end if;
  if not p_send then return private.is_order_party(v_order.id); end if;
  v_party := split_part(p_topic, ':', 3);
  if v_party = 'buyer' then return v_order.buyer_id = (select auth.uid()); end if;
  return private.is_courier(v_order);
end $$;

revoke execute on all functions in schema private from public;
grant execute on function private.owns_rider(uuid) to anon, authenticated;
grant execute on function private.is_order_party(uuid) to authenticated;
grant execute on function private.is_courier(public.orders) to authenticated;
grant execute on function private.tracking_topic_allowed(text, boolean) to authenticated;
-- keep the earlier helpers callable (the blanket revoke above resets them)
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.owns_cook(uuid) to anon, authenticated;

-- ---------- RLS ----------
alter table public.riders enable row level security;
alter table public.rider_private enable row level security;
alter table public.order_locations enable row level security;
revoke all on public.riders, public.rider_private, public.order_locations from anon, authenticated;
grant select on public.riders, public.rider_private, public.order_locations to authenticated;

-- Riders are not public: buyers and cooks only ever see the name/phone snapshot on the order.
create policy "own or admin reads rider" on public.riders for select to authenticated
  using (owner_id = (select auth.uid()) or private.is_admin());
create policy "own or admin reads rider private" on public.rider_private for select to authenticated
  using (private.owns_rider(rider_id) or private.is_admin());
create policy "parties read locations" on public.order_locations for select to authenticated
  using (private.is_order_party(order_id));

-- The assigned rider becomes a party to the order.
drop policy "parties read order" on public.orders;
drop policy "parties read items" on public.order_items;
drop policy "parties read events" on public.order_events;
create policy "parties read order" on public.orders for select to authenticated
  using (buyer_id = (select auth.uid()) or private.owns_cook(cook_id)
         or (rider_id is not null and private.owns_rider(rider_id)) or private.is_admin());
create policy "parties read items" on public.order_items for select to authenticated using (private.is_order_party(order_id));
create policy "parties read events" on public.order_events for select to authenticated using (private.is_order_party(order_id));

-- ---------- transition_order: riders + "a rider is handling it" guard ----------
create or replace function public.transition_order(p_order_id uuid, p_to public.order_status, p_reason text default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_actor public.actor_kind;
  v_rule public.order_status_transitions;
  v_payee text;
  v_line record;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;

  select t.* into v_rule from public.order_status_transitions t
  where t.from_status = v_order.status and t.to_status = p_to
    and ((t.actor_kind = 'BUYER' and v_order.buyer_id = v_uid)
      or (t.actor_kind = 'COOK' and public.owns_cook(v_order.cook_id))
      or (t.actor_kind = 'RIDER' and v_order.courier = 'RIDER' and v_order.rider_id is not null and private.owns_rider(v_order.rider_id))
      or (t.actor_kind = 'ADMIN' and public.is_admin()))
  order by case t.actor_kind when 'BUYER' then 1 when 'COOK' then 2 when 'RIDER' then 3 else 4 end
  limit 1;
  if not found then
    raise exception 'Can''t move this order from % to %.', v_order.status, p_to using errcode = '42501';
  end if;
  v_actor := v_rule.actor_kind;
  if v_rule.reason_required and length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'A reason is required.'; end if;

  if v_actor = 'COOK' and v_order.courier = 'RIDER' and p_to in ('OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED') then
    raise exception 'A rider is delivering this order. Switch to "I''ll deliver" first if no rider has taken it.' using errcode = '42501';
  end if;

  if p_to in ('REJECTED', 'CANCELLED') then
    for v_line in select menu_item_id, qty from public.order_items where order_id = v_order.id and menu_item_id is not null loop
      update public.menu_items set plates_left = plates_left + v_line.qty where id = v_line.menu_item_id and plates_left is not null;
    end loop;
    v_order.payment_status := case when v_order.payment_status = 'CONFIRMED' then 'DISPUTED'::public.payment_status else 'VOID'::public.payment_status end;
    insert into public.payment_events (order_id, kind, actor_id, data) values (v_order.id, 'VOIDED', v_uid, jsonb_build_object('to', p_to));
  end if;

  if p_to = 'ACCEPTED' and v_order.payment_method <> 'CASH' then
    select case when v_order.payment_method = 'ECOCASH_DIRECT' then cp.ecocash_number else cp.innbucks_number end
      into v_payee from public.cook_private cp where cp.cook_id = v_order.cook_id;
    if v_payee is null then raise exception 'Add your % number in settings before accepting wallet orders.', v_order.payment_method; end if;
  end if;

  if p_to = 'DELIVERED' and v_order.payment_method = 'CASH' then
    v_order.payment_status := 'CONFIRMED';
    insert into public.payment_events (order_id, kind, actor_id, data)
    values (v_order.id, 'CASH_COLLECTED', v_uid, jsonb_build_object('amount', v_order.total, 'by', v_actor));
  end if;

  update public.orders set
    status = p_to,
    payment_status = v_order.payment_status,
    payee_number = coalesce(v_payee, payee_number),
    -- delivery orders default to "the cook delivers" until the cook asks for a rider
    courier = case when p_to = 'ACCEPTED' and fulfilment = 'DELIVERY' then coalesce(courier, 'COOK'::public.courier_kind) else courier end,
    accepted_at = case when p_to = 'ACCEPTED' then now() else accepted_at end,
    preparing_at = case when p_to = 'PREPARING' then now() else preparing_at end,
    ready_at = case when p_to = 'READY_FOR_PICKUP' then now() else ready_at end,
    dispatched_at = case when p_to = 'OUT_FOR_DELIVERY' then now() else dispatched_at end,
    delivered_at = case when p_to = 'DELIVERED' then now() else delivered_at end,
    closed_at = case when p_to in ('DELIVERED', 'DELIVERY_FAILED', 'REJECTED', 'CANCELLED') then now() else closed_at end
  where id = v_order.id returning * into v_order;

  insert into public.order_events (order_id, from_status, to_status, actor_kind, actor_id, reason)
  values (v_order.id, v_rule.from_status, p_to, v_actor, v_uid, nullif(trim(coalesce(p_reason, '')), ''));

  if v_actor = 'ADMIN' then
    perform public.log_audit('order.transition', 'order', v_order.id::text, jsonb_build_object('to', p_to, 'reason', p_reason));
  end if;
  return v_order;
end $$;

-- ---------- cook: deliver myself / get a rider ----------
create or replace function public.set_courier(p_order_id uuid, p_use_rider boolean)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found or not public.owns_cook(v_order.cook_id) then raise exception 'Order not found.'; end if;
  if v_order.fulfilment <> 'DELIVERY' then raise exception 'Pickup orders don''t need a rider.'; end if;
  if v_order.status not in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP') then
    raise exception 'You can only change who delivers before the food leaves your kitchen.';
  end if;
  if p_use_rider then
    if v_order.courier = 'RIDER' then return v_order; end if;
    if v_order.payment_method <> 'CASH' and v_order.payment_status in ('AWAITING_CONFIRMATION', 'CONFIRMED') then
      raise exception 'The buyer already paid you including the drop-off fee. Deliver it yourself.';
    end if;
    update public.orders set courier = 'RIDER', rider_requested_at = now() where id = p_order_id returning * into v_order;
  else
    if v_order.rider_id is not null then raise exception 'A rider has already taken this job. Ask them to release it first.'; end if;
    update public.orders set courier = 'COOK', rider_requested_at = null where id = p_order_id returning * into v_order;
  end if;
  return v_order;
end $$;

-- ---------- riders: apply, go online, take jobs ----------
create or replace function public.apply_as_rider(
  p_campus_id text, p_display_name text, p_legal_name text, p_phone text, p_vehicle public.rider_vehicle,
  p_is_student boolean, p_student_number text, p_ecocash text, p_terms boolean
) returns public.riders language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rider public.riders;
  v_phone text := public.normalise_zw_phone(p_phone);
  v_eco text := public.normalise_zw_phone(p_ecocash);
  v_name text := coalesce(nullif(trim(p_display_name), ''), split_part(trim(coalesce(p_legal_name, '')), ' ', 1));
begin
  if v_uid is null or exists (select 1 from auth.users u where u.id = v_uid and u.is_anonymous) then
    raise exception 'Please sign in with your email first.';
  end if;
  if exists (select 1 from public.riders r where r.owner_id = v_uid) then raise exception 'You have already applied.'; end if;
  if not exists (select 1 from public.campuses k where k.id = p_campus_id) then raise exception 'Unknown campus.'; end if;
  if length(trim(coalesce(p_legal_name, ''))) < 3 then raise exception 'Enter your full name.'; end if;
  if length(coalesce(v_name, '')) < 2 then raise exception 'Enter the name buyers will see.'; end if;
  if v_phone is null then raise exception 'Enter a valid WhatsApp number.'; end if;
  if coalesce(p_ecocash, '') <> '' and v_eco is null then raise exception 'EcoCash number is not valid.'; end if;
  if p_is_student and length(trim(coalesce(p_student_number, ''))) < 3 then raise exception 'Student number is required.'; end if;
  if not coalesce(p_terms, false) then raise exception 'Please accept the rider terms.'; end if;

  insert into public.riders (owner_id, campus_id, display_name, vehicle, is_student)
  values (v_uid, p_campus_id, left(v_name, 40), coalesce(p_vehicle, 'FOOT'), coalesce(p_is_student, false))
  returning * into v_rider;
  insert into public.rider_private (rider_id, legal_name, phone, ecocash_number, student_number, terms_accepted_at)
  values (v_rider.id, trim(p_legal_name), v_phone, v_eco, nullif(trim(coalesce(p_student_number, '')), ''), now());
  return v_rider;
end $$;

create or replace function public.admin_review_rider(p_rider_id uuid, p_status public.rider_status, p_note text default null, p_verified boolean default null)
returns public.riders language plpgsql security definer set search_path = '' as $$
declare v_rider public.riders;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_status in ('REJECTED', 'SUSPENDED') and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'A reason is required.'; end if;
  update public.riders set
    status = p_status,
    is_verified = coalesce(p_verified, is_verified),
    is_online = case when p_status = 'APPROVED' then is_online else false end,
    approved_at = case when p_status = 'APPROVED' and approved_at is null then now() else approved_at end
  where id = p_rider_id returning * into v_rider;
  if not found then raise exception 'Rider not found.'; end if;
  update public.rider_private set review_note = p_note where rider_id = p_rider_id;
  perform public.log_audit('rider.review', 'rider', p_rider_id::text, jsonb_build_object('status', p_status, 'note', p_note, 'verified', p_verified));
  return v_rider;
end $$;

create or replace function public.rider_set_online(p_online boolean)
returns public.riders language plpgsql security definer set search_path = '' as $$
declare v_rider public.riders;
begin
  select * into v_rider from public.riders r where r.owner_id = auth.uid() for update;
  if not found then raise exception 'You are not a rider yet.'; end if;
  if p_online and v_rider.status <> 'APPROVED' then raise exception 'You can go online once you are approved.'; end if;
  update public.riders set is_online = p_online where id = v_rider.id returning * into v_rider;
  return v_rider;
end $$;

-- Job board: only what a rider needs to decide. No buyer name/phone/room until they take the job.
create or replace function public.rider_open_jobs()
returns table (
  order_id uuid, code text, cook_name text, pickup_spot text, drop_spot_name text, delivery_fee numeric,
  item_count int, food_subtotal numeric, total numeric, payment_method public.payment_method,
  status public.order_status, requested_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
declare v_rider public.riders;
begin
  select * into v_rider from public.riders r where r.owner_id = auth.uid();
  if not found or v_rider.status <> 'APPROVED' then raise exception 'Riders only.' using errcode = '42501'; end if;
  if not v_rider.is_online then return; end if;
  return query
    select o.id, o.code, o.cook_name, c.pickup_spot, o.drop_spot_name, o.delivery_fee,
           (select coalesce(sum(i.qty), 0)::int from public.order_items i where i.order_id = o.id),
           o.food_subtotal, o.total, o.payment_method, o.status, o.rider_requested_at
    from public.orders o join public.cooks c on c.id = o.cook_id
    where o.campus_id = v_rider.campus_id and o.courier = 'RIDER' and o.rider_id is null
      and o.status in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP')
      and c.owner_id <> v_rider.owner_id
    order by o.rider_requested_at nulls last
    limit 30;
end $$;

create or replace function public.rider_accept_job(p_order_id uuid)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare
  v_rider public.riders;
  v_priv public.rider_private;
  v_order public.orders;
begin
  select * into v_rider from public.riders r where r.owner_id = auth.uid();
  if not found or v_rider.status <> 'APPROVED' then raise exception 'Riders only.' using errcode = '42501'; end if;
  if not v_rider.is_online then raise exception 'Go online to take jobs.'; end if;
  if (select count(*) from public.orders o where o.rider_id = v_rider.id
        and o.status in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY')) >= 2 then
    raise exception 'Finish your current deliveries first (max 2 at a time).';
  end if;

  -- Row lock: two riders tapping at once can't both win.
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found or v_order.campus_id <> v_rider.campus_id then raise exception 'Job not found.'; end if;
  if v_order.courier is distinct from 'RIDER' or v_order.rider_id is not null
     or v_order.status not in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP') then
    raise exception 'Another rider already took this job.';
  end if;
  if exists (select 1 from public.cooks c where c.id = v_order.cook_id and c.owner_id = v_rider.owner_id) then
    raise exception 'You can''t deliver for your own kitchen as a rider.';
  end if;

  select * into v_priv from public.rider_private p where p.rider_id = v_rider.id;
  update public.orders set
    rider_id = v_rider.id, rider_name = v_rider.display_name, rider_phone = v_priv.phone,
    rider_payee_number = v_priv.ecocash_number, rider_assigned_at = now()
  where id = p_order_id returning * into v_order;
  return v_order;
end $$;

create or replace function public.rider_release_job(p_order_id uuid, p_reason text default null)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found or v_order.rider_id is null or not private.owns_rider(v_order.rider_id) then raise exception 'Job not found.'; end if;
  if v_order.status not in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP') then
    raise exception 'You already collected the food. Deliver it, or mark it as couldn''t deliver.';
  end if;
  update public.orders set rider_id = null, rider_name = null, rider_phone = null, rider_payee_number = null,
    rider_assigned_at = null, rider_requested_at = now()
  where id = p_order_id returning * into v_order;
  perform public.log_audit('rider.release', 'order', p_order_id::text, jsonb_build_object('reason', p_reason));
  return v_order;
end $$;

-- ---------- live location ----------
create or replace function public.share_location(
  p_order_id uuid, p_party public.location_party, p_lat double precision, p_lng double precision,
  p_accuracy integer default null, p_heading real default null, p_speed real default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_last timestamptz;
begin
  select * into v_order from public.orders o where o.id = p_order_id;
  if not found then raise exception 'Order not found.'; end if;

  if p_party = 'BUYER' then
    if v_order.buyer_id is distinct from auth.uid() then raise exception 'Not your order.' using errcode = '42501'; end if;
    if v_order.fulfilment <> 'DELIVERY' or v_order.status not in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY') then
      raise exception 'Location sharing is only on while your delivery is active.';
    end if;
  else
    if not private.is_courier(v_order) then
      raise exception 'Only the person delivering can share the delivery location.' using errcode = '42501';
    end if;
    if v_order.status <> 'OUT_FOR_DELIVERY' then raise exception 'Share your location once you are on the way.'; end if;
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid location.';
  end if;

  -- At most one stored point every 3 s per party (live movement goes over Broadcast, not here).
  select l.updated_at into v_last from public.order_locations l where l.order_id = p_order_id and l.party = p_party;
  if v_last is not null and v_last > now() - interval '3 seconds' then return; end if;

  insert into public.order_locations (order_id, party, lat, lng, accuracy_m, heading, speed_mps, updated_at)
  values (p_order_id, p_party, p_lat, p_lng, greatest(p_accuracy, 0), p_heading, p_speed, now())
  on conflict (order_id, party) do update set
    lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m,
    heading = excluded.heading, speed_mps = excluded.speed_mps, updated_at = excluded.updated_at;

  delete from public.order_locations where updated_at < now() - interval '24 hours';   -- safety sweep
end $$;

-- Locations disappear the moment an order ends.
create or replace function public.clear_order_locations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('DELIVERED', 'DELIVERY_FAILED', 'REJECTED', 'CANCELLED') then
    delete from public.order_locations where order_id = new.id;
  end if;
  return new;
end $$;
create trigger orders_clear_locations after update of status on public.orders
  for each row when (new.status is distinct from old.status) execute function public.clear_order_locations();

-- ---------- grants ----------
revoke execute on function public.set_courier(uuid, boolean), public.apply_as_rider(text, text, text, text, public.rider_vehicle, boolean, text, text, boolean),
  public.admin_review_rider(uuid, public.rider_status, text, boolean), public.rider_set_online(boolean), public.rider_open_jobs(),
  public.rider_accept_job(uuid), public.rider_release_job(uuid, text),
  public.share_location(uuid, public.location_party, double precision, double precision, integer, real, real),
  public.clear_order_locations() from public, anon;
grant execute on function public.transition_order(uuid, public.order_status, text) to authenticated;
grant execute on function public.set_courier(uuid, boolean) to authenticated;
grant execute on function public.apply_as_rider(text, text, text, text, public.rider_vehicle, boolean, text, text, boolean) to authenticated;
grant execute on function public.admin_review_rider(uuid, public.rider_status, text, boolean) to authenticated;
grant execute on function public.rider_set_online(boolean) to authenticated;
grant execute on function public.rider_open_jobs() to authenticated;
grant execute on function public.rider_accept_job(uuid) to authenticated;
grant execute on function public.rider_release_job(uuid, text) to authenticated;
grant execute on function public.share_location(uuid, public.location_party, double precision, double precision, integer, real, real) to authenticated;
revoke execute on function public.clear_order_locations() from authenticated;

-- ---------- realtime ----------
do $$ begin
  -- riders see their own profile change (approval / online) live
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.riders;
  end if;
  -- private Broadcast channels for tracking (Supabase only; skipped in local tests)
  if to_regclass('realtime.messages') is not null then
    execute $p$create policy "order parties receive tracking" on realtime.messages for select to authenticated
      using (realtime.messages.extension = 'broadcast' and private.tracking_topic_allowed((select realtime.topic()), false))$p$;
    execute $p$create policy "courier or buyer sends tracking" on realtime.messages for insert to authenticated
      with check (realtime.messages.extension = 'broadcast' and private.tracking_topic_allowed((select realtime.topic()), true))$p$;
  end if;
end $$;
