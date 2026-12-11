# Launch checklist (CUT pilot)

Written 2026-12-11, updated the same day after email login, admin tools, fee statements, push alerts, Sentry and Turnstile were built. Ordered by what blocks what. Items marked **[you]** need the owner; **[eng]** is code/config work.

"Live" means two different things — don't mix them up:

| Level | What it is | Who can use it | Blocked by |
|---|---|---|---|
| **A. Public test link** | The app on a `*.vercel.app` URL, backed by `zimbo-eats-dev` | You + a handful of trusted testers | Steps 1–4 only |
| **B. Real pilot at CUT** | Real cooks, real money, real students | Anyone on campus | Everything below |

Do **not** advertise level A to students. The dev database is on the free tier (it hibernates, no backups), and the legal items in section 3 are unresolved.

---

## 1. Get the test link up (level A) — about 1 hour

1. **[you] Wake/fix the Supabase dev project.** On 2026-12-11 it was hibernated and every database login failed (`password authentication failed`). Open the dashboard for `zimbo-eats-dev`; if it doesn't recover, *Settings → Database → Reset database password* (nothing in the app uses that password, so resetting it is safe).
2. **[eng] Apply migrations `…0008_food_photos.sql` (if missing) and `…0009_launch_ops.sql`** to the dev project. The progress log only confirms 0001–0007.
3. **[you] Supabase → Authentication → Sign In / Providers:** everyone now signs in with an emailed code, buyers included. Keep **Email** on and turn **Anonymous sign-ins off**. Do **not** turn on CAPTCHA until the Turnstile key is deployed (see `05-service-setup.md` §2).
4. **[you] Authentication → URL Configuration:** set *Site URL* to the Vercel URL and add `https://<your-vercel-url>/**` to *Redirect URLs*.
5. **[you] Vercel:** import the GitHub repo with **Root Directory = `app`**. `app/vercel.json` already sets the build, SPA routing, caching and security headers. Add env vars (Production + Preview):
   - `VITE_SUPABASE_URL` = `https://rvshebbyhdxrrknrcqur.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the `sb_publishable_…` key (safe in the browser; **never** the secret/service-role key)
6. **[you] Make yourself admin:** open `/admin`, sign in once with your email, then in the SQL editor run
   `insert into admins (user_id, role) select id, 'SUPER' from auth.users where email = '<your email>';`
   **Testing caveat:** until custom SMTP is set up, Supabase's built-in mailer sends only a few emails an hour, and only to your Supabase team's addresses. Add your testers to the Supabase organisation, or do §1 of `05-service-setup.md` first.
7. **[you] End-to-end test on two phones:** buyer places an order → cook accepts → EcoCash ref → cook confirms → on the way (live map) → delivered. Repeat with cash + a rider.

## 2. Before real users (level B) — engineering

8. **[eng] Separate production Supabase project on Pro (~US$25/mo, D-19).** The free tier pauses after inactivity and has no backups, which is unacceptable once money changes hands. Apply migrations 0001–0009 (0004 holds the reference data). **Don't** run `seed.sql`: it adds demo cooks.
9. **[eng] Real CUT drop spots (D-24)** with real names and coordinates; the seed uses generic names.
10. ✅ **Built:** Sentry crash reports (D-14). **[you]** Create the project and add `VITE_SENTRY_DSN` (`05-service-setup.md` §4).
10b. ✅ **Built:** Turnstile bot check on sign-in, plus a limit of 6 orders per buyer per hour. **[you]** Add the keys in the right order (§2).
11. ✅ **Built:** push alerts with the app closed (D-07), including the 5-minute "not accepted" admin alert. **[you]** VAPID keys, deploy `send-push`, two Vault secrets (§3). **[eng]** Field-test on budget Android phones (battery savers).
12. ✅ **Built:** admin Orders / Problems / People tabs:
   - rescue stuck orders and settle payment disputes
   - suspend or reinstate buyers, cooks and riders
   - buyers report problems from the order page
13. ✅ **Built:** weekly fee statements (D-03) for cooks. Admins record payments, and kitchens pause automatically when the oldest unpaid week is more than 14 days past due. **[you]** Set `commission_pay_to` (§0).
13b. **[you] Custom SMTP via Resend (D-16).** **This now blocks launch**, because every buyer needs a sign-in email. It needs the domain from item 16 (`05-service-setup.md` §1).
14. **[eng] Terms + privacy pages in the app**, with an "I agree" on cook/rider sign-up.
15. **[eng] Field-test on Econet/NetOne Android phones** (live tracking, photo upload, install-to-home-screen) — only tested in desktop Chromium so far.
16. **[you] Custom domain** (e.g. `zimboeats.co.zw`, D-17), on Vercel and in Resend. **Do this early:** item 13b depends on it.

## 3. Before real users (level B) — business / legal (owner only)

17. **[you] Home-food legality (D-25):** ask Chinhoyi Municipality health dept whether cooks need a health certificate, and CUT Dean of Students whether outside vendors may deliver on campus. **This can stop the pilot outright; do it first.**
18. **[you] Terms of service + privacy policy (D-18).** You're collecting phone numbers and live location (Zimbabwe Cyber and Data Protection Act, 2021). Get them reviewed.
19. **[you] Company registration (D-18)** — needed for Paynow later; not needed for the cash/direct-EcoCash pilot.
20. **[you] Recruit 5–8 founding cooks and 2–3 riders**, ideally ones who already sell food on WhatsApp groups. Run a taste test (D-26).
21. **[you] A support line** (WhatsApp number) shown in the app for disputes.

## 4. Known risks to watch

- **OpenStreetMap tiles** (`tile.openstreetmap.org`) are free under a fair-use policy; move to a paid/self-hosted tile provider before heavy traffic (D-27 says review at 1,000 orders/month).
- **Cash on rider orders (D-29):** the rider holds the cook's money. Expect disputes; log every one.
- **Email sign-in friction:** every buyer must open their email once per phone before their first order, so some will drop off at checkout. Watch checkout completion. If it's bad, phone OTP (D-05/D-16) is the fix, but SMS in Zimbabwe costs money per message.
- **Email deliverability:** codes landing in spam kill sign-ups. Set up the Resend domain properly (SPF/DKIM) and test with Gmail, Yahoo and student university addresses.
- **Push on budget Android phones** can be delayed or dropped by battery savers. The in-app beep is still the backup for cooks with the screen on.
- **First-load size:** about 197 KB of gzipped JS for buyers (was about 241 KB before the 2026-12-11 split). Fine on 4G; check on 3G during field tests.
