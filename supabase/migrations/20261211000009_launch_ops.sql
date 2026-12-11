-- Zimbo Eats: launch operations (2026-12-11).
--   1. Everyone signs in with email. Anonymous accounts can browse but can't order; plus an hourly order cap.
--   2. Admin tools: rescue stuck orders, settle payment disputes, suspend buyers, handle complaints.
--   3. Weekly commission statements (D-03): cooks see what they owe; admins record payments; kitchens
--      pause automatically once the oldest unpaid week is more than 14 days past its due date.
--   4. Push notifications (D-07): an outbox that an Edge Function (`send-push`) delivers as Web Push,
--      so cooks hear about new orders with the app closed. Admins are alerted when an order sits for 5 min.
-- Supabase-only pieces (pg_net, pg_cron, Vault) are optional: without them notifications are only queued.

-- =====================================================================================
-- 1. Email accounts only + abuse limits
-- =====================================================================================
insert into public.platform_settings (key, value) values
  ('max_orders_per_buyer_per_hour', '6'),
  ('commission_grace_days', '14'),
  ('commission_pay_to', 'null')          -- e.g. '"EcoCash 077 123 4567 (Zimbo Eats)"', shown on the cook's statement
on conflict (key) do nothing;

alter table public.cooks
  add column commission_hold boolean not null default false,
  add column commission_hold_since timestamptz;
alter table public.orders add column escalated_at timestamptz;

-- Runs inside place_order (and any other insert path). Keeps those rules in one place.
create or replace function private.guard_order_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_max int;
  v_cook public.cooks;
begin
  if exists (select 1 from auth.users u where u.id = new.buyer_id and u.is_anonymous) then
    raise exception 'Sign in with your email to order.' using errcode = '28000';
  end if;
  select (value #>> '{}')::int into v_max from public.platform_settings where key = 'max_orders_per_buyer_per_hour';
  if (select count(*) from public.orders o where o.buyer_id = new.buyer_id and o.created_at > now() - interval '1 hour') >= coalesce(v_max, 6) then
    raise exception 'Too many orders in the last hour. Try again a bit later.';
  end if;
  select * into v_cook from public.cooks c where c.id = new.cook_id;
  if v_cook.commission_hold then
    raise exception '% is not taking orders right now.', v_cook.display_name;
  end if;
  return new;
end $$;
create trigger orders_guard_insert before insert on public.orders for each row execute function private.guard_order_insert();

-- Cooks still can't touch status/verification/commission fields, now including the commission hold,
-- and can't switch orders back on while their kitchen is paused for unpaid fees.
create or replace function public.guard_cook_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if private.is_admin() or current_user in ('postgres', 'service_role', 'supabase_admin') then return new; end if;
  if new.status is distinct from old.status or new.is_verified is distinct from old.is_verified
     or new.commission_rate is distinct from old.commission_rate or new.rating_sum is distinct from old.rating_sum
     or new.rating_count is distinct from old.rating_count or new.owner_id is distinct from old.owner_id
     or new.campus_id is distinct from old.campus_id or new.approved_at is distinct from old.approved_at
     or new.commission_hold is distinct from old.commission_hold or new.commission_hold_since is distinct from old.commission_hold_since then
    raise exception 'You can''t change that field.' using errcode = '42501';
  end if;
  if new.commission_hold and new.accepting_orders and not old.accepting_orders then
    raise exception 'Your kitchen is paused until the Zimbo Eats fee is settled. See Earnings.' using errcode = '42501';
  end if;
  return new;
end $$;

-- =====================================================================================
-- 2. Admin tools
-- =====================================================================================
-- Rescue stuck orders: an admin can close an order that is already on its way (always with a reason).
insert into public.order_status_transitions (from_status, to_status, actor_kind, reason_required) values
  ('READY_FOR_PICKUP', 'DELIVERED', 'ADMIN', true),
  ('OUT_FOR_DELIVERY', 'DELIVERED', 'ADMIN', true),
  ('OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'ADMIN', true),
  ('OUT_FOR_DELIVERY', 'CANCELLED', 'ADMIN', true)
on conflict do nothing;

-- Settle a wallet payment the cook disputed (or a confirmed payment on a cancelled order = refund question).
create or replace function public.admin_resolve_payment(p_order_id uuid, p_outcome public.payment_status, p_note text)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_order public.orders;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_outcome not in ('CONFIRMED', 'VOID') then raise exception 'Outcome must be CONFIRMED (cook was paid) or VOID (refunded / never paid).'; end if;
  if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Write what you checked (e.g. "saw the EcoCash SMS").'; end if;
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_order.payment_status not in ('DISPUTED', 'AWAITING_CONFIRMATION') then raise exception 'Nothing to resolve on this payment.'; end if;
  update public.orders set payment_status = p_outcome where id = p_order_id returning * into v_order;
  insert into public.payment_events (order_id, kind, actor_id, data)
  values (p_order_id, 'ADMIN_RESOLVED', auth.uid(), jsonb_build_object('outcome', p_outcome, 'note', trim(p_note)));
  perform public.log_audit('payment.resolve', 'order', p_order_id::text, jsonb_build_object('outcome', p_outcome, 'note', trim(p_note)));
  return v_order;
end $$;

create or replace function public.admin_set_buyer_suspended(p_user_id uuid, p_suspended boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if length(trim(coalesce(p_note, ''))) < 3 then raise exception 'A reason is required.'; end if;
  update public.profiles set is_suspended = p_suspended where id = p_user_id;
  if not found then raise exception 'User not found.'; end if;
  perform public.log_audit(case when p_suspended then 'buyer.suspend' else 'buyer.reinstate' end, 'profile', p_user_id::text, jsonb_build_object('note', trim(p_note)));
end $$;

-- ---------- complaints: buyers file through an RPC, admins answer through an RPC ----------
drop policy "buyer files complaint on own order" on public.complaints;
drop policy "admin handles complaints" on public.complaints;
revoke insert, update on public.complaints from authenticated;
create unique index complaints_one_open_per_order on public.complaints (order_id) where status in ('OPEN', 'IN_PROGRESS');

create or replace function public.file_complaint(p_order_id uuid, p_category public.complaint_category, p_description text)
returns public.complaints language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_row public.complaints;
begin
  select * into v_order from public.orders o where o.id = p_order_id and o.buyer_id = auth.uid();
  if not found then raise exception 'Order not found.'; end if;
  if v_order.created_at < now() - interval '7 days' then raise exception 'Problems must be reported within 7 days of the order.'; end if;
  if length(trim(coalesce(p_description, ''))) not between 5 and 1000 then raise exception 'Tell us what went wrong (at least a few words).'; end if;
  if exists (select 1 from public.complaints c where c.order_id = p_order_id and c.status in ('OPEN', 'IN_PROGRESS')) then
    raise exception 'You already reported a problem with this order. We''ll get back to you.';
  end if;
  insert into public.complaints (order_id, buyer_id, category, description)
  values (p_order_id, auth.uid(), p_category, trim(p_description)) returning * into v_row;
  return v_row;
end $$;

-- RESOLVED = upheld (counts against the cook, D-26); REJECTED = not upheld.
create or replace function public.admin_update_complaint(p_id uuid, p_status public.complaint_status, p_response text)
returns public.complaints language plpgsql security definer set search_path = '' as $$
declare v_row public.complaints;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_status in ('RESOLVED', 'REJECTED') and length(trim(coalesce(p_response, ''))) < 3 then raise exception 'Write a reply to the buyer.'; end if;
  update public.complaints set
    status = p_status,
    admin_response = coalesce(nullif(trim(coalesce(p_response, '')), ''), admin_response),
    resolved_at = case when p_status in ('RESOLVED', 'REJECTED') then now() else null end
  where id = p_id returning * into v_row;
  if not found then raise exception 'Complaint not found.'; end if;
  perform public.log_audit('complaint.update', 'complaint', p_id::text, jsonb_build_object('status', p_status));
  return v_row;
end $$;

-- =====================================================================================
-- 3. Commission statements + automatic pause (D-03)
-- Weeks run Monday–Sunday in the campus timezone. A week's statement is due the Thursday after it ends
-- (week start + 10 days). Payments pay off the oldest weeks first.
-- =====================================================================================
create table public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references public.cooks (id),
  amount numeric(10,2) not null check (amount > 0 and amount <= 10000),
  method text not null check (method in ('ECOCASH', 'INNBUCKS', 'CASH', 'BANK', 'WAIVER')),
  reference text,
  note text,
  received_at timestamptz not null default now(),
  recorded_by uuid,
  created_at timestamptz not null default now()
);
create index commission_payments_cook_idx on public.commission_payments (cook_id, received_at);
alter table public.commission_payments enable row level security;
revoke all on public.commission_payments from anon, authenticated;
grant select on public.commission_payments to authenticated;
create policy "cook or admin reads commission payments" on public.commission_payments for select to authenticated
  using (private.owns_cook(cook_id) or private.is_admin());

create or replace function private.commission_summary(p_cook_id uuid)
returns table (owed numeric, paid numeric, balance numeric, due_now numeric, oldest_unpaid_week date, due_date date, days_overdue int)
language sql stable security definer set search_path = '' as $$
  with tz as (
    select k.timezone from public.cooks c join public.campuses k on k.id = c.campus_id where c.id = p_cook_id
  ), today as (
    select (now() at time zone (select timezone from tz))::date d
  ), weeks as (
    select date_trunc('week', o.delivered_at at time zone (select timezone from tz))::date wk, sum(o.commission_amount) c
    from public.orders o where o.cook_id = p_cook_id and o.status = 'DELIVERED' group by 1
  ), p as (
    select coalesce(sum(amount), 0) total from public.commission_payments where cook_id = p_cook_id
  ), cum as (
    select wk, c, sum(c) over (order by wk) running from weeks
  ), oldest as (
    select min(wk) wk from cum where running > (select total from p)
  )
  select
    coalesce((select sum(c) from weeks), 0),
    (select total from p),
    coalesce((select sum(c) from weeks), 0) - (select total from p),
    greatest(coalesce((select sum(c) from weeks where wk + 7 <= (select d from today)), 0) - (select total from p), 0),
    (select wk from oldest),
    (select wk + 10 from oldest),
    greatest(coalesce((select d from today) - (select wk + 10 from oldest), 0), 0);
$$;

-- Pause or un-pause one kitchen. Pausing also switches orders off; un-pausing leaves that to the cook.
create or replace function private.refresh_commission_hold(p_cook_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_grace int;
  v_over int;
  v_hold boolean;
begin
  select (value #>> '{}')::int into v_grace from public.platform_settings where key = 'commission_grace_days';
  select days_overdue into v_over from private.commission_summary(p_cook_id);
  v_hold := coalesce(v_over, 0) > coalesce(v_grace, 14);
  update public.cooks set
    commission_hold = v_hold,
    commission_hold_since = case when v_hold then coalesce(commission_hold_since, now()) end,
    accepting_orders = case when v_hold then false else accepting_orders end
  where id = p_cook_id and commission_hold is distinct from v_hold;
  return v_hold;
end $$;

create or replace function private.refresh_all_commission_holds()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.cooks where status in ('APPROVED', 'SUSPENDED') loop
    if private.refresh_commission_hold(r.id) then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function public.cook_commission_statement(p_cook_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
  v_s record;
begin
  if not (public.owns_cook(p_cook_id) or public.is_admin()) then raise exception 'Not your kitchen.' using errcode = '42501'; end if;
  select k.timezone into v_tz from public.cooks c join public.campuses k on k.id = c.campus_id where c.id = p_cook_id;
  select * into v_s from private.commission_summary(p_cook_id);
  return jsonb_build_object(
    'owed', v_s.owed, 'paid', v_s.paid, 'balance', v_s.balance, 'due_now', v_s.due_now,
    'oldest_unpaid_week', v_s.oldest_unpaid_week, 'due_date', v_s.due_date, 'days_overdue', v_s.days_overdue,
    'grace_days', (select (value #>> '{}')::int from public.platform_settings where key = 'commission_grace_days'),
    'on_hold', (select commission_hold from public.cooks where id = p_cook_id),
    'pay_to', (select value #>> '{}' from public.platform_settings where key = 'commission_pay_to'),
    'weeks', coalesce((
      select jsonb_agg(w order by w.week_start desc) from (
        select date_trunc('week', o.delivered_at at time zone v_tz)::date week_start, count(*)::int orders,
               sum(o.food_subtotal) food, sum(o.commission_amount) commission
        from public.orders o where o.cook_id = p_cook_id and o.status = 'DELIVERED'
        group by 1 order by 1 desc limit 12) w), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('amount', cp.amount, 'method', cp.method, 'reference', cp.reference, 'received_at', cp.received_at) order by cp.received_at desc)
      from (select * from public.commission_payments where cook_id = p_cook_id order by received_at desc limit 10) cp), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_commission_overview()
returns table (cook_id uuid, display_name text, campus_id text, status public.cook_status, owed numeric, paid numeric, balance numeric,
               due_now numeric, days_overdue int, on_hold boolean, upheld_complaints int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  return query
    select c.id, c.display_name, c.campus_id, c.status, s.owed, s.paid, s.balance, s.due_now, s.days_overdue, c.commission_hold,
           (select count(*)::int from public.complaints x join public.orders o on o.id = x.order_id where o.cook_id = c.id and x.status = 'RESOLVED')
    from public.cooks c cross join lateral private.commission_summary(c.id) s
    where c.status in ('APPROVED', 'SUSPENDED')
    order by s.days_overdue desc, s.balance desc;
end $$;

create or replace function public.admin_record_commission_payment(p_cook_id uuid, p_amount numeric, p_method text, p_reference text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if not exists (select 1 from public.cooks where id = p_cook_id) then raise exception 'Cook not found.'; end if;
  if p_method <> 'WAIVER' and length(trim(coalesce(p_reference, ''))) < 3 then raise exception 'Enter the payment reference.'; end if;
  insert into public.commission_payments (cook_id, amount, method, reference, note, recorded_by)
  values (p_cook_id, round(p_amount, 2), p_method, nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;
  perform private.refresh_commission_hold(p_cook_id);
  perform public.log_audit('commission.payment', 'cook', p_cook_id::text, jsonb_build_object('amount', p_amount, 'method', p_method, 'reference', p_reference));
  return public.cook_commission_statement(p_cook_id);
end $$;

create or replace function public.admin_refresh_commission_holds()
returns int language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  return private.refresh_all_commission_holds();
end $$;

-- =====================================================================================
-- 4. Push notifications
-- =====================================================================================
create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 40 and 200),
  auth text not null check (length(auth) between 10 and 100),
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
create policy "own push subscriptions" on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));

-- Outbox: the Edge Function reads it with the service role. Clients never see it.
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null,
  url text not null default '/',
  tag text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  error text
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unsent_idx on public.notifications (created_at) where sent_at is null;
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;

-- One device = one subscription row; if another account signs in on the same phone, the row moves to them.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, last_seen_at = now();
end $$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Ask the Edge Function to deliver one notification. Needs pg_net + two Vault secrets:
--   ze_project_url  = https://<ref>.supabase.co      ze_push_secret = same value as the function's PUSH_WEBHOOK_SECRET
-- Never fails the caller: a missing piece just leaves the row queued (sent_at null).
create or replace function private.dispatch_push(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then return; end if;
  execute $q$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'ze_project_url') || '/functions/v1/send-push',
      body := jsonb_build_object('id', $1),
      headers := jsonb_build_object('Content-Type', 'application/json',
                   'x-push-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ze_push_secret')),
      timeout_milliseconds := 5000)
  $q$ using p_id;
exception when others then
  raise warning 'push dispatch failed for notification %: %', p_id, sqlerrm;
end $$;

-- Queue a notification for one user, unless they are the one who caused it or have no device registered.
create or replace function private.notify(p_user uuid, p_title text, p_body text, p_url text, p_tag text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = p_user) then return; end if;
  insert into public.notifications (user_id, title, body, url, tag) values (p_user, p_title, p_body, p_url, p_tag) returning id into v_id;
  perform private.dispatch_push(v_id);
end $$;

create or replace function private.order_notifications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_cook_owner uuid;
  v_rider_owner uuid;
  v_where text;
  r record;
begin
  select owner_id into v_cook_owner from public.cooks where id = new.cook_id;
  v_where := case when new.fulfilment = 'DELIVERY' then 'to ' || new.drop_spot_name else 'pickup' end;

  -- New order. Runs inside place_order's transaction: if the order fails later, the alert is rolled back too,
  -- and pg_net only sends after commit. Totals aren't final yet at insert time, so the alert doesn't quote one.
  if tg_op = 'INSERT' then
    perform private.notify(v_cook_owner, 'New order ' || new.code, new.buyer_name || ' · ' || v_where || '. Tap to accept.', '/cook', 'order-' || new.id);
    return new;
  end if;

  if new.status is distinct from old.status then
    case new.status
      when 'ACCEPTED' then
        perform private.notify(new.buyer_id, new.cook_name || ' accepted your order',
          case when new.payment_method = 'CASH' then 'It''s being prepared. Pay cash when it arrives.'
               else 'Send your payment now so they can start cooking.' end, '/order/' || new.id, 'order-' || new.id);
      when 'REJECTED' then
        perform private.notify(new.buyer_id, 'Order ' || new.code || ' was declined', 'Open the app to see why and order elsewhere.', '/order/' || new.id, 'order-' || new.id);
      when 'READY_FOR_PICKUP' then
        if new.fulfilment = 'PICKUP' then
          perform private.notify(new.buyer_id, 'Ready to collect', 'Collect order ' || new.code || ' at ' || new.drop_spot_name || '.', '/order/' || new.id, 'order-' || new.id);
        end if;
      when 'OUT_FOR_DELIVERY' then
        perform private.notify(new.buyer_id, 'Your food is on the way', 'Track it live in the app.', '/order/' || new.id, 'order-' || new.id);
      when 'DELIVERED' then
        perform private.notify(new.buyer_id, 'Delivered. Enjoy!', 'Tap to rate ' || new.cook_name || '.', '/order/' || new.id, 'order-' || new.id);
      when 'CANCELLED' then
        perform private.notify(v_cook_owner, 'Order ' || new.code || ' was cancelled', 'Don''t cook it.', '/cook', 'order-' || new.id);
        perform private.notify(new.buyer_id, 'Order ' || new.code || ' was cancelled', 'Open the app for details.', '/order/' || new.id, 'order-' || new.id);
      when 'DELIVERY_FAILED' then
        perform private.notify(new.buyer_id, 'Delivery failed', 'Open the app for details.', '/order/' || new.id, 'order-' || new.id);
      else null;
    end case;
  end if;

  if new.payment_status = 'AWAITING_CONFIRMATION' and old.payment_status is distinct from new.payment_status then
    perform private.notify(v_cook_owner, 'Payment sent for ' || new.code, 'Check your ' ||
      case when new.payment_method = 'INNBUCKS_DIRECT' then 'InnBucks' else 'EcoCash' end || ' and confirm.', '/cook', 'pay-' || new.id);
  end if;

  -- A job was posted to riders: tell every online, approved rider on the campus.
  if new.courier = 'RIDER' and new.rider_id is null and new.rider_requested_at is distinct from old.rider_requested_at then
    for r in select owner_id from public.riders where campus_id = new.campus_id and status = 'APPROVED' and is_online loop
      perform private.notify(r.owner_id, 'New delivery job · $' || to_char(new.delivery_fee, 'FM990.00'),
        'Collect from ' || new.cook_name || ', drop ' || v_where || '.', '/rider', 'job-' || new.id);
    end loop;
  end if;

  if new.rider_id is not null and old.rider_id is null then
    select owner_id into v_rider_owner from public.riders where id = new.rider_id;
    perform private.notify(v_cook_owner, coalesce(new.rider_name, 'A rider') || ' is coming for ' || new.code, 'Have it packed and ready.', '/cook', 'order-' || new.id);
  end if;
  return new;
end $$;
create trigger orders_notify after insert or update on public.orders for each row execute function private.order_notifications();

-- D-07: an order nobody accepted for 5 minutes → alert every admin (once).
create or replace function private.escalate_stale_orders()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; a record; n int := 0;
begin
  for r in select * from public.orders where status = 'PENDING' and escalated_at is null and created_at < now() - interval '5 minutes' for update skip locked loop
    update public.orders set escalated_at = now() where id = r.id;
    for a in select user_id from public.admins loop
      perform private.notify(a.user_id, 'Order ' || r.code || ' not accepted for 5 min', r.cook_name || ' hasn''t responded. Call them.', '/admin', 'stale-' || r.id);
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Retry anything that didn't go out (Edge Function down, cold start timeout). Gives up after 3 tries / 1 hour.
create or replace function private.retry_unsent_push()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.notifications
           where sent_at is null and attempts < 3 and created_at > now() - interval '1 hour' and created_at < now() - interval '1 minute' loop
    perform private.dispatch_push(r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- =====================================================================================
-- Grants
-- =====================================================================================
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.owns_cook(uuid) to anon, authenticated;
grant execute on function private.owns_rider(uuid) to anon, authenticated;
grant execute on function private.is_order_party(uuid) to authenticated;
grant execute on function private.is_courier(public.orders) to authenticated;
grant execute on function private.tracking_topic_allowed(text, boolean) to authenticated;
grant execute on function private.owns_cook_folder(text) to authenticated;

revoke execute on function public.admin_resolve_payment(uuid, public.payment_status, text), public.admin_set_buyer_suspended(uuid, boolean, text),
  public.file_complaint(uuid, public.complaint_category, text), public.admin_update_complaint(uuid, public.complaint_status, text),
  public.cook_commission_statement(uuid), public.admin_commission_overview(), public.admin_record_commission_payment(uuid, numeric, text, text, text),
  public.admin_refresh_commission_holds(), public.save_push_subscription(text, text, text, text), public.delete_push_subscription(text)
  from public, anon;
grant execute on function public.admin_resolve_payment(uuid, public.payment_status, text), public.admin_set_buyer_suspended(uuid, boolean, text),
  public.file_complaint(uuid, public.complaint_category, text), public.admin_update_complaint(uuid, public.complaint_status, text),
  public.cook_commission_statement(uuid), public.admin_commission_overview(), public.admin_record_commission_payment(uuid, numeric, text, text, text),
  public.admin_refresh_commission_holds(), public.save_push_subscription(text, text, text, text), public.delete_push_subscription(text)
  to authenticated;

-- =====================================================================================
-- Supabase-only: extensions + schedules (skipped where unavailable, e.g. local tests)
-- =====================================================================================
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('ze-escalate-stale-orders', '* * * * *', 'select private.escalate_stale_orders(); select private.retry_unsent_push();');
    perform cron.schedule('ze-commission-holds', '15 4 * * *', 'select private.refresh_all_commission_holds();');  -- 06:15 Harare
  end if;
exception when others then
  raise warning 'optional extensions not set up: %', sqlerrm;
end $$;
