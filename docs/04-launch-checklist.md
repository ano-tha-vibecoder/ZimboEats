# Launch checklist (CUT pilot)

Written 2026-12-11. Ordered by what blocks what. Items marked **[you]** need the owner; **[eng]** is code/config work.

"Live" means two different things — don't mix them up:

| Level | What it is | Who can use it | Blocked by |
|---|---|---|---|
| **A. Public test link** | The app on a `*.vercel.app` URL, backed by `zimbo-eats-dev` | You + a handful of trusted testers | Steps 1–4 only |
| **B. Real pilot at CUT** | Real cooks, real money, real students | Anyone on campus | Everything below |

Do **not** advertise level A to students. The dev database is on the free tier (it hibernates, no backups), and the legal items in section 3 are unresolved.

---

## 1. Get the test link up (level A) — about 1 hour

1. **[you] Wake/fix the Supabase dev project.** On 2026-12-11 it was hibernated and every database login failed (`password authentication failed`). Open the dashboard for `zimbo-eats-dev`; if it doesn't recover, *Settings → Database → Reset database password* (nothing in the app uses that password, so resetting it is safe).
2. **[eng] Confirm migration `20261203000008_food_photos.sql` is applied** to the dev project (the progress log confirms 0001–0007 only). Without it, cook photo upload fails.
3. **[you] Supabase → Authentication → Sign In / Providers:**
   - Turn on **Anonymous sign-ins** (buyers can't place orders without it — the long-standing blocker).
   - Leave **Email** on (cooks, riders and admins sign in with an emailed code).
   - Do **not** turn on CAPTCHA yet: the app doesn't send a CAPTCHA token, so buyer sign-in would break. (See item 10b.)
4. **[you] Authentication → URL Configuration:** set *Site URL* to the Vercel URL and add it to *Redirect URLs*.
5. **[you] Vercel:** import the GitHub repo with **Root Directory = `app`**. `app/vercel.json` already sets the build, SPA routing, caching and security headers. Add env vars (Production + Preview):
   - `VITE_SUPABASE_URL` = `https://rvshebbyhdxrrknrcqur.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the `sb_publishable_…` key (safe in the browser; **never** the secret/service-role key)
6. **[you] Make yourself admin:** open `/admin`, sign in once with your email, then in the SQL editor run
   `insert into admins (user_id, role) select id, 'SUPER' from auth.users where email = '<your email>';`
   Also: emailed sign-in codes use Supabase's built-in mailer (a few emails/hour). Fine for testing; set up custom SMTP (e.g. Resend, D-16) before onboarding many cooks.
7. **[you] End-to-end test on two phones:** buyer places an order → cook accepts → EcoCash ref → cook confirms → on the way (live map) → delivered. Repeat with cash + a rider.

## 2. Before real users (level B) — engineering

8. **[eng] Separate production Supabase project on Pro (~US$25/mo, D-19).** Free tier pauses after inactivity and has no backups — unacceptable once money changes hands. Apply migrations 0001–0008 + `reference_data`, **not** `seed.sql` (demo cooks).
9. **[eng] Real CUT drop spots (D-24)** with real names and coordinates; the seed uses generic names.
10. **[eng] Error monitoring (D-14):** Sentry free tier on the frontend. Today a crash on a student's phone is invisible to you.
10b. **[eng] Abuse protection on anonymous sign-in:** add Cloudflare Turnstile to the app, then enable CAPTCHA in Supabase Auth. Without it anyone can script unlimited anonymous buyers and fake orders. Also review Auth rate limits.
11. **[eng] Order alerts that work when the app is closed (D-07).** Cooks currently only hear the beep while the tab is open. Browser push at minimum; WhatsApp later.
12. **[eng] Admin tools for disputes:** view/cancel any order, suspend a cook or rider, record a complaint. Approval exists; moderation does not.
13. **[eng] Commission statements (D-03):** weekly owed-commission view per cook + a way to mark it paid and auto-pause overdue cooks.
14. **[eng] Terms + privacy pages in the app**, with an "I agree" on cook/rider sign-up.
15. **[eng] Field-test on Econet/NetOne Android phones** (live tracking, photo upload, install-to-home-screen) — only tested in desktop Chromium so far.
16. **[eng] Custom domain** (e.g. `zimboeats.co.zw`, D-17) on Vercel.

## 3. Before real users (level B) — business / legal (owner only)

17. **[you] Home-food legality (D-25):** ask Chinhoyi Municipality health dept whether cooks need a health certificate, and CUT Dean of Students whether outside vendors may deliver on campus. **This can stop the pilot outright; do it first.**
18. **[you] Terms of service + privacy policy (D-18).** You're collecting phone numbers and live location (Zimbabwe Cyber and Data Protection Act, 2021). Get them reviewed.
19. **[you] Company registration (D-18)** — needed for Paynow later; not needed for the cash/direct-EcoCash pilot.
20. **[you] Recruit 5–8 founding cooks and 2–3 riders**, ideally ones who already sell food on WhatsApp groups. Run a taste test (D-26).
21. **[you] A support line** (WhatsApp number) shown in the app for disputes.

## 4. Known risks to watch

- **OpenStreetMap tiles** (`tile.openstreetmap.org`) are free under a fair-use policy; move to a paid/self-hosted tile provider before heavy traffic (D-27 says review at 1,000 orders/month).
- **Cash on rider orders (D-29):** the rider holds the cook's money. Expect disputes; log every one.
- **Anonymous buyer accounts** are tied to one browser. Clearing data or switching phones loses order history. Fine for a pilot; phone OTP (D-05/D-16) fixes it later.
- **First-load size:** ~191 KB gzipped JS for buyers after the 2026-12-11 split (was ~241 KB). Fine on 4G; check on 3G during field tests.
