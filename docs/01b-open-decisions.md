# Open Decisions (Stage 1)

These must be resolved by the owner. Each one has a **recommended default**. If you agree with a recommendation, just say "accept D-xx". Stage 2 (architecture) can start once the 🔴 items are answered. The 🟡 items can wait until before Stage 4.

| ID | Pri | Decision | Recommendation |
|---|---|---|---|
| D-01 | 🔴 | **Digital payment route:** EcoCash Open API directly, or an aggregator such as Paynow (EcoCash, OneMoney, InnBucks, cards)? Who holds the merchant account: Zimbo Eats or each restaurant? | **Paynow, under a Zimbo Eats merchant account.** One integration covers several wallets, and the platform collects digital funds, which makes commission automatic. This needs a registered business. Launch **cash-only** until it's approved. |
| D-02 | 🔴 | Digital orders: send them to the restaurant only **after** payment is verified, or immediately? | **Only after verification.** The restaurant never cooks an unpaid digital order. |
| D-03 | 🔴 | **Cash commission collection:** how and how often do restaurants pay their 10% on cash orders? (EcoCash transfer to Zimbo Eats, bank, in person.) Weekly or monthly? What happens if they don't pay? | **Weekly statement every Monday, payable within 3 days by EcoCash/bank. Auto-pause the listing once the balance is 14 days overdue.** |
| D-04 | 🔴 | **Founding merchant period:** what exactly is it? (e.g. 0% for the first 60 days? 5% for 3 months?) Does it apply per restaurant from its approval date? | **0% commission for 60 days from each restaurant's approval date**, capped at the first 15 restaurants. Implemented as a dated per-restaurant rate override. |
| D-05 | 🔴 | **Guest checkout:** allow it? How do we verify phone numbers against prank COD orders? | **Allow guest checkout with phone OTP verification.** SMS OTP needs an SMS provider (see D-16). Fallback: no OTP, but limit new or unverified numbers to 1 active COD order. |
| D-06 | 🟡 | **Delivery pricing:** named zones with a flat fee each, or distance-based? | **Named zones** (e.g. CBD, Cold Stream, Orange Grove, CUT campus). This is simple for merchants and customers. Each restaurant sets its own zones and fees. |
| D-07 | 🔴 | **New-order alert to restaurants:** in-app sound only, or also SMS/WhatsApp? Timeout before escalation? | **In-app sound + browser push in MVP. If unaccepted after 5 min, the admin is alerted. After 15 min, the customer is told and can cancel.** Add WhatsApp once a provider is approved. |
| D-08 | 🟡 | **Pre-orders / scheduled orders** when a restaurant is closed? | **No** for MVP. |
| D-09 | 🟡 | **Promotions in MVP:** none, platform-funded promo codes, or merchant-funded too? | **Schema supports it. Build a simple promo code only if needed for launch marketing.** |
| D-10 | 🟡 | **Product options/add-ons** (sizes, extra cheese, choice of drink)? | **Yes, simple option groups** (single/multi-select with a price delta). Most local menus need "with chips / with sadza" style choices. |
| D-11 | 🟡 | **Payment provider fees:** who pays them (platform, merchant or customer)? | **The merchant bears them, deducted at settlement.** This is industry-normal. Confirm the rates from D-01 first. |
| D-12 | 🟡 | Confirm the **pilot success targets** in PRD §1. | Use the proposed targets. |
| D-13 | 🟡 | **Data retention:** how long to keep orders, personal data and logs? | **Financial records 7 years** (tax). Personal data anonymised 24 months after the last activity or on deletion request. Audit logs 2 years. |
| D-14 | 🟡 | **Error monitoring tool:** Sentry (free tier) or Supabase logs only? | **Sentry free tier** for the frontend, plus Supabase logs. |
| D-15 | 🟡 | **Languages:** English only, or Shona/Ndebele at launch? | **English at launch**, with i18n-ready copy. |
| D-16 | 🔴 | **SMS/OTP and email providers:** which SMS gateway works for Zimbabwe numbers at a reasonable cost? Which email sender? | **Email: Resend (free tier). SMS: evaluate a local gateway vs Twilio for Zimbabwe delivery and pricing.** I'll research the options once you confirm OTP is wanted. |
| D-17 | 🟡 | **Brand assets:** do you have a logo, colours or a domain (e.g. zimboeats.co.zw)? | If not, I'll propose a minimal brand system in Stage 3. Register the domain early. |
| D-18 | 🔴 | **Business/legal:** is Zimbo Eats a registered company? Are there merchant terms of service and a customer privacy policy? | A registered entity is needed for a payment merchant account (D-01) and for commission contracts. Drafting the legal docs is outside engineering, but they **block launch**. |
| D-19 | 🟡 | **Hosting tiers:** OK to budget for Supabase Pro (~US$25/mo) for production? | **Yes** for production (backups, no pausing). Use the free tier for dev. |
| D-20 | 🟡 | **Customer location:** text address/landmark only, or also an optional map pin? | **Text + landmark required, map pin optional.** Many Chinhoyi addresses are landmark-based. |

## Decided 2026-12-02 (campus pivot, see `02-campus-pivot-and-research.md`)

| ID | Decision | Outcome |
|---|---|---|
| D-21 | Target market | ✅ **University campuses first, launching at CUT.** Restaurants and corporates in phase 2 |
| D-22 | Who fulfils | ✅ **The cook delivers to a drop spot, or the buyer collects for free.** No rider app yet |
| D-23 | Launch payments (supersedes D-01 for launch) | ✅ **Cash, plus direct EcoCash/InnBucks to the cook.** The buyer pays only after acceptance and the cook confirms receipt. Paynow follows once the business is registered |
| D-02 | (updated) | Wallet orders go to the cook immediately, but **the buyer pays only after acceptance** |
| D-06 | (resolved) | **Named drop spots per campus.** Each cook sets a fee and ETA per spot |

## New open questions
| ID | Pri | Question | Recommendation |
|---|---|---|---|
| D-24 | 🔴 | **Real CUT drop spots.** What are the actual hostel/residence names and popular off-campus areas? (The seed uses generic names.) | Walk the campus and list 8–12 spots students actually use |
| D-25 | 🔴 | **Home-food legality.** Does selling home-cooked food need a municipal health certificate in Chinhoyi? Does CUT allow outside vendors to deliver on campus? | Ask Chinhoyi Municipality health dept and CUT Dean of Students before launch |
| D-26 | 🟡 | Cook vetting: is ID/student number + a hygiene pledge + a taste test enough? | Yes for the pilot, plus suspension after 2 upheld food complaints |
| D-27 | ✅ | **In-app live tracking (Bolt-style).** DECIDED 2026-12-03: `order_locations` + `share_location`, OpenStreetMap tiles, buyer sharing off by default, delete at delivery + 24 h sweep. Built (migration 0007). | Review the map provider at 1,000 orders a month |
| D-28 | ✅ | **Riders.** DECIDED 2026-12-03: three roles (students order, cooks cook, riders deliver). Cook picks "I'll deliver" or "Get a rider"; online campus riders see the job, first to accept wins; rider keeps the whole drop-off fee, paid by the buyer directly; Zimbo Eats still takes 10% of food only. Built (migrations 0006–0007). | — |
| D-29 | ✅ | **Cash on rider orders.** DECIDED 2026-12-03: pilot as built. The rider collects the full cash total, keeps the drop-off fee and passes the food money to the cook; the app tells all three parties. Switching to a rider is blocked once a buyer has paid the cook by wallet. | Revisit after the first disputes (alternatives: rider pays the cook at collection, or wallet-only rider orders) |
