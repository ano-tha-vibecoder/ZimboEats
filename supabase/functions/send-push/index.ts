/**
 * send-push: delivers one row of public.notifications to every device the user registered.
 * Called by the database (private.dispatch_push → pg_net) with { id }, never by browsers.
 *
 * Deploy with JWT verification OFF (the caller is the database, authenticated by x-push-secret):
 *   supabase functions deploy send-push --no-verify-jwt
 * Secrets (supabase secrets set …):
 *   PUSH_WEBHOOK_SECRET  long random string; the same value goes in Vault as `ze_push_secret`
 *   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY   from `npx web-push generate-vapid-keys` (public key also = VITE_VAPID_PUBLIC_KEY)
 *   VAPID_SUBJECT        mailto:you@yourdomain
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
 */
import { sendWebPush, type Vapid } from '../_shared/webpush.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const SUPABASE_URL = env('SUPABASE_URL')
const SERVICE_KEY = env('SUPABASE_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY')
const SECRET = env('PUSH_WEBHOOK_SECRET')
const vapid: Vapid = { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), subject: env('VAPID_SUBJECT') || 'mailto:ops@zimboeats.invalid' }

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** PostgREST with the service key (bypasses RLS; this function is the only server-side reader of the outbox). */
async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }
  if (SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SERVICE_KEY}` // legacy JWT service_role key
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } })
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path.split('?')[0]} → ${res.status} ${(await res.text()).slice(0, 200)}`)
  return res.status === 204 || init.method === 'PATCH' || init.method === 'DELETE' ? null : res.json()
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (!sameSecret(req.headers.get('x-push-secret') ?? '', SECRET)) return json(401, { error: 'unauthorized' })
  if (!vapid.publicKey || !vapid.privateKey || !SERVICE_KEY) return json(500, { error: 'function not configured' })

  const { id } = await req.json().catch(() => ({ id: null }))
  if (!Number.isInteger(id)) return json(400, { error: 'id required' })

  const [n] = (await rest(`notifications?id=eq.${id}&select=*`)) as {
    id: number; user_id: string; title: string; body: string; url: string; tag: string | null; sent_at: string | null; attempts: number
  }[]
  if (!n) return json(404, { error: 'not found' })
  if (n.sent_at) return json(200, { skipped: 'already sent' })
  await rest(`notifications?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ attempts: n.attempts + 1 }) })

  const subs = (await rest(`push_subscriptions?user_id=eq.${n.user_id}&select=id,endpoint,p256dh,auth`)) as {
    id: number; endpoint: string; p256dh: string; auth: string
  }[]
  const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag ?? undefined })

  let delivered = 0
  const errors: string[] = []
  await Promise.all(
    subs.map(async (s) => {
      try {
        const r = await sendWebPush(s, payload, vapid, { ttl: 3600, urgency: 'high', topic: n.tag ?? undefined })
        if (r.ok) delivered++
        else if (r.gone) await rest(`push_subscriptions?id=eq.${s.id}`, { method: 'DELETE' })
        else errors.push(`${new URL(s.endpoint).host}: ${r.status} ${r.body ?? ''}`)
      } catch (e) {
        errors.push(String((e as Error).message ?? e))
      }
    }),
  )

  // Sent if at least one device got it, or nothing is left to try (all subscriptions were dead).
  const done = delivered > 0 || errors.length === 0
  await rest(`notifications?id=eq.${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ sent_at: done ? new Date().toISOString() : null, error: errors.length ? errors.join(' | ').slice(0, 1000) : null }),
  })
  return json(200, { delivered, failed: errors.length })
})
