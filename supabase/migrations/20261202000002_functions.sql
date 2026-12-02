-- Zimbo Eats: helpers, triggers and RPCs.
-- All RPCs are SECURITY DEFINER with an empty search_path (every name fully qualified).
-- They are the ONLY way to create orders or change order/payment status.

-- ---------- helpers ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

create or replace function public.owns_cook(p_cook_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cooks c where c.id = p_cook_id and c.owner_id = auth.uid());
$$;

-- Normalise Zimbabwe mobiles to +2637XXXXXXXX; returns null when invalid.
create or replace function public.normalise_zw_phone(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if d like '263%' then d := substr(d, 4);
  elsif d like '0%' then d := substr(d, 2);
  end if;
  if d ~ '^7[1378][0-9]{7}$' then return '+263' || d; end if;
  return null;
end $$;

-- Open = approved + switched on + inside serving hours in the campus's timezone (handles past-midnight windows).
create or replace function public.cook_is_open(p_cook_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.status = 'APPROVED' and c.accepting_orders and (
      case when c.serves_from <= c.serves_until
        then (now() at time zone k.timezone)::time >= c.serves_from and (now() at time zone k.timezone)::time < c.serves_until
        else (now() at time zone k.timezone)::time >= c.serves_from or (now() at time zone k.timezone)::time < c.serves_until
      end)
    from public.cooks c join public.campuses k on k.id = c.campus_id
    where c.id = p_cook_id), false);
$$;

create or replace function public.gen_order_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := 'ZE-';
    for i in 1..4 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.orders o where o.code = v_code);
  end loop;
  return v_code;
end $$;

create or replace function public.log_audit(p_action text, p_entity text, p_entity_id text, p_data jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, data) values (auth.uid(), p_action, p_entity, p_entity_id, p_data);
$$;

-- ---------- triggers ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();
create trigger menu_items_touch before update on public.menu_items for each row execute function public.touch_updated_at();

-- Every new auth user (including anonymous sign-ins) gets a profile row.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Cooks may edit their listing, but never their own status/verification/commission/ratings.
-- NOT security definer: current_user must be the caller's role ('authenticated'), while
-- RPCs (security definer, owned by postgres) are allowed to update ratings/status.
create or replace function public.guard_cook_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_admin() or current_user in ('postgres', 'service_role', 'supabase_admin') then return new; end if;
  if new.status is distinct from old.status or new.is_verified is distinct from old.is_verified
     or new.commission_rate is distinct from old.commission_rate or new.rating_sum is distinct from old.rating_sum
     or new.rating_count is distinct from old.rating_count or new.owner_id is distinct from old.owner_id
     or new.campus_id is distinct from old.campus_id or new.approved_at is distinct from old.approved_at then
    raise exception 'You can''t change that field.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger cooks_guard before update on public.cooks for each row execute function public.guard_cook_update();

-- ---------- RPC: place_order ----------
-- p_lines: [{"menu_item_id": "...", "qty": 2}, ...]
create or replace function public.place_order(
  p_idempotency_key text,
  p_cook_id uuid,
  p_lines jsonb,
  p_buyer_name text,
  p_buyer_phone text,
  p_fulfilment public.fulfilment,
  p_drop_spot_id text,
  p_drop_details text,
  p_notes text,
  p_payment_method public.payment_method
) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_cook public.cooks;
  v_cook_phone text;
  v_phone text := public.normalise_zw_phone(p_buyer_phone);
  v_fee numeric(10,2) := 0;
  v_spot_name text;
  v_subtotal numeric(10,2) := 0;
  v_max_active int;
  v_line record;
  v_item public.menu_items;
begin
  if v_uid is null then raise exception 'Please sign in to order.' using errcode = '28000'; end if;
  if coalesce(length(p_idempotency_key), 0) < 8 then raise exception 'Missing idempotency key.'; end if;

  -- Idempotent: the same key from the same buyer returns the original order.
  select * into v_order from public.orders o where o.buyer_id = v_uid and o.idempotency_key = p_idempotency_key;
  if found then return v_order; end if;

  if exists (select 1 from public.profiles p where p.id = v_uid and p.is_suspended) then
    raise exception 'Your account is suspended. Contact support.';
  end if;

  select (value #>> '{}')::int into v_max_active from public.platform_settings where key = 'max_active_orders_per_buyer';
  if (select count(*) from public.orders o where o.buyer_id = v_uid
        and o.status in ('PENDING', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY')) >= coalesce(v_max_active, 2) then
    raise exception 'You already have % active orders. Wait for one to finish first.', coalesce(v_max_active, 2);
  end if;

  select * into v_cook from public.cooks c where c.id = p_cook_id for share;
  if not found or v_cook.status <> 'APPROVED' then raise exception 'This cook is not available.'; end if;
  if not public.cook_is_open(p_cook_id) then raise exception '% is not taking orders right now.', v_cook.display_name; end if;
  if not (p_payment_method = any (v_cook.payment_methods)) then raise exception 'Payment method not accepted by this cook.'; end if;
  if v_cook.owner_id = v_uid then raise exception 'You can''t order from your own kitchen.'; end if;
  if v_phone is null then raise exception 'Enter a valid Zimbabwe mobile number, e.g. 077 123 4567.'; end if;
  if length(trim(coalesce(p_buyer_name, ''))) < 2 then raise exception 'Enter your name so the cook knows who to look for.'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Your cart is empty.'; end if;
  if jsonb_array_length(p_lines) > 20 then raise exception 'Too many items in one order.'; end if;

  select cp.phone into v_cook_phone from public.cook_private cp where cp.cook_id = v_cook.id;

  if p_fulfilment = 'DELIVERY' then
    select o.fee, s.name into v_fee, v_spot_name
    from public.cook_delivery_options o join public.drop_spots s on s.id = o.drop_spot_id
    where o.cook_id = v_cook.id and o.drop_spot_id = p_drop_spot_id and s.active;
    if not found then raise exception 'This cook doesn''t deliver to that spot.'; end if;
    if length(trim(coalesce(p_drop_details, ''))) < 2 then raise exception 'Tell the cook exactly where to find you.'; end if;
  else
    if not v_cook.allows_pickup then raise exception 'This cook only delivers.'; end if;
    v_spot_name := v_cook.pickup_spot;
  end if;

  insert into public.orders (
    code, idempotency_key, buyer_id, campus_id, cook_id, cook_name, cook_phone, buyer_name, buyer_phone,
    fulfilment, drop_spot_id, drop_spot_name, drop_details, notes,
    food_subtotal, delivery_fee, total, commission_rate, commission_amount,
    payment_method, payment_status, status
  ) values (
    public.gen_order_code(), p_idempotency_key, v_uid, v_cook.campus_id, v_cook.id, v_cook.display_name, coalesce(v_cook_phone, ''),
    trim(p_buyer_name), v_phone, p_fulfilment,
    case when p_fulfilment = 'DELIVERY' then p_drop_spot_id end, v_spot_name,
    case when p_fulfilment = 'DELIVERY' then left(trim(coalesce(p_drop_details, '')), 200) else '' end,
    left(trim(coalesce(p_notes, '')), 300),
    0.01, v_fee, 0.01 + v_fee, v_cook.commission_rate, 0,   -- placeholders; real totals set below
    p_payment_method,
    case when p_payment_method = 'CASH' then 'CASH_DUE'::public.payment_status else 'AWAITING_TRANSFER'::public.payment_status end,
    'PENDING'
  ) returning * into v_order;

  -- Validate each line against the LIVE menu (row-locked), snapshot price, reserve plates.
  for v_line in
    select (l ->> 'menu_item_id')::uuid as menu_item_id, sum((l ->> 'qty')::int) as qty
    from jsonb_array_elements(p_lines) l group by 1 order by 1
  loop
    if v_line.qty is null or v_line.qty < 1 or v_line.qty > 50 then raise exception 'Invalid quantity.'; end if;
    select * into v_item from public.menu_items m where m.id = v_line.menu_item_id and m.cook_id = v_cook.id for update;
    if not found or not v_item.available then
      raise exception '% is no longer available.', coalesce(v_item.name, 'An item');
    end if;
    if v_item.plates_left is not null then
      if v_item.plates_left < v_line.qty then
        raise exception 'Only % plate(s) of % left.', v_item.plates_left, v_item.name;
      end if;
      update public.menu_items set plates_left = plates_left - v_line.qty where id = v_item.id;
    end if;
    insert into public.order_items (order_id, menu_item_id, name, emoji, unit_price, qty)
    values (v_order.id, v_item.id, v_item.name, v_item.emoji, v_item.price, v_line.qty);
    v_subtotal := v_subtotal + v_item.price * v_line.qty;
  end loop;

  update public.orders set
    food_subtotal = v_subtotal,
    total = v_subtotal + v_fee,
    commission_amount = round(v_subtotal * v_cook.commission_rate, 2)   -- numeric round = half away from zero
  where id = v_order.id returning * into v_order;

  insert into public.order_events (order_id, from_status, to_status, actor_kind, actor_id)
  values (v_order.id, null, 'PENDING', 'BUYER', v_uid);

  update public.profiles set full_name = coalesce(full_name, trim(p_buyer_name)), phone = coalesce(phone, v_phone) where id = v_uid;
  return v_order;
end $$;

-- ---------- RPC: transition_order ----------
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

  -- Pick the first role the caller holds that has a rule for this move.
  select t.* into v_rule from public.order_status_transitions t
  where t.from_status = v_order.status and t.to_status = p_to
    and ((t.actor_kind = 'BUYER' and v_order.buyer_id = v_uid)
      or (t.actor_kind = 'COOK' and public.owns_cook(v_order.cook_id))
      or (t.actor_kind = 'ADMIN' and public.is_admin()))
  order by case t.actor_kind when 'BUYER' then 1 when 'COOK' then 2 else 3 end
  limit 1;
  if not found then
    raise exception 'Can''t move this order from % to %.', v_order.status, p_to using errcode = '42501';
  end if;
  v_actor := v_rule.actor_kind;
  if v_rule.reason_required and length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'A reason is required.'; end if;

  if p_to in ('REJECTED', 'CANCELLED') then
    for v_line in select menu_item_id, qty from public.order_items where order_id = v_order.id and menu_item_id is not null loop
      update public.menu_items set plates_left = plates_left + v_line.qty where id = v_line.menu_item_id and plates_left is not null;
    end loop;
    -- A wallet payment the cook already confirmed must be refunded → flag as DISPUTED for support.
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
    insert into public.payment_events (order_id, kind, actor_id, data) values (v_order.id, 'CASH_COLLECTED', v_uid, jsonb_build_object('amount', v_order.total));
  end if;

  update public.orders set
    status = p_to,
    payment_status = v_order.payment_status,
    payee_number = coalesce(v_payee, payee_number),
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

-- ---------- RPC: wallet payments (never a confirmation by itself) ----------
create or replace function public.submit_payment_reference(p_order_id uuid, p_reference text)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders o where o.id = p_order_id and o.buyer_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_order.payment_method = 'CASH' then raise exception 'Not a wallet order.'; end if;
  if v_order.status not in ('ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY') then
    raise exception 'Pay only after the cook accepts your order.';
  end if;
  if v_order.payment_status not in ('AWAITING_TRANSFER', 'DISPUTED') then raise exception 'Payment already submitted.'; end if;
  if length(trim(coalesce(p_reference, ''))) not between 4 and 60 then raise exception 'Enter the transaction reference from your SMS.'; end if;

  update public.orders set payment_reference = trim(p_reference), payment_status = 'AWAITING_CONFIRMATION'
  where id = p_order_id returning * into v_order;
  insert into public.payment_events (order_id, kind, actor_id, data)
  values (p_order_id, 'REFERENCE_SUBMITTED', auth.uid(), jsonb_build_object('reference', trim(p_reference)));
  return v_order;
end $$;

create or replace function public.cook_confirm_payment(p_order_id uuid, p_received boolean)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found or not public.owns_cook(v_order.cook_id) then raise exception 'Order not found.'; end if;
  if v_order.payment_status <> 'AWAITING_CONFIRMATION' then raise exception 'Nothing to confirm.'; end if;

  update public.orders set payment_status = case when p_received then 'CONFIRMED'::public.payment_status else 'DISPUTED'::public.payment_status end
  where id = p_order_id returning * into v_order;
  insert into public.payment_events (order_id, kind, actor_id)
  values (p_order_id, case when p_received then 'COOK_CONFIRMED' else 'COOK_DISPUTED' end, auth.uid());
  return v_order;
end $$;

-- ---------- RPC: ratings ----------
create or replace function public.rate_order(p_order_id uuid, p_rating int, p_review text default null)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  select * into v_order from public.orders o where o.id = p_order_id and o.buyer_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_order.status <> 'DELIVERED' then raise exception 'You can rate delivered orders only.'; end if;
  if v_order.rating is not null then raise exception 'Already rated.'; end if;
  if v_order.delivered_at < now() - interval '14 days' then raise exception 'Ratings close 14 days after delivery.'; end if;
  if p_rating not between 1 and 5 then raise exception 'Rating must be 1–5.'; end if;

  update public.orders set rating = p_rating, review = nullif(left(trim(coalesce(p_review, '')), 500), '')
  where id = p_order_id returning * into v_order;
  update public.cooks set rating_sum = rating_sum + p_rating, rating_count = rating_count + 1 where id = v_order.cook_id;
  return v_order;
end $$;

-- ---------- RPC: cook application & admin review ----------
create or replace function public.apply_as_cook(
  p_campus_id text, p_display_name text, p_legal_name text, p_phone text, p_is_student boolean,
  p_student_number text, p_what_you_cook text, p_pickup_spot text, p_ecocash text,
  p_hygiene_pledge boolean, p_terms boolean
) returns public.cooks language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_cook public.cooks;
  v_phone text := public.normalise_zw_phone(p_phone);
  v_eco text := nullif(public.normalise_zw_phone(p_ecocash), '');
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if exists (select 1 from public.cooks c where c.owner_id = v_uid) then raise exception 'You have already applied.'; end if;
  if not exists (select 1 from public.campuses k where k.id = p_campus_id) then raise exception 'Unknown campus.'; end if;
  if v_phone is null then raise exception 'Enter a valid WhatsApp number.'; end if;
  if coalesce(p_ecocash, '') <> '' and v_eco is null then raise exception 'EcoCash number is not valid.'; end if;
  if not coalesce(p_hygiene_pledge, false) or not coalesce(p_terms, false) then raise exception 'Please accept the hygiene pledge and terms.'; end if;
  if p_is_student and length(trim(coalesce(p_student_number, ''))) < 3 then raise exception 'Student number is required.'; end if;

  insert into public.cooks (owner_id, campus_id, display_name, owner_first_name, is_student, pickup_spot, payment_methods)
  values (v_uid, p_campus_id, trim(p_display_name), split_part(trim(p_legal_name), ' ', 1), coalesce(p_is_student, false), trim(coalesce(p_pickup_spot, '')),
          case when v_eco is null then '{CASH}'::public.payment_method[] else '{CASH,ECOCASH_DIRECT}'::public.payment_method[] end)
  returning * into v_cook;

  insert into public.cook_private (cook_id, legal_name, phone, student_number, ecocash_number, what_you_cook, hygiene_pledge_at, terms_accepted_at)
  values (v_cook.id, trim(p_legal_name), v_phone, nullif(trim(coalesce(p_student_number, '')), ''), v_eco, trim(coalesce(p_what_you_cook, '')), now(), now());
  return v_cook;
end $$;

create or replace function public.admin_review_cook(p_cook_id uuid, p_status public.cook_status, p_note text default null, p_verified boolean default null)
returns public.cooks language plpgsql security definer set search_path = '' as $$
declare v_cook public.cooks;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_status in ('REJECTED', 'SUSPENDED') and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'A reason is required.'; end if;
  update public.cooks set
    status = p_status,
    is_verified = coalesce(p_verified, is_verified),
    accepting_orders = case when p_status = 'APPROVED' then accepting_orders else false end,
    approved_at = case when p_status = 'APPROVED' and approved_at is null then now() else approved_at end
  where id = p_cook_id returning * into v_cook;
  if not found then raise exception 'Cook not found.'; end if;
  update public.cook_private set review_note = p_note where cook_id = p_cook_id;
  perform public.log_audit('cook.review', 'cook', p_cook_id::text, jsonb_build_object('status', p_status, 'note', p_note, 'verified', p_verified));
  return v_cook;
end $$;
