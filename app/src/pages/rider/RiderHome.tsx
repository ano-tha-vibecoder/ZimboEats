import { useCallback, useEffect, useState } from 'react'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import type { Order, RiderJob } from '../../data/types'
import { useActiveRider } from './useActiveRider'
import { money, prettyPhone, timeAgo, waLink } from '../../lib/format'
import { isActive, paySplit, riderNextSteps } from '../../lib/orderFlow'
import { armSharing } from '../../lib/liveLocation'
import { splitPin } from '../../lib/location'
import { CourierLivePanel } from '../../components/LiveTracking'
import { Badge, Button, EmptyState, Sheet } from '../../components/ui'
import { PushPrompt } from '../../components/PushPrompt'
import { Icon } from '../../components/Icon'

const vehicleLabel = { FOOT: 'On foot', BICYCLE: 'Bicycle', MOTORBIKE: 'Motorbike' } as const

/** Online switch, the deliveries you hold, and the campus job board (first to accept wins). */
export default function RiderHome() {
  const v = useDbVersion()
  const { rider, gate } = useActiveRider()
  const [jobs, setJobs] = useState<RiderJob[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const online = !!rider?.isOnline
  const refresh = useCallback(() => {
    if (!online) return
    repo
      .riderOpenJobs()
      .then(setJobs)
      .catch((e: Error) => setErr(e.message))
  }, [online])

  // Unassigned jobs aren't visible to riders through realtime (RLS), so poll while online.
  useEffect(() => {
    refresh()
    if (!online) return
    const t = setInterval(refresh, 8000)
    return () => clearInterval(t)
  }, [refresh, online, v])

  if (!rider) return <div className="flex-1">{gate}</div>
  const board = online ? jobs : []
  const mine = repo.ordersForRider(rider.id)
  const current = mine.filter(isActive)

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setErr(null)
    try {
      await fn()
      refresh()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Failed. Try again.')
      refresh()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex-1">
      <header className="relative overflow-hidden bg-ink px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 text-white sm:px-6 lg:rounded-b-[2rem] lg:px-8 lg:pt-8">
        <p className="text-xs text-stone-300">Rider{repo.mode === 'demo' ? ' · demo' : ''}</p>
        <div className="mt-3 flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/10">
            <Icon name="Discovery" set="bold" size={24} />
          </span>
          <div>
            <p className="text-xl font-extrabold tracking-tight">{rider.displayName}</p>
            <p className="text-xs text-stone-400">
              {vehicleLabel[rider.vehicle]}
              {rider.isVerified ? ' · Verified' : ''}
            </p>
          </div>
        </div>
        <button
          onClick={() => run('online', () => repo.riderSetOnline(!online))}
          disabled={busy === 'online'}
          className={`mt-4 flex w-full items-center justify-between rounded-2xl px-4 py-3.5 font-bold transition ${online ? 'bg-brand-600 shadow-brand' : 'bg-white/10'}`}
          role="switch"
          aria-checked={online}
        >
          <span className="flex items-center gap-3">
            <span className={`relative flex h-7 w-12 items-center rounded-full p-1 transition ${online ? 'bg-white/30' : 'bg-white/15'}`}>
              <span className={`size-5 rounded-full bg-white shadow transition ${online ? 'translate-x-5' : ''}`} />
            </span>
            {online ? "Online. You'll see new jobs" : 'Offline. Not taking jobs'}
          </span>
          <span className="text-xs font-medium opacity-70">tap to go {online ? 'offline' : 'online'}</span>
        </button>
        <p className="mt-1 text-xs text-stone-400">You keep the whole drop-off fee. The buyer pays it to you directly.</p>
      </header>
      {repo.mode === 'live' && (
        <div className="p-3 sm:px-6 lg:px-8">
          <PushPrompt compact title="Hear about new jobs" body="Get an alert when a cook near you needs a rider, even with the app closed. (Only while you're online.)" />
        </div>
      )}

      {err && <p className="mx-3 mt-3 rounded-2xl bg-red-50 p-3 text-sm font-semibold text-red-800 sm:mx-6 lg:mx-8">{err}</p>}

      {current.length > 0 && (
        <section className="p-3 sm:p-6 lg:px-8">
          <h2 className="mb-3 text-lg font-extrabold">Your deliveries</h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {current.map((o) => (
              <DeliveryCard key={o.id} order={o} onError={setErr} />
            ))}
          </ul>
        </section>
      )}

      <section className="p-3 sm:p-6 lg:px-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">Jobs on campus</h2>
          {online && (
            <span className="flex items-center gap-2 text-xs font-semibold text-muted">
              <span className="size-2 animate-ping rounded-full bg-brand-500" /> Live
            </span>
          )}
        </div>
        {!online ? (
          <EmptyState icon="Discovery" title="You're offline">
            Go online to see delivery jobs from kitchens on your campus.
          </EmptyState>
        ) : board.length === 0 ? (
          <EmptyState icon="TimeCircle" title="No jobs right now">
            Keep this screen open. New jobs show up here when a cook asks for a rider.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {board.map((j) => (
              <li key={j.orderId} className="animate-fade-up card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold tracking-wider text-muted uppercase">{j.code}</p>
                    <p className="text-3xl font-extrabold tracking-tight text-brand-700">{money(j.deliveryFee)}</p>
                    <p className="text-xs text-muted">yours to keep</p>
                  </div>
                  <Badge tone={j.status === 'READY_FOR_PICKUP' ? 'green' : 'amber'}>{j.status === 'READY_FOR_PICKUP' ? 'Food ready' : 'Cooking'}</Badge>
                </div>
                <ol className="mt-4 space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <span className="mt-1 size-2.5 shrink-0 rounded-full bg-ember-500" />
                    <span>
                      <b>{j.cookName}</b>
                      <span className="block text-xs text-muted">{j.pickupSpot}</span>
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="mt-1 size-2.5 shrink-0 rounded-full bg-brand-600" />
                    <b>{j.dropSpotName}</b>
                  </li>
                </ol>
                <p className="mt-3 text-xs text-muted">
                  {j.itemCount} item{j.itemCount === 1 ? '' : 's'} · {j.paymentMethod === 'CASH' ? `collect ${money(j.total)} cash` : 'food already paid to cook'}
                  {j.requestedAt ? ` · posted ${timeAgo(j.requestedAt)}` : ''}
                </p>
                <Button className="mt-4" block disabled={!!busy} onClick={() => run(j.orderId, () => repo.riderAcceptJob(j.orderId))}>
                  {busy === j.orderId ? 'Taking it…' : 'Accept job'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function DeliveryCard({ order: o, onError }: { order: Order; onError: (m: string | null) => void }) {
  const [failing, setFailing] = useState(false)
  const [releasing, setReleasing] = useState(false)
  const steps = riderNextSteps(o)
  const split = paySplit(o)
  const pin = splitPin(o.dropDetails)
  const cookPhone = o.cookPhone

  const run = async (fn: () => Promise<unknown>) => {
    try {
      onError(null)
      await fn()
    } catch (e) {
      onError(e instanceof RepoError ? e.message : 'Failed. Try again.')
    }
  }

  return (
    <li className="animate-fade-up rounded-3xl bg-white p-5 shadow-soft ring-2 ring-brand-500">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-lg font-extrabold">{o.code}</p>
          <p className="text-xs text-muted">
            {o.status === 'OUT_FOR_DELIVERY' ? 'On the way' : o.status === 'READY_FOR_PICKUP' ? 'Food is ready. Go collect' : 'Being cooked. Head to the kitchen'}
          </p>
        </div>
        <p className="text-right">
          <span className="block text-lg font-extrabold text-brand-700">{money(split.rider)}</span>
          <span className="text-xs text-muted">your fee</span>
        </p>
      </div>

      <ol className="mt-4 space-y-3 text-sm">
        <li className={`flex items-start gap-3 ${o.status === 'OUT_FOR_DELIVERY' ? 'opacity-50' : ''}`}>
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-ember-50 text-ember-600">
            <Icon name="Bag2" set="bold" size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <b>Collect from {o.cookName}</b>
            <span className="block text-xs text-muted">{repo.cook(o.cookId)?.pickupSpot}</span>
          </span>
          {cookPhone && o.status !== 'OUT_FOR_DELIVERY' && (
            <a href={`tel:${cookPhone}`} aria-label="Call the cook" className="grid size-9 place-items-center rounded-xl ring-1 ring-stone-200">
              <Icon name="Call" set="bold" size={16} />
            </a>
          )}
        </li>
        <li className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
            <Icon name="Location" set="bold" size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <b>Deliver to {o.buyerName}</b>
            <span className="block text-xs text-muted">
              {o.dropSpotName}
              {pin.text ? ` · ${pin.text}` : ''}
            </span>
          </span>
          <a href={`tel:${o.buyerPhone}`} aria-label="Call the buyer" className="grid size-9 place-items-center rounded-xl ring-1 ring-stone-200">
            <Icon name="Call" set="bold" size={16} />
          </a>
          <a
            href={waLink(o.buyerPhone, `Hi ${o.buyerName}, I'm your Zimbo Eats rider for order ${o.code}.`)}
            target="_blank"
            rel="noreferrer"
            aria-label="WhatsApp the buyer"
            className="grid size-9 place-items-center rounded-xl bg-[#25D366] text-white"
          >
            <Icon name="Chat" set="bold" size={16} />
          </a>
        </li>
      </ol>

      <ul className="mt-3 rounded-2xl bg-stone-50 p-3 text-sm">
        {o.lines.map((l) => (
          <li key={l.menuItemId}>
            <b>{l.qty}×</b> {l.name}
          </li>
        ))}
        {o.notes && <li className="mt-1 text-xs text-amber-800">Note: {o.notes}</li>}
      </ul>

      <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950">
        {o.paymentMethod === 'CASH' ? (
          <>
            Collect <b>{money(o.total)}</b> cash from the buyer. Keep <b>{money(split.rider)}</b>, and the <b>{money(split.cook)}</b> food money goes to {o.cookName}.
          </>
        ) : (
          <>
            Food is paid to the cook by {o.paymentMethod === 'ECOCASH_DIRECT' ? 'EcoCash' : 'InnBucks'}. Collect your <b>{money(split.rider)}</b> fee from the buyer
            {o.riderPayeeNumber ? <> (cash or EcoCash to {prettyPhone(o.riderPayeeNumber)})</> : ' in cash'}.
          </>
        )}
      </p>

      <CourierLivePanel order={o} />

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
                  s.to === 'DELIVERY_FAILED'
                    ? setFailing(true)
                    : run(() => {
                        if (s.to === 'OUT_FOR_DELIVERY') armSharing(o.id)
                        return repo.transition(o.id, s.to, 'RIDER')
                      })
                }
              >
                {s.to === 'DELIVERED' && o.paymentMethod === 'CASH' ? `${s.label} + cash collected` : s.label}
              </Button>
            ))}
        </div>
      )}
      {['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status) && (
        <div className="mt-3">
          {steps.length === 0 && <p className="mb-2 text-center text-xs text-muted">You can start the delivery once the cook marks the food ready.</p>}
          <button onClick={() => setReleasing(true)} className="w-full py-2 text-sm font-bold text-red-700">
            Can't make it? Release this job
          </button>
        </div>
      )}

      <Sheet open={failing} onClose={() => setFailing(false)} title="Why couldn't you deliver?">
        <div className="space-y-2">
          {["Buyer didn't answer", 'Wrong location', 'Buyer refused / no cash', 'Other'].map((r) => (
            <Button
              key={r}
              tone="secondary"
              block
              onClick={() => {
                setFailing(false)
                run(() => repo.transition(o.id, 'DELIVERY_FAILED', 'RIDER', r))
              }}
            >
              {r}
            </Button>
          ))}
        </div>
      </Sheet>
      <Sheet open={releasing} onClose={() => setReleasing(false)} title="Release this job?">
        <p className="mb-3 text-sm text-muted">It goes back on the board for another rider. Releasing often can lower your standing.</p>
        <div className="space-y-2">
          {['Puncture / breakdown', 'Too far for me', 'Emergency', 'Other'].map((r) => (
            <Button
              key={r}
              tone="secondary"
              block
              onClick={() => {
                setReleasing(false)
                run(() => repo.riderReleaseJob(o.id, r))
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
