# Campus-First Pivot & Competitor Research (2026-12-02)

## 1. The pivot (owner decision, 2026-12-02)

| Before (BRIEF v1) | Now |
|---|---|
| Chinhoyi town, restaurants first | **University campuses first**: launch at **CUT (Chinhoyi)**, then MSU, UZ, BUSE, NUST, HIT, GZU, MUAST |
| Merchants = restaurants | Merchants = **student cooks and home cooks** who cook *and* deliver |
| Restaurants deliver | **Cook delivers to a named drop spot** (hostel, gate, library, lecture theatres, nearby suburbs) **or the buyer collects for free** |
| Cash + Paynow | **Cash + direct EcoCash/InnBucks to the cook.** The buyer enters the SMS reference and **the cook confirms receipt**, so there are no fake confirmations. Paynow comes once the business is registered |
| Restaurants & corporates in MVP | Restaurants and corporates come in **phase 2**, after campus traction |

Revenue model unchanged: **10% of food subtotal on completed orders.** Drop-off fees are 100% the cook's. Because buyers pay cooks directly at launch, commission is a **receivable settled weekly** (see D-03).

## 2. What the market looks like

**Global leaders (Uber Eats, DoorDash).** Their UX is mature: Baymard benchmarks food-delivery UX on restaurant lists, menus, customisation and support for returning customers. Recent moves include in-app merchant↔customer messaging (DoorDash first, then Uber Eats about 3 months later) and AI help for photos and special requests. Their model needs a courier fleet plus card payments, and neither has launched in Zimbabwe.

**Home-cook marketplaces (Shef in the US, Gobblah in NZ, DailyChef).** Cooks set their own menus, prices and schedules. Platforms vet cooks through an application plus verification and local food-safety rules. Shef is expanding nationally, which validates that "neighbour cooks for neighbour" works at scale.

**Campus apps (Snackpass, BigBytes, Unimap+, Udlivery).**
- Snackpass reached 80%+ of Yale within a semester through **social features**: a friends feed, gifting reward points, group/club ordering, and pickup to skip the line.
- Caveat: some students *don't* want their orders visible.
- BigBytes and Unimap+ deliver from campus vendors to hostels, libraries and lecture halls. None was confirmed operating at a Zimbabwean university.

**Zimbabwe.**
- Munch (urban professionals and students, rated about 2.9/5).
- Dial a Delivery (Simbisa chains: Chicken Inn, Pizza Inn…).
- Tambi (EcoCash, Visa, COD).
- ZimEats (Harare, Bulawayo, Mutare).

All of them are **restaurant- and chain-centric, city-focused, and priced for professionals.** None is built around **campus home cooks, student budgets and hostel drop spots.** That gap is our wedge.

_Research quality note: Zimbabwe listings are mostly app-store and marketing pages and not independently verified. Ratings and coverage should be re-checked before investor or marketing use._

## 3. How Zimbo Eats is better (built into the prototype)

| # | Differentiator | Why it matters for students | Status |
|---|---|---|---|
| 1 | **Drop spots, not addresses** (hostel, gate, library, lecture theatres, nearby suburbs) plus a "where exactly" note | Campus addresses don't exist, but landmarks do | ✅ built |
| 2 | **"Plates left" stock**, auto sold-out, plates reserved at checkout and released on reject/cancel | Home cooks batch-cook. This stops orders for food that's already gone, the #1 home-cook failure | ✅ built |
| 3 | **Budget filter chips** (under $1 / $2.50 / $3.50) and a "From $x" price on every cook | Students shop by budget first | ✅ built |
| 4 | **Free self-collect** as well as delivery | Cheapest option, and it builds habit | ✅ built |
| 5 | **No service fee.** A transparent fee breakdown at checkout | Global apps hide fees, so trust is the brand | ✅ built |
| 6 | **Pay the cook only after they accept** (wallet orders) and the cook confirms receipt | No refunds needed for rejected orders, and no fake confirmations | ✅ built |
| 7 | **WhatsApp-first contact** (buyer↔cook deep links with the order code) and share-a-cook via WhatsApp | WhatsApp *is* the Zimbabwean internet. This is free word-of-mouth growth | ✅ built |
| 8 | **Verified / 🎓 Student cook badges** and ratings | Trust for food from individuals | ✅ badges, ⏳ ID verification flow |
| 9 | **Time-of-day home** ("Breakfast before lectures", "Late-night study fuel") and a "Cooking right now" dish rail | Dishes first, cooks second, matched to the student day | ✅ built |
| 10 | **Waitlist on non-live campuses** | Measures demand to choose campus #2 with data | ✅ device-local, ⏳ backend |
| 11 | **Low-data**: 120 KB gzipped JS, emoji art instead of photos until cooks upload, offline cart | Data bundles are expensive | ✅ built |
| 12 | **Cook "I'm cooking" switch, plus a beep and vibration on new orders** | Cooks aren't at a counter all day | ✅ built |
| 13 | Group orders for a hostel block (one drop, split cost) | Snackpass's biggest growth lever, adapted | 💡 next |
| 14 | Pre-order meal slots (lunch 12–2, supper 6–8) | Lets cooks batch-cook to known demand | 💡 next |
| 15 | Campus ambassadors and referral credit | Snackpass-style viral loop | 💡 next |

## 4. Risks the pivot adds
- **Food safety from home kitchens.** Mitigations: an application with ID or student number, a hygiene pledge, a taste test and kitchen check before approval, ratings, and complaint-driven suspension. The **legal position on selling home-cooked food in Zimbabwe (municipal health licensing) needs checking** before launch.
- **University rules.** Some campuses restrict vendors or hostel cooking. Get the student union or Dean of Students on side early.
- **Commission collection from individuals** is harder than from restaurants. This makes Paynow (platform-collected) a priority once the business is registered.
- **Cook reliability** (exams, holidays). The "I'm cooking" switch and auto-closing outside set hours cover this. Vacations will be quiet, so plan for it.
