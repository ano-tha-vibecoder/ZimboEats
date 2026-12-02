import { useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import { dropSpots } from '../../data/seed'
import type { PaymentMethod } from '../../data/types'
import { useCart } from '../../store/cart'
import { useSession } from '../../store/session'
import { money, newId, normaliseZwPhone } from '../../lib/format'
import { paymentLabel } from '../../lib/orderFlow'
import { Button, Field, PageHeader, inputCls } from '../../components/ui'

const payHelp: Record<PaymentMethod, string> = {
  CASH: 'Pay the cook in cash when you get your food. Have the right change if you can.',
  ECOCASH_DIRECT: "After the cook accepts, we'll show their EcoCash number. Send the money and enter the SMS reference.",
  INNBUCKS_DIRECT: "After the cook accepts, we'll show their InnBucks number. Send the money and enter the reference.",
}

export default function Checkout() {
  useDbVersion()
  const nav = useNavigate()
  const { cookId, qty, clear } = useCart()
  const s = useSession()
  const cook = cookId ? repo.cook(cookId) : undefined

  const [fulfilment, setFulfilment] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY')
  const [spotId, setSpotId] = useState(s.dropSpotId ?? '')
  const [details, setDetails] = useState(s.dropDetails)
  const [name, setName] = useState(s.buyerName)
  const [phone, setPhone] = useState(s.buyerPhone)
  const [notes, setNotes] = useState('')
  const [pay, setPay] = useState<PaymentMethod>(cook?.paymentMethods[0] ?? 'CASH')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)
  // One key per checkout attempt: double-taps and retries can't create two orders (PRD C-12).
  const idemKey = useRef(newId())
  const [placed, setPlaced] = useState(false) // stops the empty-cart redirect racing the jump to the tracking page

  if (placed) return null
  if (!cook || !Object.keys(qty).length) return <Navigate to="/cart" replace />

  const lines = repo.menuFor(cook.id).filter((m) => qty[m.id])
  const subtotal = lines.reduce((sum, m) => sum + m.price * qty[m.id], 0)
  const opt = cook.delivery.find((d) => d.dropSpotId === spotId)
  const fee = fulfilment === 'DELIVERY' ? opt?.fee ?? 0 : 0
  const phoneOk = !!normaliseZwPhone(phone)
  const valid = name.trim() && phoneOk && (fulfilment === 'PICKUP' || (opt && details.trim()))

  async function placeOrder() {
    setTouched(true)
    if (!valid) return
    setBusy(true)
    setError(null)
    try {
      const order = await repo.placeOrder({
        idempotencyKey: idemKey.current,
        cookId: cook!.id,
        lines: lines.map((m) => ({ menuItemId: m.id, qty: qty[m.id] })),
        buyerName: name,
        buyerPhone: phone,
        fulfilment,
        dropSpotId: fulfilment === 'DELIVERY' ? spotId : null,
        dropDetails: details,
        notes,
        paymentMethod: pay,
      })
      s.setBuyer(name.trim(), phone)
      if (fulfilment === 'DELIVERY') s.setDrop(spotId, details)
      s.addOrder(order.id)
      setPlaced(true)
      nav(`/order/${order.id}`, { replace: true })
      clear()
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'Something went wrong. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const deliverable = dropSpots.filter((d) => cook.delivery.some((o) => o.dropSpotId === d.id))

  return (
    <div className="pb-24">
      <PageHeader title="Checkout" back />

      <section className="space-y-3 bg-white p-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1" role="radiogroup" aria-label="Delivery or collect">
          {(['DELIVERY', 'PICKUP'] as const).map((f) => (
            <button
              key={f}
              role="radio"
              aria-checked={fulfilment === f}
              disabled={f === 'PICKUP' && !cook.allowsPickup}
              onClick={() => setFulfilment(f)}
              className={`rounded-lg py-2 text-sm font-semibold ${fulfilment === f ? 'bg-white shadow' : 'text-stone-600'} disabled:opacity-40`}
            >
              {f === 'DELIVERY' ? '🛵 Drop it to me' : '🚶🏾 I’ll collect (free)'}
            </button>
          ))}
        </div>

        {fulfilment === 'DELIVERY' ? (
          <>
            <Field label="Drop-off spot" error={touched && !opt ? 'Choose where the cook should bring your food' : null}>
              <select className={inputCls} value={spotId} onChange={(e) => setSpotId(e.target.value)}>
                <option value="">Choose…</option>
                {deliverable.map((d) => {
                  const o = cook.delivery.find((x) => x.dropSpotId === d.id)!
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name} · {money(o.fee)} · ~{o.etaMinutes} min
                    </option>
                  )
                })}
              </select>
            </Field>
            <Field
              label="Exactly where?"
              hint="Hostel block and room, or what you're wearing at the gate"
              error={touched && !details.trim() ? 'Help the cook find you' : null}
            >
              <input className={inputCls} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. Block C, room 14" />
            </Field>
          </>
        ) : (
          <p className="rounded-xl bg-stone-50 p-3 text-sm">
            📍 Collect from: <b>{cook.pickupSpot}</b>
          </p>
        )}
      </section>

      <section className="mt-3 space-y-3 bg-white p-4">
        <Field label="Your name" error={touched && !name.trim() ? 'Required' : null}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
        </Field>
        <Field
          label="Phone number"
          hint="The cook calls this number if they can't find you"
          error={touched && !phoneOk ? 'Enter a valid Zim number, e.g. 077 123 4567' : null}
        >
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="077 123 4567" />
        </Field>
        <Field label="Note for the cook (optional)">
          <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. no chilli, extra gravy" />
        </Field>
      </section>

      <section className="mt-3 bg-white p-4">
        <p className="mb-2 text-sm font-medium">How will you pay?</p>
        <div className="space-y-2">
          {cook.paymentMethods.map((p) => (
            <label key={p} className={`flex cursor-pointer gap-3 rounded-xl p-3 ring-1 ${pay === p ? 'bg-brand-50 ring-brand-500' : 'ring-stone-200'}`}>
              <input type="radio" name="pay" checked={pay === p} onChange={() => setPay(p)} className="mt-1 accent-brand-600" />
              <span>
                <span className="block font-semibold">{paymentLabel[p]}</span>
                <span className="block text-xs text-stone-600">{payHelp[p]}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="mt-3 bg-white p-4 text-sm">
        {lines.map((m) => (
          <p key={m.id} className="flex justify-between py-0.5">
            <span>
              {qty[m.id]}× {m.name}
            </span>
            <span>{money(m.price * qty[m.id])}</span>
          </p>
        ))}
        <p className="mt-2 flex justify-between border-t border-stone-200 pt-2">
          <span>Drop-off fee</span>
          <span>{fulfilment === 'PICKUP' ? 'Free' : opt ? money(fee) : '—'}</span>
        </p>
        <p className="flex justify-between">
          <span>Service fee</span>
          <span className="text-brand-700">$0.00</span>
        </p>
        <p className="mt-2 flex justify-between text-base font-bold">
          <span>Total</span>
          <span>{money(subtotal + fee)}</span>
        </p>
      </section>

      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="fixed bottom-16 left-1/2 w-full max-w-md -translate-x-1/2 bg-white p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
        <Button block disabled={busy} onClick={placeOrder}>
          {busy ? 'Placing order…' : `Place order · ${money(subtotal + fee)}`}
        </Button>
      </div>
    </div>
  )
}
