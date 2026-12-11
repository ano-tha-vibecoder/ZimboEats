import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import type { Order } from '../../data/types'
import { useSession } from '../../store/session'
import { useActiveCook } from './useActiveCook'
import { money, prettyPhone, timeAgo, waLink } from '../../lib/format'
import { cookNextSteps, isActive, paymentLabel, paySplit, REJECT_REASONS } from '../../lib/orderFlow'
import { CourierLivePanel } from '../../components/LiveTracking'
import { armSharing } from '../../lib/liveLocation'
import { Badge, Button, EmptyState, Sheet } from '../../components/ui'
import { FoodImage } from '../../components/FoodArt'
import { Icon } from '../../components/Icon'
import { PushPrompt } from '../../components/PushPrompt'
import { cookPhoto } from '../../lib/photos'
import { splitPin } from '../../lib/location'

/** Loud-ish alert for new orders (PRD M-07). Uses WebAudio so no sound file is needed. */
function beep() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 880
      g.gain.setValueAtTime(0.3, ctx.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + t)
      o.stop(ctx.currentTime + t + 0.2)
    })
    navigator.vibrate?.([200, 100, 200])
  } catch {
    /* audio blocked until the user interacts with the page */
  }
}

export function CookSwitcher() {
  const { demoCookId, setDemoCook } = useSession()
  if (repo.mode !== 'demo') return null
  return (
    <select
      value={demoCookId}
      onChange={(e) => setDemoCook(e.target.value)}
      className="rounded-lg bg-white/15 px-2 py-1 text-xs text-white"
      aria-label="Demo: act as cook"
    >
      {repo.cooksForCampus('cut').map((c) => (
        <option key={c.id} value={c.id} className="text-stone-900">
          {c.displayName}
        </option>
      ))}
    </select>
  )
}

export default function CookOrders() {
  useDbVersion()
  const { cook, gate } = useActiveCook()
  const orders = cook ? repo.ordersForCook(cook.id) : []
  const [tab, setTab] = useState<'new' | 'active' | 'done'>('new')
  const pending = orders.filter((o) => o.status === 'PENDING')
  const active = orders.filter((o) => isActive(o) && o.status !== 'PENDING')
  const done = orders.filter((o) => !isActive(o))

  // Beep when a new PENDING order arrives.
  const seen = useRef(new Set(pending.map((o) => o.id)))
  useEffect(() => {
    const fresh = pending.filter((o) => !seen.current.has(o.id))
    if (fresh.length) {
      beep()
      setTab('new')
    }
    pending.forEach((o) => seen.current.add(o.id))
  }, [pending])

  if (!cook) return <div className="flex-1">{gate}</div>
  const list = tab === 'new' ? pending : tab === 'active' ? active : done

  return (
    <div className="flex-1">
      <header className="relative overflow-hidden bg-ink px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 text-white sm:px-6 lg:rounded-b-[2rem] lg:px-8 lg:pt-8">
        <div className="flex items-center justify-between">
          <p className="text-xs text-stone-300">Cook dashboard{repo.mode === 'demo' ? ' · demo' : ''}</p>
          <CookSwitcher />
        </div>
        <div className="mt-3 flex items-center gap-3">
          <FoodImage photo={cookPhoto(cook)} alt="" tag={false} className="size-12 shrink-0" rounded="rounded-2xl" />
          <p className="text-xl font-extrabold tracking-tight">{cook.displayName}</p>
        </div>
        <button
          disabled={cook.commissionHold && !cook.acceptingOrders}
          onClick={() => repo.setAcceptingOrders(cook.id, !cook.acceptingOrders).catch(() => {})}
          className={`mt-4 flex w-full items-center justify-between rounded-2xl px-4 py-3.5 font-bold transition ${cook.acceptingOrders ? 'bg-brand-600 shadow-brand' : 'bg-white/10'}`}
          role="switch"
          aria-checked={cook.acceptingOrders}
        >
          <span className="flex items-center gap-3">
            <span className={`relative flex h-7 w-12 items-center rounded-full p-1 transition ${cook.acceptingOrders ? 'bg-white/30' : 'bg-white/15'}`}>
              <span className={`size-5 rounded-full bg-white shadow transition ${cook.acceptingOrders ? 'translate-x-5' : ''}`} />
            </span>
            {cook.acceptingOrders ? "I'm cooking. Taking orders" : 'Paused. Not taking orders'}
          </span>
          <span className="text-xs font-medium opacity-70">tap to {cook.acceptingOrders ? 'pause' : 'open'}</span>
        </button>
        <p className="mt-1 text-xs text-stone-400">
          Hours {cook.servesFrom}–{cook.servesUntil}. Buyers see you as open only inside your hours.
        </p>
      </header>

      {(cook.commissionHold || repo.mode === 'live') && (
        <div className="space-y-3 p-3 sm:px-6 lg:px-8">
          {cook.commissionHold && (
            <Link to="/cook/earnings" className="flex items-start gap-3 rounded-2xl bg-red-50 p-4 text-sm ring-1 ring-red-200">
              <Icon name="Danger" set="bold" size={22} className="shrink-0 text-red-600" />
              <span>
                <b>Your kitchen is paused.</b> The Zimbo Eats fee is more than 14 days overdue. Pay it and we'll switch you back on the same day.{' '}
                <span className="font-bold text-red-700 underline">See what you owe</span>
              </span>
            </Link>
          )}
          <PushPrompt
            compact
            title="Hear new orders with the app closed"
            body="Turn on alerts so you don't miss orders when your screen is off or you're in another app."
          />
        </div>
      )}

      <div className="sticky top-0 z-10 grid grid-cols-3 border-b border-black/5 bg-white/90 text-sm font-bold backdrop-blur-xl lg:mx-8 lg:mt-4 lg:rounded-2xl lg:border-0 lg:shadow-soft">
        {(
          [
            ['new', `New (${pending.length})`],
            ['active', `Active (${active.length})`],
            ['done', 'Done'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`py-3.5 transition ${tab === k ? 'border-b-2 border-brand-600 text-brand-700' : 'text-stone-500'}`}>
            {label}
          </button>
        ))}
      </div>

      {list.length ? (
        <ul className="grid gap-3 p-3 sm:p-6 lg:grid-cols-2 lg:p-8">
          {list.map((o) => (
            <CookOrderCard key={o.id} order={o} />
          ))}
        </ul>
      ) : (
        <EmptyState icon={tab === 'new' ? 'Notification' : 'Paper'} title={tab === 'new' ? 'No new orders' : 'Nothing here'}>
          {tab === 'new' && 'Keep this screen open. You will hear a beep when an order comes in.'}
        </EmptyState>
      )}
    </div>
  )
}

function CookOrderCard({ order: o }: { order: Order }) {
  const [rejecting, setRejecting] = useState<'REJECTED' | 'DELIVERY_FAILED' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const steps = cookNextSteps(o)
  const walletUnpaid = o.paymentMethod !== 'CASH' && o.paymentStatus !== 'CONFIRMED'

  const run = async (fn: () => Promise<unknown>) => {
    try {
      setErr(null)
      await fn()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Failed. Try again.')
    }
  }

  return (
    <li className={`animate-fade-up rounded-3xl bg-white p-5 shadow-soft ring-1 ${o.status === 'PENDING' ? 'ring-2 ring-ember-500' : 'ring-black/5'}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-lg font-extrabold">{o.code}</p>
          <p className="text-xs text-stone-500">
            {timeAgo(o.createdAt)} · {o.buyerName}
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold">{money(o.total)}</p>
          <Badge tone={o.paymentStatus === 'CONFIRMED' ? 'green' : o.paymentStatus === 'DISPUTED' ? 'red' : 'amber'}>
            {paymentLabel[o.paymentMethod]}
            {o.paymentStatus === 'CONFIRMED' ? ' · paid' : ''}
          </Badge>
        </div>
      </div>

      <ul className="mt-2 text-sm">
        {o.lines.map((l) => (
          <li key={l.menuItemId}>
            <b>{l.qty}×</b> {l.name}
          </li>
        ))}
      </ul>
      {o.notes && (
        <p className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm">
          <Icon name="Edit" size={16} className="mt-0.5 text-amber-700" />
          {o.notes}
        </p>
      )}

      <p className="mt-2 flex items-center gap-2 text-sm">
        <Icon name={o.fulfilment === 'PICKUP' ? 'Bag2' : 'Discovery'} size={16} className="text-brand-600" />
        {o.fulfilment === 'PICKUP' ? 'Buyer collects' : `Drop at ${o.dropSpotName}`}
        {splitPin(o.dropDetails).text && <span className="text-stone-600">: {splitPin(o.dropDetails).text}</span>}
      </p>
      {splitPin(o.dropDetails).link && isActive(o) && (
        <a
          href={splitPin(o.dropDetails).link!}
          target="_blank"
          rel="noreferrer"
          className="mt-2 flex items-center justify-center gap-2 rounded-2xl bg-sky-600 py-2.5 text-sm font-bold text-white transition hover:bg-sky-700"
        >
          <Icon name="Location" set="bold" size={18} /> Open buyer's pin in Maps
        </a>
      )}
      {isActive(o) && (
        <a className="text-sm font-semibold text-brand-700" href={waLink(o.buyerPhone, `Hi ${o.buyerName}, it's your cook for Zimbo Eats order ${o.code}.`)} target="_blank" rel="noreferrer">
          WhatsApp {prettyPhone(o.buyerPhone)}
        </a>
      )}

      {o.paymentStatus === 'AWAITING_CONFIRMATION' && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">
          <p>
            Buyer says they sent <b>{money(paySplit(o).cook)}</b>, ref <b>{o.paymentReference}</b>. Check your {o.paymentMethod === 'ECOCASH_DIRECT' ? 'EcoCash' : 'InnBucks'} messages.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button tone="danger" onClick={() => run(() => repo.cookConfirmPayment(o.id, false))}>
              Not received
            </Button>
            <Button onClick={() => run(() => repo.cookConfirmPayment(o.id, true))}>Money received</Button>
          </div>
        </div>
      )}
      {walletUnpaid && o.status !== 'PENDING' && o.paymentStatus === 'AWAITING_TRANSFER' && isActive(o) && (
        <p className="mt-2 text-xs text-amber-800">Waiting for the buyer to send payment.</p>
      )}

      {o.fulfilment === 'DELIVERY' && ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status) && <WhoDelivers order={o} onError={setErr} />}
      {o.courier === 'COOK' && <CourierLivePanel order={o} />}
      {o.courier === 'RIDER' && o.status === 'OUT_FOR_DELIVERY' && (
        <p className="mt-3 flex items-center gap-2 rounded-2xl bg-sky-50 p-3 text-sm font-semibold text-sky-900">
          <Icon name="Discovery" set="bold" size={18} /> {o.riderName} collected the food and is on the way.
        </p>
      )}

      {steps.length > 0 && (
        <div className={`mt-3 grid gap-2 ${steps.length > 1 ? 'grid-cols-2' : ''}`}>
          {steps
            .slice()
            .reverse()
            .map((s) => (
              <Button
                key={s.to}
                tone={s.tone}
                onClick={() =>
                  s.to === 'REJECTED' || s.to === 'DELIVERY_FAILED'
                    ? setRejecting(s.to)
                    : run(() => {
                        if (s.to === 'OUT_FOR_DELIVERY') armSharing(o.id)
                        return repo.transition(o.id, s.to, 'COOK')
                      })
                }
              >
                {s.to === 'DELIVERED' && o.paymentMethod === 'CASH' ? `${s.label} + cash collected` : s.label}
              </Button>
            ))}
        </div>
      )}
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}

      <Sheet open={!!rejecting} onClose={() => setRejecting(null)} title={rejecting === 'REJECTED' ? 'Why are you declining?' : "Why couldn't you deliver?"}>
        <div className="space-y-2">
          {(rejecting === 'REJECTED' ? REJECT_REASONS : ["Buyer didn't answer", 'Wrong location', 'Buyer refused / no cash', 'Other']).map((r) => (
            <Button
              key={r}
              tone="secondary"
              block
              onClick={() => {
                const to = rejecting!
                setRejecting(null)
                run(() => repo.transition(o.id, to, 'COOK', r))
              }}
            >
              {r}
            </Button>
          ))}
        </div>
      </Sheet>
    </li>
  )
}

/** Cook chooses who carries a delivery: themselves, or the first rider on campus to accept. */
function WhoDelivers({ order: o, onError }: { order: Order; onError: (m: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  const rider = o.courier === 'RIDER'
  const choose = async (useRider: boolean) => {
    if (useRider === rider) return
    setBusy(true)
    try {
      onError(null)
      await repo.setCourier(o.id, useRider)
    } catch (e) {
      onError(e instanceof RepoError ? e.message : 'Failed. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3 rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-100">
      <p className="mb-2 text-xs font-bold tracking-wider text-muted uppercase">Who delivers?</p>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 ring-1 ring-stone-200" role="radiogroup" aria-label="Who delivers">
        {([
          [false, "I'll deliver", 'Work'],
          [true, 'Get a rider', 'Discovery'],
        ] as const).map(([val, label, icon]) => (
          <button
            key={label}
            role="radio"
            aria-checked={rider === val}
            disabled={busy || (!!o.riderId && !val)}
            onClick={() => choose(val)}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold transition disabled:opacity-50 ${rider === val ? 'bg-ink text-white' : 'text-stone-600 hover:bg-stone-50'}`}
          >
            <Icon name={icon} set={rider === val ? 'bold' : 'light'} size={16} /> {label}
          </button>
        ))}
      </div>
      {rider && (
        <div className="mt-2 text-sm">
          {o.riderId ? (
            <p className="flex items-center gap-2">
              <Icon name="TickSquare" set="bold" size={16} className="text-brand-600" />
              <span className="min-w-0 flex-1">
                <b>{o.riderName}</b> is coming to collect.{' '}
                {o.riderPhone && (
                  <a href={`tel:${o.riderPhone}`} className="font-bold text-brand-700">
                    {prettyPhone(o.riderPhone)}
                  </a>
                )}
              </span>
            </p>
          ) : (
            <p className="flex items-center gap-2 text-amber-800">
              <span className="size-2 animate-ping rounded-full bg-amber-500" /> Waiting for a rider on campus to accept…
            </p>
          )}
          <p className="mt-1 text-xs text-muted">
            The rider keeps the {money(o.deliveryFee)} drop-off fee. You get {money(o.foodSubtotal)} for the food
            {o.paymentMethod === 'CASH' ? ' (the rider collects the cash on handover)' : ''}.
          </p>
        </div>
      )}
    </div>
  )
}
