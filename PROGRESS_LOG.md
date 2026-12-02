# Progress Log

## 2026-12-01
- Created the project folder and saved the master brief as `BRIEF.md`.
- Set up the `docs/` structure for the §17 deliverables.
- Next: Stage 1 Discovery (check the environment, write the PRD, list missing decisions).
- **Stage 1 Discovery started.**
  - Environment inspected → `docs/00-discovery-environment.md`. Node 22, pnpm, git, gh are ready. The Supabase CLI is missing (will use pnpm dlx). The Docker daemon is not running, and the Vercel login is unconfirmed.
  - PRD v0.1 drafted → `docs/01-prd.md`.
  - 20 open decisions logged → `docs/01b-open-decisions.md` (8 are blocking: D-01, 02, 03, 04, 05, 07, 16, 18).
  - Waiting on owner review of the PRD and decisions before Stage 2.

## 2026-12-02
- **Pivot (owner):** campus-first, starting at CUT. Student and home cooks cook and deliver, and buyers can also collect. Restaurants and corporates come after traction. Payments are cash plus direct EcoCash/InnBucks. Decisions D-21–D-23 are recorded.
- Competitor research written up → `docs/02-campus-pivot-and-research.md` (Uber Eats/DoorDash, Shef, Snackpass, BigBytes, Munch, Dial a Delivery, Tambi, ZimEats), plus 15 differentiators.
- **Owner asked to start coding**, so we jumped from Stage 1 to a clickable prototype. Architecture and security docs (Stage 2) are still owed before the real backend.
- Built `app/`: Vite 8, React 19, TS, Tailwind 4, React Router 8, Zustand and vite-plugin-pwa.
  - Buyer: campus picker with waitlist, home (drop spot, budget/category filters, "cooking right now"), kitchen page, search, one-cook cart, checkout (deliver/collect, Zim phone validation, idempotent submit), live order tracking, wallet pay-after-accept flow, cancel, rating, history and reorder.
  - Cook: order queue with a beep, accept/reject with reason, status steps, confirm money received, "I'm cooking" switch, plates-left menu, earnings and commission owed. Also a cook application form.
  - Data: `src/data/repo.ts` is a **localStorage demo backend** that enforces the PRD rules (price snapshot, plate reservation, transition table, commission on food only). It syncs across tabs.
- Verified in Chrome: a full EcoCash order (place → accept → reference → cook confirms → cook → on the way → delivered → earnings $1.65 / owed $0.15) plus a cash pickup order. Build and lint are clean. JS is 120 KB gzipped.
  - Fixed during testing: the post-checkout redirect race, pickup orders keeping hostel details, and payment label wording.
- **Next:** Stage 2 Supabase schema with RLS and order RPCs → swap the LocalRepo for a SupabaseRepo with phone OTP auth. Then the admin dashboard (approve cooks, view orders), complaints, and real drop spots (D-24).
