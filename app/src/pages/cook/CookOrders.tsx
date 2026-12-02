import { useEffect, useRef, useState } from 'react'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import type { Order } from '../../data/types'
import { useSession } from '../../store/session'
import { useActiveCook } from './useActiveCook'
import { money, prettyPhone, timeAgo, waLink } from '../../lib/format'
import { cookNextSteps, isActive, paymentLabel, REJECT_REASONS } from '../../lib/orderFlow'
import { Badge, Button, EmptyState, Sheet } from '../../components/ui'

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
      <header className="bg-stone-900 px-4 pt-4 pb-4 text-white">
        <div className="flex items-center justify-between">
          <p className="text-xs text-stone-300">Cook dashboard{repo.mode === 'demo' ? ' · demo' : ''}</p>
          <CookSwitcher />
        </div>
        <p className="mt-1 text-lg font-bold">
          {cook.emoji} {cook.displayName}
        </p>
        <button
          onClick={() => repo.setAcceptingOrders(cook.id, !cook.acceptingOrders)}
          className={`mt-3 flex w-full items-center justify-between rounded-xl px-4 py-3 font-semibold ${cook.acceptingOrders ? 'bg-brand-600' : 'bg-stone-700'}`}
          role="switch"
          aria-checked={cook.acceptingOrders}
        >
          <span>{cook.acceptingOrders ? "🟢 I'm cooking. Taking orders" : '⚪ Paused. Not taking orders'}</span>
          <span className="text-xs font-normal opacity-80">tap to {cook.acceptingOrders ? 'pause' : 'open'}</span>
        </button>
        <p className="mt-1 text-xs text-stone-400">
          Hours {cook.servesFrom}–{cook.servesUntil}. Buyers see you as open only inside your hours.
        </p>
      </header>

      <div className="sticky top-0 z-10 grid grid-cols-3 bg-white text-sm font-semibold shadow-sm">
        {(
          [
            ['new', `New (${pending.length})`],
            ['active', `Active (${active.length})`],
            ['done', 'Done'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`py-3 ${tab === k ? 'border-b-2 border-brand-600 text-brand-700' : 'text-stone-500'}`}>
            {label}
          </button>
        ))}
      </div>

      {list.length ? (
        <ul className="space-y-3 p-3">
          {list.map((o) => (
            <CookOrderCard key={o.id} order={o} />
          ))}
        </ul>
      ) : (
        <EmptyState emoji={tab === 'new' ? '🔔' : '🍽️'} title={tab === 'new' ? 'No new orders' : 'Nothing here'}>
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
    <li className={`rounded-2xl bg-white p-4 ring-1 ${o.status === 'PENDING' ? 'ring-2 ring-ember-500' : 'ring-stone-200'}`}>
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
      {o.notes && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-sm">📝 {o.notes}</p>}

      <p className="mt-2 text-sm">
        {o.fulfilment === 'PICKUP' ? '🚶🏾 Buyer collects' : `🛵 Drop at ${o.dropSpotName}`}
        {o.dropDetails && <span className="text-stone-600">: {o.dropDetails}</span>}
      </p>
      {isActive(o) && (
        <a className="text-sm font-semibold text-brand-700" href={waLink(o.buyerPhone, `Hi ${o.buyerName}, it's your cook for Zimbo Eats order ${o.code}.`)} target="_blank" rel="noreferrer">
          WhatsApp {prettyPhone(o.buyerPhone)}
        </a>
      )}

      {o.paymentStatus === 'AWAITING_CONFIRMATION' && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">
          <p>
            Buyer says they sent <b>{money(o.total)}</b>, ref <b>{o.paymentReference}</b>. Check your {o.paymentMethod === 'ECOCASH_DIRECT' ? 'EcoCash' : 'InnBucks'} messages.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button tone="danger" onClick={() => run(() => repo.cookConfirmPayment(o.id, false))}>
              Not received
            </Button>
            <Button onClick={() => run(() => repo.cookConfirmPayment(o.id, true))}>✓ Money received</Button>
          </div>
        </div>
      )}
      {walletUnpaid && o.status !== 'PENDING' && o.paymentStatus === 'AWAITING_TRANSFER' && isActive(o) && (
        <p className="mt-2 text-xs text-amber-800">Waiting for the buyer to send payment.</p>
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
                  s.to === 'REJECTED' || s.to === 'DELIVERY_FAILED' ? setRejecting(s.to) : run(() => repo.transition(o.id, s.to, 'COOK'))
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
