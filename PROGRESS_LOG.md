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

## 2026-12-02 (later): Supabase backend live (zimbo-eats-dev, London)
- Migrations 0001–0005 + dev seed applied to project `rvshebbyhdxrrknrcqur`. 40/40 PGlite DB tests pass (`pnpm db:test`).
- Live smoke test (in a rolled-back transaction): anonymous buyer → place_order → cook accepts (EcoCash number revealed) → buyer submits ref → cook confirms → delivered. Commission $0.10 on $1.00. RLS blocked direct order edits.
- Frontend: `repo.ts` picks LIVE (Supabase) when `app/.env.local` has URL + publishable key, else DEMO (localStorage). Live mode: silent anonymous buyer session, email-code sign-in for cooks/admins, realtime refresh, cook dashboard scoped to the signed-in cook's own kitchen, cook application → `apply_as_cook`, `/admin` approval page.
- BLOCKER: enable **Anonymous sign-ins** in Supabase → Authentication → Sign In / Providers. Until then buyers can't get a session.
- To make yourself admin: sign in once via /admin, then run `insert into admins (user_id, role) select id, 'SUPER' from auth.users where email = '<you>';` in the SQL editor.
- Advisor warnings left on purpose: RPCs are SECURITY DEFINER and check the caller themselves. Leaked-password protection is irrelevant (no passwords used).

## 2026-12-11: launch prep
- Build, lint and 66/66 DB tests pass.
- Buyer first-load JS cut from ~241 KB to ~191 KB gzipped: react-iconly now resolves to its tree-shakable ESM build (only the icons used ship), and cook/rider/admin screens load on demand.
- PWA: real PNG icons (192, 512, maskable 512, apple-touch). Android install prompt needs these.
- `app/vercel.json`: SPA rewrites, long cache for hashed assets, no-cache for sw/index, CSP + security headers. Smoke-tested every route under the CSP in Chromium: no errors.
- `docs/04-launch-checklist.md`: ordered list of what's left (test link vs real pilot).
- Blocked: dev Supabase project was hibernated and DB logins failed; Vercel needs team access approved.
