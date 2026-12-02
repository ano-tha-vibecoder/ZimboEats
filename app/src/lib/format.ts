/** Money is handled in integer cents internally to avoid float drift. */
export const toCents = (usd: number) => Math.round(usd * 100)
export const fromCents = (cents: number) => cents / 100
export const money = (usd: number) => `$${usd.toFixed(2)}`

/** Round half up to 2dp, as required by the commission rules (PRD §6). */
export const roundMoney = (usd: number) => fromCents(Math.round(usd * 100 + Number.EPSILON))

/**
 * Normalises Zimbabwe mobile numbers to +2637XXXXXXXX.
 * Accepts 07XXXXXXXX, 7XXXXXXXX, 2637XXXXXXXX and +263 7X XXX XXXX. Returns null if invalid.
 */
export function normaliseZwPhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, '').replace(/^\+/, '')
  let local: string
  if (digits.startsWith('263')) local = digits.slice(3)
  else if (digits.startsWith('0')) local = digits.slice(1)
  else local = digits
  // Econet 77/78, NetOne 71, Telecel 73
  return /^7[1378]\d{7}$/.test(local) ? `+263${local}` : null
}

export const prettyPhone = (e164: string) =>
  e164.replace(/^\+263(\d{2})(\d{3})(\d{4})$/, '+263 $1 $2 $3')

export const waLink = (e164: string, text: string) =>
  `https://wa.me/${e164.replace('+', '')}?text=${encodeURIComponent(text)}`

export function timeAgo(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  return new Date(iso).toLocaleDateString()
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Is "now" inside [from, until)? Handles windows that cross midnight. */
export function isWithinHours(from: string, until: string, now = new Date()): boolean {
  const n = now.getHours() * 60 + now.getMinutes()
  const f = toMinutes(from)
  const u = toMinutes(until)
  return f <= u ? n >= f && n < u : n >= f || n < u
}

export const newId = () =>
  crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

/** Short, unambiguous order code (no 0/O/1/I). */
export function orderCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  for (const b of bytes) s += alphabet[b % alphabet.length]
  return `ZE-${s}`
}
