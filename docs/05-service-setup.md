# Service setup: email login, bot check, push alerts, crash reports

Written 2026-12-11 alongside migration `20261211000009_launch_ops.sql`. The code for all of this is built and tested. What's below is account and dashboard setup that only the owner can do. Dashboard menu names change from time to time, so if one doesn't match, look for the closest equivalent.

Every feature switches itself off when its key is missing, so you can do these in any order **except** where a step says "after".

---

## 0. Database

Apply `supabase/migrations/20261211000009_launch_ops.sql` (and check that `…0008_food_photos.sql` is applied). It adds:
- the email-only rule for orders, plus a limit of 6 orders per buyer per hour
- admin tools, complaints, and commission statements with the automatic pause
- the push notification outbox

It also tries to enable `pg_net` and `pg_cron`. Check under Database → Extensions that both are on. If `pg_cron` isn't, two things stop working until you turn it on and re-run the last block of the migration:
- the 5-minute "order not accepted" admin alert
- the daily fee-pause check (admins can still press **Re-check pauses**)

Set the payment details cooks see on their fee statement:
```sql
update platform_settings set value = '"EcoCash 077 123 4567 (Zimbo Eats)"' where key = 'commission_pay_to';
```

## 1. Email login for everyone (blocker)

**Why this blocks launch:** Supabase's built-in email sender is only meant for testing. Per Supabase's docs (as of my knowledge; check the current wording on the SMTP settings page), it sends just a few emails an hour, and only to addresses in your Supabase team. Real buyers won't get their codes until custom SMTP is set up.

1. **Get a domain** (e.g. `zimboeats.co.zw`, or a `.com` while the `.co.zw` is being registered).
2. **Resend** (resend.com):
   - Add the domain and create the DNS records it shows you (SPF/DKIM). Wait until it says *Verified*.
   - Create an API key with *Sending access* only.
   - The free tier is roughly 100 emails/day and 3,000/month (check current limits). That's fine for a pilot, because each person signs in once per phone.
3. **Supabase → Authentication → Emails → SMTP settings:** turn on custom SMTP with these values:

   | Setting | Value |
   |---|---|
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | the Resend API key |
   | Sender | `Zimbo Eats <login@yourdomain>` |

4. **Authentication → Rate limits:** raise *emails sent per hour* (e.g. 100). Leave the per-address 60-second limit on.
5. **Authentication → Emails → Templates:**
   - Paste `supabase/templates/sign-in-code.html` into **both** *Magic link* and *Confirm signup*. New emails get "Confirm signup" and returning ones get "Magic link", and **both must show `{{ .Token }}`** or people get a link but no code.
   - Subject for both: `Your Zimbo Eats code: {{ .Token }}`
6. **Authentication → Sign In / Providers:** keep *Email* on and **turn off *Allow anonymous sign-ins***. The app no longer uses them, and the database refuses orders from anonymous accounts anyway.
7. **Authentication → URL Configuration:**
   - Site URL = your live URL.
   - Redirect URLs: add `https://yourdomain/**` and `https://*.vercel.app/**`. The link in the email returns people to the page they signed in from, such as checkout.

## 2. Bot check on sign-in (Cloudflare Turnstile)

Order matters. If you turn CAPTCHA on in Supabase before the app sends tokens, **nobody can sign in**.

1. Cloudflare dashboard → Turnstile → *Add widget*:
   - Hostnames: your domain, your `*.vercel.app` URL, and `localhost`.
   - Mode: *Managed*.
2. Vercel → add `VITE_TURNSTILE_SITE_KEY` = the site key, then **redeploy**. Check that you can still sign in.
3. **After that:** Supabase → Authentication → Attack Protection → enable CAPTCHA → Turnstile → paste the **secret** key.

## 3. Push alerts (cooks hear new orders with the app closed)

1. Generate keys once and keep the private key secret:
   ```bash
   npx web-push generate-vapid-keys
   openssl rand -hex 32          # this is the webhook secret
   ```
2. Vercel → `VITE_VAPID_PUBLIC_KEY` = the public key, then redeploy.
3. Supabase → Edge Functions → Secrets (or `supabase secrets set …`):

   | Secret | Value |
   |---|---|
   | `VAPID_PUBLIC_KEY` | the public key |
   | `VAPID_PRIVATE_KEY` | the private key |
   | `VAPID_SUBJECT` | `mailto:you@yourdomain` |
   | `PUSH_WEBHOOK_SECRET` | the hex string |

4. Deploy the function **with JWT verification off**. The database calls it and authenticates with the shared secret:
   ```bash
   supabase functions deploy send-push --no-verify-jwt --project-ref <ref>
   ```
5. Tell the database where to send, in the SQL editor:
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'ze_project_url');
   select vault.create_secret('<the same hex string>', 'ze_push_secret');
   ```
6. **Test:**
   - Open the app, sign in, and go to Profile → **Turn on alerts**.
   - Find your user id: `select id from auth.users where email = 'you@…';`
   - Send yourself a notification:
     ```sql
     select private.notify('<your user id>', 'Test', 'Hello from Zimbo Eats', '/');
     select id, sent_at, attempts, error from notifications order by id desc limit 5;
     select id, status_code, content from net._http_response order by id desc limit 5;
     ```
   - `sent_at` is filled in when at least one device got it. Anything that fails is retried every minute for an hour, up to 3 times.

**Limits:**
- **iPhone:** push only works after *Add to Home Screen* (iOS 16.4+). The app explains this when it applies.
- **Android:** Chrome works in the browser.
- **Battery savers** on some Android phones (Tecno, Infinix, Itel and similar) delay or drop notifications. Field-test on the phones your cooks actually use. Keep the in-app beep as the backup, and ask cooks to exempt the browser from battery optimisation.

What sends a push today:

| Who | When |
|---|---|
| Cook | new order, buyer says they've paid, rider on the way to collect, order cancelled |
| Buyer | accepted, declined, ready to collect, on the way, delivered, cancelled, delivery failed |
| Online riders on the campus | new delivery job |
| Every admin | order not accepted after 5 minutes |

The person who caused an event never gets a push about it.

## 4. Crash reports (Sentry)

1. sentry.io → new project → *React*. Copy the DSN.
2. Vercel → `VITE_SENTRY_DSN` = DSN, then redeploy. (The Sentry code is only included in the build when this is set, and it loads after the app shows.)

What's sent: errors only (no performance tracing), with no IP addresses, no names or phones, and the user identified by account id only. The URL query string and fragment are stripped.

Not done yet: uploading source maps, which makes stack traces readable. That needs a Sentry auth token in Vercel and `@sentry/vite-plugin`. Worth doing once you get real errors.

## 5. Vercel environment variables (summary)

| Variable | Required | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | `sb_publishable_…`. **Never** the secret/service-role key |
| `VITE_VAPID_PUBLIC_KEY` | for push | public half only |
| `VITE_TURNSTILE_SITE_KEY` | for bot check | site key, not secret key |
| `VITE_SENTRY_DSN` | for crash reports | DSNs are public by design |

`app/vercel.json` already allows Turnstile and Sentry in the Content Security Policy.
