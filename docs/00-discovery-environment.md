# Stage 1 — Environment & Constraints

_Inspected 2026-12-01 on the development machine (Windows 10 Pro)._

## Tooling

| Tool | Status | Notes |
|---|---|---|
| Node.js | ✅ v22.22.2 | LTS. Fine for Vite + React + TS. |
| npm / pnpm | ✅ 10.9.7 / 9.15.9 | **Use pnpm**: it is faster and its strict lockfile works well. |
| git | ✅ 2.49 | The project folder is **not yet a git repo**. Run `git init` at Stage 4. |
| GitHub CLI | ✅ logged in | We can create a private repo when we're ready. |
| Vercel CLI | ⚠️ v62.2.0 installed | `vercel whoami` timed out, so the login state is unconfirmed. |
| Supabase CLI | ❌ not installed | Use `pnpm dlx supabase` or add it as a dev dependency. Needed for migrations and local dev. |
| Docker | ⚠️ installed, **daemon not running** | The local Supabase stack (`supabase start`) needs Docker Desktop running. |
| psql | ❌ not installed | Optional. The Supabase CLI and Studio cover this. |
| Deno | ❌ not installed | Edge Functions run on Deno. The Supabase CLI bundles what is needed for local serve. |

## Supabase account

- The account has **2 existing projects, both INACTIVE (paused)**: `dissertation-tracker-sync` and `LYF`.
- The free plan allows a limited number of active projects. A new `zimbo-eats` project should be fine while those stay paused. **For the production pilot, use the Pro plan**: free projects pause when inactive and have no daily backups, which is unacceptable for real orders.

## Payments landscape (initial findings, still to be verified with providers)

- **EcoCash Open API (direct).** A developer portal with a sandbox at developers.ecocash.co.zw. Going live requires certification. ([mctaba guide](https://mctaba.com/learn/payments/zimbabwe/ecocash-api))
- **Paynow (aggregator).** One integration covers EcoCash, OneMoney, InnBucks, O'mari, ZimSwitch and Visa/Mastercard. Docs are at [developers.paynow.co.zw](https://developers.paynow.co.zw/about.html). Its official SDKs look old (latest updates seen in 2025 or earlier), so we would likely call the HTTP API directly from an Edge Function.
- Fees, settlement timing and merchant requirements are **unverified**. They must be confirmed with the provider before any integration work (brief §9, rule 1).

## Constraints identified

1. **Connectivity and devices.** Customers are mostly on low-to-mid Android phones with patchy mobile data. That calls for a small JS bundle, compressed images, offline-tolerant UI and idempotent order submission.
2. **Merchants are not tech-first.** Order alerts must be loud and reliable. An email-only alert is likely too slow for a kitchen (see decision D-07).
3. **Cash dominates.** The commission on cash orders cannot be collected at payment time, so the platform carries receivables from merchants (see D-03).
4. **Currency.** USD only for MVP, but schema columns carry `currency` from day one.
5. **Single operator.** One person runs the admin side at launch, so the admin tooling should cover essentials only.
6. **Legal/regulatory.** Consumer data falls under the Zimbabwe Cyber and Data Protection Act. Business registration and ZIMRA tax treatment of commission income need confirming. This is outside engineering, but it blocks the launch.

## Actions needed before Stage 4
- Start Docker Desktop, or decide to develop straight against a hosted Supabase dev project.
- Confirm the Vercel login (`vercel login`).
- Create a `zimbo-eats` Supabase project (dev), and later a separate prod project.
