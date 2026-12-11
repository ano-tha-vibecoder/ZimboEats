/**
 * Minimal Web Push sender: RFC 8291 payload encryption (aes128gcm, RFC 8188) + RFC 8292 VAPID.
 * Uses only WebCrypto, so it runs unchanged in Supabase Edge Functions (Deno) and in Node tests.
 * Keys are the standard base64url strings produced by `npx web-push generate-vapid-keys`.
 */
const enc = new TextEncoder()
/** Bytes backed by a plain ArrayBuffer (what WebCrypto's BufferSource type requires). */
type Bytes = Uint8Array<ArrayBuffer>

export function b64uDecode(s: string): Bytes {
  let t = s.replace(/-/g, '+').replace(/_/g, '/')
  while (t.length % 4) t += '='
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0))
}

export function b64uEncode(b: Bytes): string {
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concat(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

export interface PushSubscriptionKeys {
  endpoint: string
  p256dh: string // base64url, 65-byte uncompressed P-256 point
  auth: string // base64url, 16 bytes
}

export const MAX_PAYLOAD_BYTES = 3000 // push services accept ~4 KB including overhead

/** Encrypt one payload for one subscription (single aes128gcm record). */
export async function encryptPayload(payload: Bytes, sub: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>): Promise<Bytes> {
  if (payload.length > MAX_PAYLOAD_BYTES) throw new Error(`payload too large (${payload.length} bytes)`)
  const uaPublic = b64uDecode(sub.p256dh)
  const authSecret = b64uDecode(sub.auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('bad p256dh key')
  if (authSecret.length !== 16) throw new Error('bad auth secret')

  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  const ikm = await hkdf(authSecret, ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))))

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, cipher)
}

export interface Vapid {
  publicKey: string // base64url, 65 bytes
  privateKey: string // base64url, 32 bytes
  subject: string // "mailto:ops@example.com" or an https URL
}

/** `Authorization` header value for one push service origin. */
export async function vapidAuthorization(endpoint: string, v: Vapid, ttlSeconds = 12 * 3600): Promise<string> {
  const pub = b64uDecode(v.publicKey)
  if (pub.length !== 65) throw new Error('bad VAPID public key')
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: v.privateKey, x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const part = (o: unknown) => b64uEncode(enc.encode(JSON.stringify(o)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + ttlSeconds, sub: v.subject })}`
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)))
  return `vapid t=${unsigned}.${b64uEncode(sig)}, k=${v.publicKey}`
}

export interface SendResult {
  status: number
  /** The subscription is dead (unsubscribed / expired): delete it. */
  gone: boolean
  ok: boolean
  body?: string
}

export async function sendWebPush(
  sub: PushSubscriptionKeys,
  payload: string,
  vapid: Vapid,
  opts: { ttl?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string; fetchImpl?: typeof fetch } = {},
): Promise<SendResult> {
  const body = await encryptPayload(enc.encode(payload), sub)
  const headers: Record<string, string> = {
    Authorization: await vapidAuthorization(sub.endpoint, vapid),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 3600),
    Urgency: opts.urgency ?? 'high',
  }
  // Topic: a newer message replaces an undelivered one with the same topic (max 32 url-safe chars, so hash it).
  if (opts.topic) headers.Topic = b64uEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(opts.topic)))).slice(0, 22)
  const res = await (opts.fetchImpl ?? fetch)(sub.endpoint, { method: 'POST', headers, body })
  const text = res.ok ? undefined : (await res.text()).slice(0, 300)
  return { status: res.status, ok: res.ok, gone: res.status === 404 || res.status === 410, body: text }
}
