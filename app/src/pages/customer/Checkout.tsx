import { useRef, useState, type ReactNode } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import type { PaymentMethod } from '../../data/types'
import { useCart } from '../../store/cart'
import { useSession } from '../../store/session'
import { money, newId, normaliseZwPhone, prettyPhone } from '../../lib/format'
import { paymentLabel } from '../../lib/orderFlow'
import { dishPhoto } from '../../lib/photos'
import { DETAILS_MAX, getPin, isHostel, mapsLink, withPin, type Pin } from '../../lib/location'
import { FoodImage } from '../../components/FoodArt'
import { EmailSignIn } from '../../components/EmailSignIn'
import { Icon, type IconName } from '../../components/Icon'
import { Button, Field, PageHeader, Row, inputCls } from '../../components/ui'

const payHelp: Record<PaymentMethod, string> = {
  CASH: 'Pay the cook in cash when you get your food. Have the right change if you can.',
  ECOCASH_DIRECT: "After the cook accepts, we'll show their EcoCash number. Send the money and enter the SMS reference.",
  INNBUCKS_DIRECT: "After the cook accepts, we'll show their InnBucks number. Send the money and enter the reference.",
}
const payIcon: Record<PaymentMethod, { icon: IconName; cls: string }> = {
  CASH: { icon: 'Wallet', cls: 'bg-brand-50 text-brand-700' },
  ECOCASH_DIRECT: { icon: 'Call', cls: 'bg-blue-50 text-blue-700' },
  INNBUCKS_DIRECT: { icon: 'Send', cls: 'bg-orange-50 text-orange-700' },
}

function Step({ n, icon, title, children }: { n: number; icon: IconName; title: string; children: ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-2xl bg-brand-600 text-white shadow-brand">
          <Icon name={icon} set="bold" size={20} />
        </span>
        <div>
          <p className="text-[11px] font-bold tracking-wider text-muted uppercase">Step {n}</p>
          <h2 className="text-base leading-tight font-extrabold">{title}</h2>
        </div>
      </div>
      {children}
    </section>
  )
}

export default function Checkout() {
  useDbVersion()
  const nav = useNavigate()
  const { cookId, qty, clear } = useCart()
  const s = useSession()
  const cook = cookId ? repo.cook(cookId) : undefined

  const [fulfilment, setFulfilment] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY')
  const [spotId, setSpotId] = useState(
    () => s.dropSpotId ?? (cook ? repo.dropSpots(cook.campusId).find((d) => isHostel(d.name) && cook.delivery.some((o) => o.dropSpotId === d.id))?.id : undefined) ?? '',
  )
  const [pin, setPin] = useState<Pin | null>(null)
  const [showAllSpots, setShowAllSpots] = useState(false)
  const [pinState, setPinState] = useState<'idle' | 'locating' | 'error'>('idle')
  const [pinErr, setPinErr] = useState<string | null>(null)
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
  const needsSignIn = repo.mode === 'live' && repo.auth().isAnonymous
  // A signed-in buyer on a new phone: fill in the name and number from their last order (once per profile).
  const profile = repo.profile()
  const profileKey = profile ? `${profile.fullName}|${profile.phone}` : null
  const [appliedProfile, setAppliedProfile] = useState<string | null>(null)
  if (profile && profileKey !== appliedProfile) {
    setAppliedProfile(profileKey)
    if (!name && profile.fullName) setName(profile.fullName)
    if (!phone && profile.phone) setPhone(prettyPhone(profile.phone))
  }

  if (placed) return null
  if (!cook || !Object.keys(qty).length) return <Navigate to="/cart" replace />

  const lines = repo.menuFor(cook.id).filter((m) => qty[m.id])
  const subtotal = lines.reduce((sum, m) => sum + m.price * qty[m.id], 0)
  const opt = cook.delivery.find((d) => d.dropSpotId === spotId)
  const fee = fulfilment === 'DELIVERY' ? opt?.fee ?? 0 : 0
  const phoneOk = !!normaliseZwPhone(phone)
  const placeOk = !!(details.trim() || pin)
  const valid = name.trim() && phoneOk && (fulfilment === 'PICKUP' || (opt && placeOk))

  async function placeOrder() {
    setTouched(true)
    if (needsSignIn) {
      document.getElementById('sign-in')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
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
        dropDetails: withPin(details, pin),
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

  const deliverable = repo
    .dropSpots(cook.campusId)
    .filter((d) => cook.delivery.some((o) => o.dropSpotId === d.id))
    .sort((a, b) => Number(isHostel(b.name)) - Number(isHostel(a.name)))
  const locate = async () => {
    setPinState('locating')
    setPinErr(null)
    try {
      setPin(await getPin())
      setPinState('idle')
    } catch (e) {
      setPinErr((e as Error).message)
      setPinState('error')
    }
  }
  const total = subtotal + fee

  return (
    <div>
      <PageHeader title="Checkout" subtitle={cook.displayName} back />

      <div className="container-app mt-3 lg:mt-6 lg:grid lg:grid-cols-[1fr_380px] lg:items-start lg:gap-8">
        <div className="space-y-4">
          <Step n={1} icon="Location" title="How do you want it?">
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-stone-100 p-1.5" role="radiogroup" aria-label="Delivery or collect">
              {(['DELIVERY', 'PICKUP'] as const).map((f) => (
                <button
                  key={f}
                  role="radio"
                  aria-checked={fulfilment === f}
                  disabled={f === 'PICKUP' && !cook.allowsPickup}
                  onClick={() => setFulfilment(f)}
                  className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition disabled:opacity-40 ${
                    fulfilment === f ? 'bg-white text-ink shadow-soft' : 'text-stone-500'
                  }`}
                >
                  <Icon name={f === 'DELIVERY' ? 'Discovery' : 'Bag2'} set={fulfilment === f ? 'bold' : 'light'} size={18} />
                  {f === 'DELIVERY' ? 'Drop it to me' : 'I’ll collect (free)'}
                </button>
              ))}
            </div>

            {fulfilment === 'DELIVERY' ? (
              <div className="mt-4 space-y-4">
                {/* Live location pin */}
                <div className={`rounded-2xl p-4 ring-1 transition ${pin ? 'bg-brand-50 ring-brand-200' : 'bg-sky-50/60 ring-sky-100'}`}>
                  <div className="flex items-start gap-3">
                    <span className={`relative grid size-11 shrink-0 place-items-center rounded-2xl text-white ${pin ? 'bg-brand-600' : 'bg-sky-600'}`}>
                      {pin && <span className="absolute inset-0 animate-ping rounded-2xl bg-brand-500/40" />}
                      <Icon name="Location" set="bold" size={22} className="relative" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold">{pin ? 'Live location pinned' : 'Share your live location'}</p>
                      <p className="text-xs text-muted">
                        {pin ? (
                          <>
                            Accurate to about {pin.accuracy} m.{' '}
                            <a href={mapsLink(pin)} target="_blank" rel="noreferrer" className="font-bold text-brand-700 underline">
                              Check on map
                            </a>
                          </>
                        ) : (
                          'The cook gets a map pin and walks straight to your door.'
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button type="button" size="sm" tone={pin ? 'secondary' : 'primary'} onClick={locate} disabled={pinState === 'locating'} className="flex-1">
                      <Icon name="Discovery" size={16} />
                      {pinState === 'locating' ? 'Finding you…' : pin ? 'Update pin' : 'Use my live location'}
                    </Button>
                    {pin && (
                      <Button type="button" size="sm" tone="ghost" onClick={() => setPin(null)}>
                        Remove
                      </Button>
                    )}
                  </div>
                  {pinErr && <p className="mt-2 text-xs font-medium text-red-600">{pinErr}</p>}
                </div>
                <div>
                  <p className="mb-2 text-sm font-bold">Drop-off spot</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {deliverable
                      .filter((d, i) => showAllSpots || isHostel(d.name) || d.id === spotId || i < 2)
                      .map((d) => {
                      const o = cook.delivery.find((x) => x.dropSpotId === d.id)!
                      const active = spotId === d.id
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSpotId(d.id)}
                          aria-pressed={active}
                          className={`flex items-center gap-3 rounded-2xl p-3 text-left transition ${
                            active ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-stone-50 ring-1 ring-stone-100 hover:bg-stone-100'
                          }`}
                        >
                          <Icon name={isHostel(d.name) ? 'Home' : 'Location'} set={active ? 'bold' : 'light'} size={20} className={active ? 'text-brand-600' : 'text-stone-400'} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold">{d.name}</span>
                            <span className="block text-xs text-muted">
                              {o.fee === 0 ? 'Free' : money(o.fee)} · ~{o.etaMinutes} min
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  {!showAllSpots && deliverable.some((d, i) => !(isHostel(d.name) || d.id === spotId || i < 2)) && (
                    <button type="button" onClick={() => setShowAllSpots(true)} className="mt-2 flex items-center gap-1 text-sm font-bold text-brand-700">
                      Show other spots <Icon name="ChevronDown" size={16} />
                    </button>
                  )}
                  {touched && !opt && (
                    <p className="mt-2 flex items-center gap-1 text-xs font-medium text-red-600">
                      <Icon name="Danger" size={14} /> Choose where the cook should bring your food
                    </p>
                  )}
                </div>
                <Field
                  label={pin ? 'Room or landmark (optional)' : 'Exactly where?'}
                  hint="Hostel block and room number"
                  error={touched && !placeOk ? 'Pin your location or tell the cook where you are' : null}
                >
                  <input className={inputCls} maxLength={DETAILS_MAX} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="e.g. Block C, room 14" />
                </Field>
              </div>
            ) : (
              <p className="mt-4 flex items-center gap-3 rounded-2xl bg-ember-50 p-4 text-sm">
                <Icon name="Location" set="bold" size={22} className="text-ember-500" />
                <span>
                  Collect from <b>{cook.pickupSpot}</b>
                </span>
              </p>
            )}
          </Step>

          <Step n={2} icon="User" title="Your details">
            {needsSignIn ? (
              <div id="sign-in" className="mb-4 rounded-2xl bg-sky-50/70 p-4 ring-1 ring-sky-100">
                <p className="mb-3 text-sm font-bold">Sign in with your email to place your order</p>
                <EmailSignIn compact intro="Your orders, receipts and alerts stay with your account, even if you change phones." />
              </div>
            ) : (
              repo.mode === 'live' && <p className="mb-3 text-xs text-muted">Signed in as {repo.auth().email}</p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" error={touched && !name.trim() ? 'Required' : null}>
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="Tatenda" />
              </Field>
              <Field label="Phone number" hint="The cook calls this if they can't find you" error={touched && !phoneOk ? 'Enter a valid Zim number, e.g. 077 123 4567' : null}>
                <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="077 123 4567" />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Note for the cook (optional)">
                <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. no chilli, extra gravy" />
              </Field>
            </div>
          </Step>

          <Step n={3} icon="Wallet" title="How will you pay?">
            <div className="space-y-2">
              {cook.paymentMethods.map((p) => {
                const active = pay === p
                return (
                  <label
                    key={p}
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl p-4 transition ${active ? 'bg-brand-50/60 ring-2 ring-brand-500' : 'ring-1 ring-stone-200 hover:bg-stone-50'}`}
                  >
                    <input type="radio" name="pay" checked={active} onChange={() => setPay(p)} className="sr-only" />
                    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${payIcon[p].cls}`}>
                      <Icon name={payIcon[p].icon} set="bold" size={20} />
                    </span>
                    <span className="flex-1">
                      <span className="block font-extrabold">{paymentLabel[p]}</span>
                      <span className="mt-0.5 block text-xs text-muted">{payHelp[p]}</span>
                    </span>
                    <span className={`mt-1 grid size-5 shrink-0 place-items-center rounded-full ring-2 ${active ? 'bg-brand-600 ring-brand-600' : 'ring-stone-300'}`}>
                      {active && <span className="size-2 rounded-full bg-white" />}
                    </span>
                  </label>
                )
              })}
            </div>
          </Step>
        </div>

        <aside className="mt-4 lg:sticky lg:top-24 lg:mt-0">
          <div className="card p-5">
            <p className="mb-3 font-extrabold">Order summary</p>
            <ul className="space-y-3">
              {lines.map((m) => (
                <li key={m.id} className="flex items-center gap-3 text-sm">
                  <FoodImage photo={dishPhoto(m)} alt="" tag={false} className="size-11 shrink-0" rounded="rounded-xl" />
                  <span className="min-w-0 flex-1 truncate">
                    <b>{qty[m.id]}×</b> {m.name}
                  </span>
                  <span className="font-bold tabular-nums">{money(m.price * qty[m.id])}</span>
                </li>
              ))}
            </ul>
            <div className="my-3 h-px bg-stone-100" />
            <Row label="Food" value={money(subtotal)} />
            <Row label="Drop-off fee" value={fulfilment === 'PICKUP' ? 'Free' : opt ? money(fee) : '—'} muted />
            <Row label="Service fee" value={<span className="font-bold text-brand-700">$0.00</span>} muted />
            <div className="my-3 h-px bg-stone-100" />
            <Row label="Total" value={money(total)} strong />

            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-sm text-red-800">
                <Icon name="Danger" size={18} className="mt-px" />
                {error}
              </p>
            )}
            <Button block size="lg" className="mt-4 hidden lg:flex" disabled={busy} onClick={placeOrder}>
              {busy ? 'Placing order…' : needsSignIn ? 'Sign in to place order' : `Place order · ${money(total)}`}
            </Button>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
              <Icon name="Lock" size={14} /> You only pay after the cook accepts.
            </p>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-[4.6rem] z-20 border-t border-black/5 bg-white/95 p-3 backdrop-blur-xl lg:hidden">
        <Button block size="lg" disabled={busy} onClick={placeOrder}>
          {busy ? 'Placing order…' : needsSignIn ? 'Sign in to place order' : `Place order · ${money(total)}`}
        </Button>
      </div>
      <div className="h-24 lg:hidden" />
    </div>
  )
}
