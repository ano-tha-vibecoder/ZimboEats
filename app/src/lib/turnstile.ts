/**
 * Cloudflare Turnstile (bot check) for email sign-in. Supabase Auth verifies the token when
 * CAPTCHA protection is on (Authentication → Attack Protection). The script loads only when a site key is set.
 */
const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string
  reset(id: string): void
  remove(id: string): void
}
declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

export const captchaEnabled = () => !!SITE_KEY

let loading: Promise<TurnstileApi> | null = null
function load(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile missing')))
    s.onerror = () => {
      loading = null
      reject(new Error("Couldn't load the security check. Check your connection."))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** Render a widget; onToken(null) when it expires or fails. Returns a cleanup + reset handle. */
export async function mountCaptcha(el: HTMLElement, onToken: (t: string | null) => void, onError: (msg: string) => void) {
  const api = await load()
  const id = api.render(el, {
    sitekey: SITE_KEY,
    size: 'flexible',
    appearance: 'interaction-only', // invisible unless Cloudflare wants a tap
    callback: (t: string) => onToken(t),
    'expired-callback': () => onToken(null),
    'error-callback': () => {
      onToken(null)
      onError('Security check failed. Try again.')
    },
  })
  return { reset: () => api.reset(id), remove: () => api.remove(id) }
}
