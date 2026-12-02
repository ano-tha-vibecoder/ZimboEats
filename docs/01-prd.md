# Zimbo Eats — Product Requirements Document (v0.1, draft)

_Status: DRAFT for owner review. Source of truth for requirements is `BRIEF.md`; this PRD makes it specific and testable. Items marked **[D-xx]** depend on an open decision in `01b-open-decisions.md`._

---

## 1. Problem & goal

People in Chinhoyi who want food delivered must phone or WhatsApp individual restaurants. They can't see menus or prices up front, they get no status updates, and nothing holds the restaurant accountable. Restaurants in turn have no cheap online ordering channel.

**MVP goal:** prove that customers in Chinhoyi will order through one marketplace and that restaurants will fulfil those orders with their own delivery. Zimbo Eats earns a 10% commission on completed food orders.

### Success metrics for the pilot (first 90 days) — targets to be confirmed [D-12]
| Metric | Proposed target |
|---|---|
| Live approved restaurants | ≥ 10 |
| Completed orders / week (by week 12) | ≥ 150 |
| Repeat customers (2+ orders in 30 days) | ≥ 30% |
| Restaurant acceptance rate | ≥ 90% |
| Median time PENDING → ACCEPTED | ≤ 5 min |
| Orders ending in DELIVERY_FAILED or complaint | ≤ 5% |
| Cash commission collected within settlement cycle | ≥ 95% |

## 2. Users & roles

| Role | Who | Key need |
|---|---|---|
| **Guest** | Anyone browsing | See restaurants, menus and prices without signing up |
| **Customer** | Registered or guest-checkout buyer | Order quickly and know what's happening |
| **Merchant Owner** | Restaurant owner | Control the listing, menu, orders and money |
| **Merchant Staff** | Kitchen or counter staff | Accept and progress orders. No financial or settings access |
| **Admin — Super** | Platform owner | Everything, including commission config and role management |
| **Admin — Operations** | Future ops/support hire | Approvals, orders, complaints. No commission or settings changes |
| **Admin — Finance** | Future finance hire | Payments, commissions, settlements, reports |

Roles are stored in the DB and enforced by RLS. Frontend checks are cosmetic only.

## 3. Scope

### In MVP
- Customer PWA: discovery, menus, single-restaurant cart, checkout, order tracking, history, reviews, complaints.
- Guest checkout with phone number verification **[D-05]**.
- Merchant dashboard: onboarding application, profile, hours, delivery zones and fees, menu/categories/products/images, live order queue, order history, sales and commission reports.
- Admin dashboard: merchant approval, restaurant/customer management, order oversight, payment records, commission config, settlements, complaints, reports, audit logs, platform settings.
- Payment methods: **Cash on Delivery** (full workflow). **Digital (EcoCash via chosen provider)** goes live only once sandbox credentials and docs are supplied **[D-01]**. Until then it is built behind a disabled feature flag.
- Notifications: email plus in-app real-time. A merchant new-order alert with sound **[D-07]**.

### Explicitly out of MVP
Cross-restaurant carts · platform-run delivery fleet · rider app · live GPS tracking · corporate accounts, group or scheduled orders (schema hooks only) · subscriptions · featured listings · loyalty points · multi-currency checkout · native apps · WhatsApp (until a provider is approved) · promotions engine beyond a basic promo code **[D-09]**.

## 4. Functional requirements

IDs are referenced by tests in Stage 6.

### 4.1 Customer app

**Discovery and browsing**
- **C-01** Home lists approved, non-suspended restaurants. Open-now ones come first, then by rating, then by name. Each card shows its photo, name, cuisine tags, open/closed status, delivery fee range and estimated time.
- **C-02** Search across restaurant names, cuisine tags and product names. Results are grouped by restaurant.
- **C-03** Filter by open now, cuisine and delivers-to-my-area.
- **C-04** The restaurant page shows hours, delivery zones and fees, minimum order, rating, and its menu grouped by category.
- **C-05** Unavailable products are shown greyed out and can't be added. Products from a closed restaurant can be browsed, but checkout is blocked with a clear "Opens at 11:00" message **[D-08 pre-orders]**.
- **C-06** Product detail shows its image, description, price and options/add-ons **[D-10]**.

**Cart**
- **C-07** The cart belongs to exactly one restaurant. Adding an item from a different restaurant asks: "Start a new cart? Your cart from X will be cleared."
- **C-08** The cart persists locally (survives refresh and offline). Prices shown in the cart are **re-validated server-side at checkout**. If any price or availability changed, the customer sees the difference before confirming.
- **C-09** The cart shows the subtotal, delivery fee for the selected zone, discount if any, and total. All money is shown in USD with 2 decimals.

**Checkout**
- **C-10** Checkout needs a name, a phone number (validated Zimbabwe format, +263 7X XXX XXXX), a delivery zone, an address or landmark description, optional notes and a payment method.
- **C-11** Minimum order value per restaurant is enforced server-side.
- **C-12** Order submission is **idempotent**. The client generates an idempotency key per checkout attempt, so double-taps, retries and flaky networks never create two orders.
- **C-13** Order creation is a single DB transaction: order, items with snapshotted prices, payment record, commission record and status history.
- **C-14** The confirmation screen shows the order number (short, human-readable, e.g. `ZE-4K7P`), the restaurant's phone number, and the next steps.

**Tracking and after the order**
- **C-15** The status page updates in real time and shows plain-language messages (e.g. ACCEPTED → "The restaurant has confirmed your order and will start cooking soon").
- **C-16** Customers can cancel while the order is PENDING. After ACCEPTED, they must contact the restaurant or raise a complaint.
- **C-17** Order history lists past orders with a reorder shortcut (which re-validates prices).
- **C-18** A review (1–5 stars plus optional text) can be left once per DELIVERED order, within 14 days.
- **C-19** Complaints can be raised against a specific order with a category (wrong item, late, not delivered, quality, payment, other). The customer sees the complaint's status.
- **C-20** The profile holds name, phone, email (optional) and saved addresses.

### 4.2 Merchant dashboard
- **M-01** Self-service application with business name, owner name, phone, email, physical address, cuisine, logo/cover and optional registration details. Status starts as **PENDING_APPROVAL** and the listing is invisible to customers until admin approval.
- **M-02** The owner can invite staff by email or phone and assign the Owner or Staff role.
- **M-03** Profile, hours (per weekday, multiple ranges, temporary "closed today" toggle) and an emergency **"Pause orders"** switch.
- **M-04** Delivery zones: named areas (e.g. "Chinhoyi CBD", "Cold Stream", "Chinhoyi University") with a fee and estimated minutes each **[D-06]**.
- **M-05** Menu categories with sort order. Products have name, description, price, image(s), category, availability toggle and sort order.
- **M-06** Price changes apply to new orders only. Existing orders keep their snapshotted prices.
- **M-07** **Incoming orders** are a live queue with an audible plus visual alert. An order left unaccepted for N minutes escalates **[D-07]**.
- **M-08** Accept or reject. Rejecting requires a reason (out of stock, too busy, outside area, other).
- **M-09** Progress the order: PREPARING → READY_FOR_PICKUP → OUT_FOR_DELIVERY → DELIVERED, or DELIVERY_FAILED with a reason. Only valid transitions are offered.
- **M-10** For cash orders, the merchant marks **"Cash collected"** on delivery. This is recorded with the user and timestamp.
- **M-11** Order history with filters by date and status, plus CSV export.
- **M-12** Sales report: orders, food subtotal, delivery fees, commission and net food proceeds per day, week or month.
- **M-13** Commission statement: commission owed or withheld per settlement period, plus payment status.
- Merchants see **only their own restaurant's data**. RLS enforces this on every table.

### 4.3 Admin dashboard
- **A-01** Overview: today's orders, GMV, platform commission (shown separately from GMV), active restaurants, pending approvals, open complaints and stale orders.
- **A-02** Merchant approvals queue: review the application, approve, reject with a reason, or request changes. Every decision is audit-logged.
- **A-03** Restaurant management: edit, suspend or reinstate, and set a per-restaurant commission rate override (founding merchant period) **[D-04]**.
- **A-04** Customer management: search, view orders, suspend or reinstate.
- **A-05** Order management: search and filter all orders, view full status history and timestamps, and apply an admin override to status (requires a reason and is audit-logged).
- **A-06** Payment records: every payment and its events, with a reconciliation status.
- **A-07** Commission and settlement: per-merchant balances, generate settlement statements per period, and mark settlements paid or received **[D-03]**.
- **A-08** Complaints: assign, respond, resolve, and link to a refund action.
- **A-09** Reports: GMV, commission revenue, orders by restaurant, cancellation/rejection rates and acceptance times. CSV export.
- **A-10** Audit log: read-only, filterable, covering every privileged action.
- **A-11** Platform settings: default commission rate, service areas, support contact details, and payment method toggles.

## 5. Order lifecycle

```
            ┌──────────► REJECTED
            │
PENDING ────┼──────────► CANCELLED  (customer, while PENDING; admin any pre-DELIVERED)
  │         │
  │         └──────────► PAYMENT_FAILED  (digital only)
  ▼
ACCEPTED ─► PREPARING ─► READY_FOR_PICKUP ─► OUT_FOR_DELIVERY ─► DELIVERED
                                                   │
                                                   └──► DELIVERY_FAILED

DELIVERED / CANCELLED / DELIVERY_FAILED (paid digitally) ─► REFUND_PENDING ─► REFUNDED
```

Rules:
- Transitions are enforced **in the database** by a transition table plus a function. Clients can't write `status` directly.
- Each transition records who made it, when, from which status, to which status, and why. Timestamps are kept for accepted, preparing, ready, dispatched and delivered (brief §6).
- Digital orders sit in a **pre-PENDING "awaiting payment"** sub-state. The merchant doesn't see them until payment is verified **[D-02]**.
- PENDING orders not accepted within N minutes auto-escalate to admin **[D-07]**.

## 6. Financial rules

Per order, snapshotted at creation and never recalculated from live menu prices:

| Field | Definition |
|---|---|
| `food_subtotal` | Σ(item unit price × qty), including option prices |
| `discount_amount` + `discount_funded_by` | `PLATFORM` / `MERCHANT` / `SHARED` **[D-09]** |
| `delivery_fee` | From the selected zone. **Belongs to the merchant** |
| `total` | food_subtotal − discount + delivery_fee |
| `commission_base` | food_subtotal − merchant-funded discount (eligible food subtotal) |
| `commission_rate` | Rate in effect for that restaurant at order time (default 0.10) |
| `commission_amount` | round_half_up(commission_base × rate, 2) |
| `merchant_net_food` | food_subtotal − merchant-funded discount − commission_amount |
| `payment_fee` | Provider fee, recorded from the provider and **who bears it** **[D-11]** |

- Commission becomes **earned** only when the order reaches DELIVERED. Before that, it is provisional.
- REJECTED / CANCELLED / PAYMENT_FAILED orders → commission is voided (written as an adjustment entry, never deleted).
- A refund creates a negative commission adjustment, in proportion to the refunded food amount.
- **GMV is never presented as platform revenue.** Reports label it "Gross order value (not revenue)".

**Money flow:**
- *Cash orders*: the merchant's rider collects the full total. The merchant owes Zimbo Eats the commission, which accrues as a merchant **payable** and is settled per period **[D-03]**.
- *Digital orders*: who receives the funds depends on the provider setup **[D-01, D-03]**. Either the platform collects and pays the merchant (total − commission − fees), or the merchant collects directly and settles commission like cash.

## 7. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | First load ≤ 3 s on a slow 4G / mid-range Android. Initial JS ≤ 200 KB gzipped. Images served as WebP, ≤ 100 KB thumbnails, lazy-loaded. |
| Offline | The app shell is cached. The cart survives offline. Order submission retries safely with an idempotency key. A clear "You're offline" banner. |
| Reliability | No lost or duplicate orders. All order writes go through transactional DB functions. Daily backups (Pro plan). |
| Security | RLS on every table. No service-role key in the frontend. Server-side validation via DB constraints and functions. Rate-limited auth and order endpoints. Audit log on privileged actions. Upload restrictions (type, size, path per restaurant). See the Security Plan (Stage 2). |
| Privacy | Collect only the data we need. Customer phone numbers are visible to the merchant only for their own active orders. Retention policy **[D-13]**. |
| Accessibility | WCAG 2.1 AA contrast, 44 px tap targets, readable at 200% zoom, no information conveyed by colour alone. |
| Browser support | Chrome Android (last 3 versions), Samsung Internet, Safari iOS 16+, and desktop evergreen browsers. |
| Observability | Frontend error reporting **[D-14]**, Supabase logs, and a stale-order alert. |
| Language | English for MVP. Copy is externalised so Shona/Ndebele can be added later **[D-15]**. |

## 8. Future-proofing hooks (schema only, no UI)
- `currency` column on all money fields and restaurants.
- A `cities` / `service_areas` table so we can expand beyond Chinhoyi without migrations.
- An `organizations` placeholder plus a nullable `orders.organization_id` for corporate ordering.
- `restaurants.is_featured` and a `featured_until` field.
- A payment provider adapter interface, so new providers can be added without touching order logic.

## 9. Assumptions (flag if wrong)
1. Restaurants already have their own riders or delivery arrangements.
2. Delivery pricing is per named zone, not per GPS distance.
3. Customers describe their location in text or by landmark. GPS pin drop is optional.
4. Merchants manage orders from a phone or tablet at the counter, so the merchant dashboard is mobile-first too.
5. One person (the owner) is the only admin at launch.
6. Taxes (VAT) are included in menu prices set by merchants. The platform does not compute tax in MVP.

## 10. Dependencies & risks
| Risk | Impact | Mitigation |
|---|---|---|
| Merchants miss new-order alerts | Orders go cold and customers churn | Loud in-app alert, escalation to admin, and SMS/WhatsApp later **[D-07]** |
| Cash commission not paid by merchants | Platform loses revenue | Weekly statements, a suspension policy, digital-first incentives **[D-03]** |
| Payment provider onboarding is slow | Digital payments are delayed | Launch cash-first. Digital sits behind a feature flag |
| Free-tier pausing or no backups | Order data loss | Supabase Pro for production |
| Fake or prank orders (COD) | Restaurants waste food | Phone verification, order limits for new customers, merchant reject reasons, customer suspension |
| Low merchant digital literacy | Menus stay incomplete | Admin can create and edit menus on a merchant's behalf (audited) |
