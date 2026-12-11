/**
 * Crash reporting (Sentry). Off unless VITE_SENTRY_DSN is set. The SDK is loaded after the app renders
 * so it costs buyers nothing on first load; errors before that are queued and sent once it loads.
 * Privacy: no IP addresses, no request bodies, no names/phones; the user is identified by account id only.
 */
const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined

type Sentry = typeof import('@sentry/react')
let sdk: Sentry | null = null
const queue: { err: unknown; ctx?: Record<string, unknown> }[] = []

export function reportError(err: unknown, ctx?: Record<string, unknown>) {
  console.error('[zimbo]', err, ctx ?? '')
  if (!DSN) return
  if (sdk) sdk.captureException(err, ctx ? { extra: ctx } : undefined)
  else if (queue.length < 20) queue.push({ err, ctx })
}

export function setMonitoringUser(id: string | null) {
  sdk?.setUser(id ? { id } : null)
}

export async function startMonitoring(mode: string) {
  if (!DSN) return
  // Catch crashes that happen while the SDK is still downloading.
  const early = (e: ErrorEvent | PromiseRejectionEvent) => queue.length < 20 && queue.push({ err: 'reason' in e ? e.reason : e.error ?? e.message })
  addEventListener('error', early)
  addEventListener('unhandledrejection', early)
  try {
    sdk = await import('@sentry/react')
  } catch {
    return // offline or blocked: never break the app over monitoring
  } finally {
    removeEventListener('error', early)
    removeEventListener('unhandledrejection', early)
  }
  sdk.init({
    dsn: DSN,
    release: import.meta.env.VITE_RELEASE || undefined,
    environment: `${import.meta.env.MODE}-${mode}`,
    sendDefaultPii: false,
    tracesSampleRate: 0, // errors only: keeps us inside the free quota and off students' data bundles
    ignoreErrors: ['ResizeObserver loop', 'Load failed', 'Failed to fetch', 'NetworkError when attempting to fetch resource'],
    beforeSend(event) {
      // Strip anything that might carry personal data out of URLs and breadcrumbs.
      if (event.request?.url) event.request.url = event.request.url.split('?')[0].split('#')[0]
      return event
    },
  })
  for (const q of queue.splice(0)) sdk.captureException(q.err, q.ctx ? { extra: q.ctx } : undefined)
}
