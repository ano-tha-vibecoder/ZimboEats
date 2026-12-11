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

## 2026-12-11 (later): email login for everyone + launch ops (checklist items 4, 6, 7, 8, 9)
- **Email login for everyone.** Anonymous sessions are gone. People browse signed out and sign in with an emailed code at checkout (the cart is kept, and name and phone are prefilled from the account). The database refuses orders from anonymous accounts. There's also a cap of 6 orders per buyer per hour.
- **Bot check:** Cloudflare Turnstile on sign-in (send and verify), active only when `VITE_TURNSTILE_SITE_KEY` is set.
- **Crash reports:** Sentry, lazy-loaded and off without `VITE_SENTRY_DSN`. Every screen now has an error page; it reloads once when a new deploy has removed old JS chunks.
- **Push alerts:**
  - the `push_subscriptions` table and a `notifications` outbox
  - a trigger on orders that queues alerts for cook, buyer, riders and admins
  - pg_net calls the `send-push` Edge Function
  - Web Push uses our own RFC 8291/8292 code on WebCrypto, checked against the reference `web-push`/`http_ece` library (`pnpm push:test`), and the function was run end-to-end in Deno against a mock backend
  - a 5-minute "not accepted" admin alert and retries for failed sends, both via pg_cron
- **Admin:** new Orders, Problems, Fees and People tabs. Admins can rescue stuck orders, settle payment disputes, suspend or reinstate buyers, cooks and riders, and answer complaints. Buyers report problems from the order page.
- **Commission (D-03):** weekly statements (Mon–Sun, due the following Thursday), admin payment recording, and an automatic pause when the oldest unpaid week is more than 14 days late. Cooks can't un-pause themselves.
- **Resend (item 9):** branded sign-in email template (`supabase/templates/sign-in-code.html`) and setup steps. It needs a verified domain, which is now a launch blocker.
- **Tests:** DB tests 84/84 (18 new), push crypto 6/6, and a live-mode browser run against a mocked Supabase (16/16). Build and lint are clean.
- Setup steps for the owner: `docs/05-service-setup.md`. The migration is not applied yet because the dev DB was still refusing logins.
