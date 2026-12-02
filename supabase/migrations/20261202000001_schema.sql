-- Zimbo Eats: core schema (campus-first marketplace)
-- Money: numeric(10,2) USD. Every money table carries `currency` for future multi-currency.
-- Clients never write orders/statuses directly: see 0002 (RPCs) and 0003 (RLS + grants).


-- ---------- enums ----------
create type public.cook_status as enum ('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED');
create type public.drop_kind as enum ('ON_CAMPUS', 'OFF_CAMPUS');
create type public.fulfilment as enum ('DELIVERY', 'PICKUP');
create type public.payment_method as enum ('CASH', 'ECOCASH_DIRECT', 'INNBUCKS_DIRECT');
create type public.payment_status as enum ('CASH_DUE', 'AWAITING_TRANSFER', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'DISPUTED', 'VOID');
create type public.order_status as enum (
  'PENDING', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY',
  'DELIVERED', 'DELIVERY_FAILED', 'REJECTED', 'CANCELLED'
);
create type public.actor_kind as enum ('BUYER', 'COOK', 'ADMIN', 'SYSTEM');
create type public.admin_role as enum ('SUPER', 'OPS', 'FINANCE');
create type public.menu_category as enum ('Meals', 'Fast food', 'Snacks', 'Drinks', 'Baked');
create type public.complaint_category as enum ('WRONG_ITEM', 'LATE', 'NOT_DELIVERED', 'QUALITY', 'PAYMENT', 'OTHER');
create type public.complaint_status as enum ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED');

-- ---------- reference data ----------
create table public.campuses (
  id text primary key,                       -- 'cut', 'msu', ...
  short_name text not null,
  name text not null,
  town text not null,
  timezone text not null default 'Africa/Harare',
  is_live boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.drop_spots (
  id text primary key,
  campus_id text not null references public.campuses (id),
  name text not null,
  kind public.drop_kind not null,
  sort int not null default 0,
  active boolean not null default true
);
create index on public.drop_spots (campus_id);

-- ---------- people ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text check (phone ~ '^\+2637[1378][0-9]{7}$'),
  campus_id text references public.campuses (id),
  is_suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.admin_role not null default 'OPS',
  created_at timestamptz not null default now()
);

-- ---------- cooks ----------
create table public.cooks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id),
  campus_id text not null references public.campuses (id),
  display_name text not null check (length(display_name) between 2 and 60),
  owner_first_name text not null,
  bio text not null default '',
  emoji text not null default '🍲',
  cover_path text,
  is_student boolean not null default false,
  is_verified boolean not null default false,
  status public.cook_status not null default 'PENDING_APPROVAL',
  accepting_orders boolean not null default false,
  serves_from time not null default '11:00',
  serves_until time not null default '20:00',
  pickup_spot text not null default '',
  allows_pickup boolean not null default true,
  payment_methods public.payment_method[] not null default '{CASH}',
  tags text[] not null default '{}',
  rating_sum int not null default 0,
  rating_count int not null default 0,
  commission_rate numeric(5,4) not null default 0.10 check (commission_rate between 0 and 0.5),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (owner_id)                          -- one kitchen per account for MVP
);
create index on public.cooks (campus_id, status);

-- Private cook data: only the owner and admins can read it. Numbers reach buyers via order snapshots.
create table public.cook_private (
  cook_id uuid primary key references public.cooks (id) on delete cascade,
  legal_name text not null,
  phone text not null check (phone ~ '^\+2637[1378][0-9]{7}$'),          -- WhatsApp/calls
  student_number text,
  id_document_path text,                                                  -- storage path, verified by admin
  ecocash_number text check (ecocash_number ~ '^\+2637[1378][0-9]{7}$'),
  innbucks_number text check (innbucks_number ~ '^\+2637[1378][0-9]{7}$'),
  what_you_cook text,
  hygiene_pledge_at timestamptz,
  terms_accepted_at timestamptz,
  review_note text                                                       -- admin's reason on approve/reject
);

create table public.cook_delivery_options (
  cook_id uuid not null references public.cooks (id) on delete cascade,
  drop_spot_id text not null references public.drop_spots (id),
  fee numeric(10,2) not null check (fee >= 0 and fee <= 20),
  eta_minutes int not null check (eta_minutes between 1 and 180),
  primary key (cook_id, drop_spot_id)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  cook_id uuid not null references public.cooks (id) on delete cascade,
  name text not null check (length(name) between 2 and 80),
  description text not null default '',
  price numeric(10,2) not null check (price > 0 and price <= 100),
  currency text not null default 'USD',
  emoji text not null default '🍽️',
  image_path text,
  category public.menu_category not null default 'Meals',
  available boolean not null default true,
  plates_left int check (plates_left >= 0),  -- null = unlimited
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.menu_items (cook_id);

-- ---------- orders ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  idempotency_key text not null,
  buyer_id uuid not null references auth.users (id),
  campus_id text not null references public.campuses (id),
  cook_id uuid not null references public.cooks (id),
  -- snapshots (never re-read from live tables)
  cook_name text not null,
  cook_phone text not null,
  buyer_name text not null,
  buyer_phone text not null check (buyer_phone ~ '^\+2637[1378][0-9]{7}$'),
  fulfilment public.fulfilment not null,
  drop_spot_id text references public.drop_spots (id),
  drop_spot_name text not null,
  drop_details text not null default '',
  notes text not null default '',
  food_subtotal numeric(10,2) not null check (food_subtotal > 0),
  delivery_fee numeric(10,2) not null default 0 check (delivery_fee >= 0),
  total numeric(10,2) not null,
  commission_rate numeric(5,4) not null,
  commission_amount numeric(10,2) not null check (commission_amount >= 0),
  currency text not null default 'USD',
  payment_method public.payment_method not null,
  payment_status public.payment_status not null,
  payment_reference text,
  payee_number text,                          -- revealed (copied in) only when the cook accepts a wallet order
  status public.order_status not null default 'PENDING',
  rating smallint check (rating between 1 and 5),
  review text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  preparing_at timestamptz,
  ready_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  closed_at timestamptz,
  unique (buyer_id, idempotency_key),
  check (total = food_subtotal + delivery_fee),
  check ((fulfilment = 'DELIVERY') = (drop_spot_id is not null))
);
create index on public.orders (cook_id, created_at desc);
create index on public.orders (buyer_id, created_at desc);
create index on public.orders (status) where status in ('PENDING', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY');

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  menu_item_id uuid references public.menu_items (id) on delete set null,
  name text not null,
  emoji text not null,
  unit_price numeric(10,2) not null check (unit_price > 0),
  qty int not null check (qty between 1 and 50)
);
create index on public.order_items (order_id);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_kind public.actor_kind not null,
  actor_id uuid,
  reason text,
  created_at timestamptz not null default now()
);
create index on public.order_events (order_id);

-- The transition table: the single source of truth for who may move an order where.
create table public.order_status_transitions (
  from_status public.order_status not null,
  to_status public.order_status not null,
  actor_kind public.actor_kind not null,
  reason_required boolean not null default false,
  primary key (from_status, to_status, actor_kind)
);
insert into public.order_status_transitions (from_status, to_status, actor_kind, reason_required) values
  ('PENDING', 'ACCEPTED', 'COOK', false),
  ('PENDING', 'REJECTED', 'COOK', true),
  ('PENDING', 'CANCELLED', 'BUYER', false),
  ('PENDING', 'CANCELLED', 'ADMIN', true),
  ('ACCEPTED', 'PREPARING', 'COOK', false),
  ('ACCEPTED', 'CANCELLED', 'ADMIN', true),
  ('PREPARING', 'READY_FOR_PICKUP', 'COOK', false),
  ('PREPARING', 'OUT_FOR_DELIVERY', 'COOK', false),
  ('PREPARING', 'CANCELLED', 'ADMIN', true),
  ('READY_FOR_PICKUP', 'DELIVERED', 'COOK', false),
  ('READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'COOK', false),
  ('READY_FOR_PICKUP', 'CANCELLED', 'ADMIN', true),
  ('OUT_FOR_DELIVERY', 'DELIVERED', 'COOK', false),
  ('OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'COOK', true);

create table public.payment_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  kind text not null,                         -- REFERENCE_SUBMITTED, COOK_CONFIRMED, COOK_DISPUTED, CASH_COLLECTED, VOIDED
  actor_id uuid,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.payment_events (order_id);

-- ---------- support, growth, ops ----------
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  buyer_id uuid not null references auth.users (id),
  category public.complaint_category not null,
  description text not null check (length(description) between 5 and 1000),
  status public.complaint_status not null default 'OPEN',
  admin_response text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.campus_waitlist (
  campus_id text not null references public.campuses (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (campus_id, user_id)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (key, value) values
  ('default_commission_rate', '0.10'),
  ('max_active_orders_per_buyer', '2'),
  ('support_whatsapp', 'null');
