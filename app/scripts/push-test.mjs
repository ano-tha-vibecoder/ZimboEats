// Checks the Edge Function's Web Push code against the reference implementation (web-push / http_ece):
// payloads it encrypts must decrypt with the subscriber's private key, and VAPID tokens must verify.
// Usage: pnpm push:test
import { createECDH, randomBytes, createPublicKey, verify } from 'node:crypto'
import { createServer } from 'node:http'
import ece from 'http_ece'
import webpush from 'web-push'
import { encryptPayload, sendWebPush, vapidAuthorization, b64uDecode, b64uEncode } from '../../supabase/functions/_shared/webpush.ts'

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ✓ ${name}`)
  } catch (e) {
    failed++
    console.log(`  ✗ ${name}\n      ${e.stack}`)
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m)
}

// A fake browser subscription.
const ua = createECDH('prime256v1')
ua.generateKeys()
const sub = { p256dh: b64uEncode(ua.getPublicKey()), auth: b64uEncode(randomBytes(16)) }
const vapid = { ...webpush.generateVAPIDKeys(), subject: 'mailto:ops@example.com' }
const decrypt = (body) => ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: sub.auth })

console.log('Web Push (RFC 8291 / 8292)')
await test('payload decrypts with the subscriber key (reference http_ece)', async () => {
  const msg = JSON.stringify({ title: 'New order ZE-AB12', body: 'Tatenda · to Hostel 3. Tap to accept.', url: '/cook' })
  const out = decrypt(await encryptPayload(new TextEncoder().encode(msg), sub))
  assert(out.toString('utf8') === msg, `got ${out}`)
})
await test('every message uses a fresh key and salt', async () => {
  const a = await encryptPayload(new Uint8Array([1, 2, 3]), sub)
  const b = await encryptPayload(new Uint8Array([1, 2, 3]), sub)
  assert(Buffer.compare(Buffer.from(a), Buffer.from(b)) !== 0, 'identical ciphertexts')
})
await test('unicode and a 3000-byte payload round-trip; bigger is refused', async () => {
  const msg = 'Mai Tino’s 🍲 ' + 'x'.repeat(2980)
  const bytes = new TextEncoder().encode(msg).slice(0, 3000)
  assert(Buffer.compare(decrypt(await encryptPayload(bytes, sub)), Buffer.from(bytes)) === 0, 'mismatch')
  let threw = false
  await encryptPayload(new Uint8Array(3001), sub).catch(() => (threw = true))
  assert(threw, 'expected size error')
})
await test('bad subscription keys are rejected', async () => {
  let threw = 0
  await encryptPayload(new Uint8Array(1), { ...sub, p256dh: b64uEncode(randomBytes(65)) }).catch(() => threw++)
  await encryptPayload(new Uint8Array(1), { ...sub, auth: b64uEncode(randomBytes(8)) }).catch(() => threw++)
  assert(threw === 2, `threw ${threw}`)
})
await test('VAPID token: ES256 signature verifies, audience = push service origin, k = public key', async () => {
  const h = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc:123', vapid)
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/)
  assert(k === vapid.publicKey, 'k mismatch')
  const [hd, pl, sg] = t.split('.')
  const claims = JSON.parse(Buffer.from(b64uDecode(pl)).toString())
  assert(claims.aud === 'https://fcm.googleapis.com', `aud ${claims.aud}`)
  assert(claims.sub === vapid.subject && claims.exp > Date.now() / 1000 + 3600 && claims.exp <= Date.now() / 1000 + 24 * 3600, 'claims')
  const pub = b64uDecode(vapid.publicKey)
  const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33)) }, format: 'jwk' })
  assert(verify('sha256', Buffer.from(`${hd}.${pl}`), { key, dsaEncoding: 'ieee-p1363' }, b64uDecode(sg)), 'signature does not verify')
})
await test('HTTP request to the push service has the right headers; 410 means "delete subscription"', async () => {
  let seen
  const srv = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      seen = { headers: req.headers, body: Buffer.concat(chunks) }
      res.writeHead(req.url === '/gone' ? 410 : 201).end()
    })
  })
  await new Promise((r) => srv.listen(0, r))
  const base = `http://127.0.0.1:${srv.address().port}`
  const ok = await sendWebPush({ ...sub, endpoint: `${base}/ok` }, '{"title":"hi"}', vapid, { ttl: 600, topic: 'order-123' })
  assert(ok.ok && !ok.gone && ok.status === 201, JSON.stringify(ok))
  assert(seen.headers['content-encoding'] === 'aes128gcm' && seen.headers.ttl === '600' && seen.headers.urgency === 'high', JSON.stringify(seen.headers))
  assert(/^[A-Za-z0-9_-]{1,32}$/.test(seen.headers.topic), `topic ${seen.headers.topic}`)
  assert(decrypt(seen.body).toString() === '{"title":"hi"}', 'body')
  const gone = await sendWebPush({ ...sub, endpoint: `${base}/gone` }, '{}', vapid)
  assert(gone.gone && !gone.ok, JSON.stringify(gone))
  srv.close()
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
