/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Web Push public key (`npx web-push generate-vapid-keys`). Push alerts are hidden without it. */
  readonly VITE_VAPID_PUBLIC_KEY?: string
  /** Cloudflare Turnstile site key. Must match the secret set in Supabase → Auth → Bot and Abuse Protection. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** Sentry DSN for crash reports. Monitoring is off without it. */
  readonly VITE_SENTRY_DSN?: string
  /** Set at build time (git commit) so crash reports name the release. */
  readonly VITE_RELEASE?: string
}
