# Plan: in-app live tracking (Bolt-style)

Status: **Approved and built, 2026-12-03** (D-27), extended for riders (D-28). Migrations `20261203000006_rider_actor.sql` + `20261203000007_riders_and_tracking.sql`, applied to the dev project. Channels are `order:<id>:courier` and `order:<id>:buyer`; the location party is BUYER or COURIER (the cook or the rider, whoever delivers). The 24 h sweep runs inside `share_location()` instead of pg_cron. Still to do: field tests on Econet/NetOne phones, real hostel coordinates (D-24).

## 1. What the buyer and cook will see

**Buyer, while the order is "On the way"**
- A full-width map showing:
  - the cook as a moving marker that glides between updates
  - the buyer's own pin (or their hostel)
  - a dashed line between the two
- A floating card on the map with the ETA, e.g. "~4 min · 320 m away" and "Updated 5 s ago".
- A bottom sheet, the same idea as Bolt, holding the status timeline, the cook's photo and name, and Call / WhatsApp buttons.
- When the cook gets within about 100 m, a banner says "Your cook is almost there. Head outside", with a vibration.
- If the signal drops, the map shows "Last seen 2 min ago" and keeps the last point. No spinner hides the screen.

**Cook, after tapping "I'm on my way"**
- Location sharing starts automatically (they agree once, the first time).
- A green "Sharing your location with Tatenda" bar is shown, with a Pause button.
- A map shows the buyer's pin and hostel, with an "Open in Google Maps" button for turn-by-turn directions.
- The screen stays awake while delivering.
- Sharing stops on its own at Delivered, Couldn't deliver or Cancelled.

**Buyer sharing (optional, the reverse direction)**
- From Accepted to On the way, the buyer can turn on "Help the cook find me".
- The cook then sees the buyer's live dot as well. This is useful at the gate or library, where a hostel name isn't enough.

**Pickup orders:** the cook is never tracked. The buyer sees the pickup spot on the map, and can optionally share their location so the cook knows they're arriving.

## 2. How it works

```
Cook's phone ──watchPosition──► throttle (every 5 s or 15 m moved)
     │
     ├─► Realtime Broadcast  "order:<id>"  (private channel, ~100 bytes, NOT stored)  ──► buyer's map (instant)
     └─► RPC share_location()  every 30 s  ──► table order_locations (latest point only)
                                                     └─► used when the buyer opens/reloads the page or reconnects
```

- **Realtime Broadcast** is used for the fast updates, not a database write per GPS reading. It's instant, puts no load on the database, and costs almost nothing.
- A **persisted last point** every 30 s means a buyer who opens the page late, or loses signal, still sees where the cook was.
- **Private channels with Realtime Authorization:** a rule on `realtime.messages` lets only the order's buyer, cook and admins join `order:<id>`. This follows the security rules the app already has, where clients never write directly and all writes go through RPCs.
- **ETA:** straight-line distance ÷ speed. Use walking speed (4.5 km/h), or the GPS speed when it's above 8 km/h (bike or kombi), plus 1 min. The campus is small, so no paid routing API is needed. Real routes (OSRM) can come later.
- **Data use:** about 100 bytes every 5 s is roughly **0.1 MB per hour of tracking**. Map tiles are the bigger cost (about 200–400 KB the first time). They're cached by the service worker, so a second order on the same campus is almost free.

## 3. Database change (migration `20261203000006_live_tracking.sql`)

This change needs **owner approval**.

```sql
create type public.location_party as enum ('BUYER', 'COOK');

create table public.order_locations (
  order_id   uuid not null references public.orders (id) on delete cascade,
  party      public.location_party not null,
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  accuracy_m integer,
  heading    real,
  speed_mps  real,
  updated_at timestamptz not null default now(),
  primary key (order_id, party)            -- latest point only, no history trail
);
alter table public.order_locations enable row level security;
create policy "parties read locations" on public.order_locations for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.buyer_id = auth.uid() or public.owns_cook(o.cook_id) or public.is_admin())));
-- no insert/update grants: writes only via share_location()

-- Optional coordinates on drop spots, so hostels appear on the map (needs D-24 walk-through)
alter table public.drop_spots add column lat double precision, add column lng double precision;
```

**RPC `share_location(p_order_id, p_party, p_lat, p_lng, p_accuracy, p_heading, p_speed)`**, a `security definer` function, which:
- rejects the call unless the caller is that party on that order:
  - COOK must own the cook
  - BUYER must be `buyer_id`
- only accepts updates in a tracking window:
  - COOK: OUT_FOR_DELIVERY only
  - BUYER: ACCEPTED to OUT_FOR_DELIVERY
- limits updates to one per 3 s per party.

**Realtime Authorization rule** on `realtime.messages`: broadcast is allowed only when `realtime.topic()` = `'order:' || id` for an order the user is a party to.

**Clean-up:** delete the location rows as soon as the order reaches a final state (a trigger on the status change), and have a nightly `pg_cron` sweep delete anything older than 24 h. Nobody's location is kept after the food arrives.

## 4. App changes

| Piece | Where | Notes |
|---|---|---|
| `useShareLocation(orderId, party)` hook | `src/lib/liveLocation.ts` | Uses `watchPosition` with high accuracy, a 5 s / 15 m throttle, `navigator.wakeLock` and auto-stop. It broadcasts and also calls the RPC every 30 s |
| `useTrackOrder(orderId)` hook | same | Joins the private channel, seeds from `order_locations` and exposes `{ cook, buyer, stale, etaMin, distanceM }` |
| `<LiveMap>` | `src/components/LiveMap.tsx` | **Leaflet + OpenStreetMap** (about 40 KB, free). Markers use the cook's photo and the buyer's pin. Movement is smoothed with `requestAnimationFrame`. It's lazy-loaded, so the map code downloads only when tracking starts |
| Buyer tracking screen | `OrderTracking.tsx` | The map shows during On the way. The current status card moves into a bottom sheet over the map |
| Cook delivery screen | `CookOrders.tsx` | "I'm on my way" asks for location permission and starts sharing. Adds a sharing bar, a buyer map and a Google Maps button |
| Demo mode | `localRepo.ts` | A fake cook walks a scripted route around CUT, so demos work with no backend |
| Repo interface | `repoTypes.ts` | Adds `shareLocation()`, `trackOrder()` and `lastLocations()`, in both the local and Supabase versions |

The pin and WhatsApp live-location features already built stay as fallbacks.

## 5. Limits we must accept on a web app (PWA)

- **The browser can't share location when the app is in the background.** If the cook locks their phone or switches to WhatsApp, updates stop. On iPhone this is strict.
  - Mitigation: keep the screen awake while delivering (screen wake lock), show a clear "Keep Zimbo Eats open while delivering" banner, and show "Last seen …" to the buyer.
  - The proper fix is wrapping the cook side as a native Android app (Capacitor + a background-location plugin). That's phase 2, and only if tracking proves valuable.
- **GPS indoors (hostels) can be off by 20–50 m.** We show the accuracy circle and still rely on the hostel and room text.
- **OpenStreetMap's free map tiles** have a fair-use policy. That's fine for a pilot with attribution, but past a few thousand map views a day we'd move to MapTiler or Stadia (free tiers, then paid).

## 6. Build order and estimate

| Phase | Work | Estimate |
|---|---|---|
| 1 | Migration, RPC, realtime rule, clean-up, plus `pnpm db:test` cases: a non-party is rejected, the wrong status is rejected, the rate limit works, rows are deleted at final states | 1 day |
| 2 | Cook sharing hook, wake lock, delivery screen, permission explainer | 1 day |
| 3 | Buyer map, smoothing, ETA, "almost there" banner, offline/stale states | 1.5 days |
| 4 | Buyer "Help the cook find me" and the cook-side buyer map | 0.5 day |
| 5 | Demo-mode simulator, tests on 2 cheap Android phones on Econet and NetOne data, battery and data measurement | 1 day |
| **Total** | | **about 5 working days** |

Done means:
- the buyer sees the cook move within 2 s of the cook moving, on 3G
- a non-party can't join the channel or read locations (checked on the dev project)
- location rows are gone within a minute of delivery
- the cook's phone uses under 0.5 MB of data per 15-min delivery, excluding map tiles.

## 7. Decisions for the owner (D-27)

1. **Approve the database change** (new `order_locations` table, `share_location` RPC, `lat`/`lng` on drop spots)? *Recommended: yes.*
2. **Map provider:** OpenStreetMap tiles (free, attribution required) for the pilot? *Recommended: yes, and review at 1,000 orders a month.*
3. **Buyer sharing default:** off, so the buyer turns on "Help the cook find me"? *Recommended: off by default, suggested when the cook taps "I'm on my way".*
4. **Retention:** delete locations at delivery, with a 24 h safety sweep? *Recommended: yes, and say so in the privacy notice.*
5. **Hostel coordinates:** when walking CUT for D-24, also drop a GPS pin at each hostel entrance, gate and library.
6. **Native cook app later** (Capacitor, Android) if web tracking keeps stalling because phones get locked? *Decide after the pilot.*
