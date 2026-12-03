import { lazy, Suspense, useEffect, useRef } from 'react'
import { repo } from '../data/repo'
import type { Order } from '../data/types'
import { agoText, useDestination, useLiveOrder, useNow, useShareLocation } from '../lib/liveLocation'
import { demoKitchenPosition, distanceM, etaMinutes, fmtDistance } from '../lib/geo'
import { courierName } from '../lib/orderFlow'
import { prettyPhone, waLink } from '../lib/format'
import { splitPin } from '../lib/location'
import { Icon } from './Icon'

const LiveMap = lazy(() => import('./LiveMap'))

const MapFallback = ({ className }: { className: string }) => (
  <div className={`grid animate-pulse place-items-center bg-stone-200 text-sm font-semibold text-stone-500 ${className}`}>Loading map…</div>
)

const BUYER_WINDOW = ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY']

const STALE_MS = 45_000

/** Buyer: Bolt-style live map while the food is on the way + optional "help them find me". */
export function BuyerLiveCard({ order: o }: { order: Order }) {
  const inWindow = o.fulfilment === 'DELIVERY' && BUYER_WINDOW.includes(o.status)
  const onTheWay = o.status === 'OUT_FOR_DELIVERY'
  const { points, send } = useLiveOrder(o.id, 'BUYER', inWindow)
  const share = useShareLocation(o.id, 'BUYER', inWindow, send)
  const dest = useDestination(o)
  const now = useNow(5000)

  const courier = onTheWay ? (points.COURIER ?? null) : null
  const target = (share.state === 'on' ? points.BUYER : null) ?? dest
  const dist = courier && target ? distanceM(courier, target) : null
  const eta = courier && target ? etaMinutes(courier, target) : null
  const stale = courier ? now - Date.parse(courier.at) > STALE_MS : false
  const near = dist !== null && dist < 120 && !stale

  // Buzz once when they're almost there.
  const buzzed = useRef(false)
  useEffect(() => {
    if (near && !buzzed.current) {
      buzzed.current = true
      navigator.vibrate?.([250, 120, 250])
    }
  }, [near])

  if (!inWindow) return null
  const who = courierName(o)
  const phone = o.courier === 'RIDER' ? o.riderPhone : o.cookPhone
  const kitchen = repo.mode === 'demo' ? demoKitchenPosition(o.cookId, o.campusId) : null

  return (
    <section className="card overflow-hidden">
      {onTheWay && (
        <div className="relative isolate">
          <Suspense fallback={<MapFallback className="h-72 sm:h-96" />}>
            <LiveMap
              className="h-72 sm:h-96"
              courier={courier}
              courierKind={o.courier ?? 'COOK'}
              dest={dest}
              destLabel={o.dropSpotName ?? 'Drop-off'}
              buyer={share.state === 'on' ? points.BUYER : null}
              kitchen={kitchen}
            />
          </Suspense>
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-col gap-2">
            {near && (
              <p className="pointer-events-auto flex animate-fade-up items-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-extrabold text-white shadow-lift">
                <Icon name="Notification" set="bold" size={18} /> {who} is almost there. Head outside!
              </p>
            )}
            <div className="pointer-events-auto self-start rounded-2xl bg-white/95 px-4 py-3 shadow-lift ring-1 ring-black/5 backdrop-blur">
              {courier ? (
                <>
                  <p className="text-lg leading-tight font-extrabold">
                    {stale ? 'Signal lost' : `~${eta} min`}
                    {dist !== null && <span className="text-sm font-bold text-muted"> · {fmtDistance(dist)} away</span>}
                  </p>
                  <p className={`text-xs font-semibold ${stale ? 'text-amber-700' : 'text-muted'}`}>
                    {stale ? `Last seen ${agoText(courier.at, now)}` : `Updated ${agoText(courier.at, now)}`}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-extrabold">Waiting for {who}'s location…</p>
                  <p className="text-xs text-muted">Shows up once their phone shares GPS.</p>
                </>
              )}
            </div>
          </div>
          {repo.mode === 'demo' && (
            <p className="absolute bottom-2 left-2 z-[500] rounded-lg bg-amber-100/95 px-2 py-1 text-[10px] font-bold text-amber-900">
              Demo: simulated route, approximate map positions
            </p>
          )}
        </div>
      )}

      <div className="space-y-3 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-ink text-white">
            <Icon name={o.courier === 'RIDER' ? 'Discovery' : 'Work'} set="bold" size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold tracking-wider text-muted uppercase">{o.courier === 'RIDER' ? 'Your rider' : 'Delivering'}</p>
            <p className="truncate font-extrabold">
              {o.courier === 'RIDER' && !o.riderName ? 'Finding a rider…' : who}
            </p>
            {phone && <p className="text-xs text-muted">{prettyPhone(phone)}</p>}
          </div>
          {phone && (
            <div className="flex gap-2">
              <a href={`tel:${phone}`} aria-label={`Call ${who}`} className="grid size-11 place-items-center rounded-2xl bg-white ring-1 ring-stone-200 hover:bg-stone-50">
                <Icon name="Call" set="bold" size={20} />
              </a>
              <a
                href={waLink(phone, `Hi, it's about Zimbo Eats order ${o.code}.`)}
                target="_blank"
                rel="noreferrer"
                aria-label={`WhatsApp ${who}`}
                className="grid size-11 place-items-center rounded-2xl bg-[#25D366] text-white hover:brightness-95"
              >
                <Icon name="Chat" set="bold" size={20} />
              </a>
            </div>
          )}
        </div>

        {/* Help them find me (off by default, D-27) */}
        <div className={`flex items-center gap-3 rounded-2xl p-3 ring-1 ${share.state === 'on' ? 'bg-sky-50 ring-sky-100' : 'bg-stone-50 ring-stone-100'}`}>
          <span className={`relative grid size-10 shrink-0 place-items-center rounded-xl ${share.state === 'on' ? 'bg-sky-600 text-white' : 'bg-white text-sky-700 ring-1 ring-stone-200'}`}>
            {share.state === 'on' && <span className="absolute inset-0 animate-ping rounded-xl bg-sky-500/40" />}
            <Icon name="Location" set="bold" size={20} className="relative" />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-extrabold">{share.state === 'on' ? `Sharing your location with ${who}` : 'Help them find me'}</p>
            <p className="text-xs text-muted">
              {share.state === 'denied'
                ? 'Location is blocked. Allow it in your browser settings.'
                : share.state === 'unavailable'
                  ? "This phone can't share location."
                  : share.state === 'on'
                    ? 'Stops automatically when your food arrives.'
                    : share.state === 'starting'
                      ? 'Getting GPS…'
                      : 'Shows your live dot on their map. Off until you turn it on.'}
            </p>
            {share.error && <p className="text-xs text-amber-700">{share.error}</p>}
          </div>
          <button
            onClick={share.state === 'on' || share.state === 'starting' ? share.stop : share.start}
            className={`shrink-0 rounded-xl px-3 py-2 text-xs font-extrabold ${share.state === 'on' || share.state === 'starting' ? 'bg-white text-ink ring-1 ring-stone-200' : 'bg-sky-600 text-white'}`}
          >
            {share.state === 'on' || share.state === 'starting' ? 'Stop' : 'Share'}
          </button>
        </div>
      </div>
    </section>
  )
}

/** Cook or rider while delivering: share GPS, see the buyer's pin, open turn-by-turn in Google Maps. */
export function CourierLivePanel({ order: o, dark = false }: { order: Order; dark?: boolean }) {
  const active = o.status === 'OUT_FOR_DELIVERY'
  const { points, send } = useLiveOrder(o.id, 'COURIER', active)
  const share = useShareLocation(o.id, 'COURIER', active, send)
  const dest = useDestination(o)
  const now = useNow(5000)
  if (!active) return null

  const buyerLive = points.BUYER && now - Date.parse(points.BUYER.at) < 10 * 60_000 ? points.BUYER : null
  const target = buyerLive ?? dest
  const me = points.COURIER ?? null
  const dist = me && target ? distanceM(me, target) : null
  const sharing = share.state === 'on' || share.state === 'starting'
  const directions = target ? `https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}&travelmode=walking` : splitPin(o.dropDetails).link

  return (
    <div className="mt-3 overflow-hidden rounded-2xl ring-1 ring-black/5">
      <div className={`flex items-center gap-3 px-3 py-2.5 text-sm ${sharing ? 'bg-brand-600 text-white' : dark ? 'bg-white/10 text-white' : 'bg-amber-50 text-amber-950'}`}>
        <span className="relative grid size-8 shrink-0 place-items-center">
          {share.state === 'on' && <span className="absolute inset-0 animate-ping rounded-full bg-white/40" />}
          <Icon name="Location" set="bold" size={20} className="relative" />
        </span>
        <p className="min-w-0 flex-1 leading-tight font-bold">
          {share.state === 'on'
            ? `Sharing your location with ${o.buyerName}`
            : share.state === 'starting'
              ? 'Getting GPS…'
              : share.state === 'denied'
                ? 'Location blocked. Allow it in browser settings so the buyer can follow you.'
                : 'Share your location so the buyer can follow you'}
          {sharing && <span className="block text-xs font-medium opacity-80">Keep Zimbo Eats open while you deliver.</span>}
          {share.error && <span className="block text-xs font-medium opacity-90">{share.error}</span>}
        </p>
        <button
          onClick={sharing ? share.stop : share.start}
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-extrabold ${sharing ? 'bg-white/20 text-white' : 'bg-brand-600 text-white'}`}
        >
          {sharing ? 'Pause' : 'Start'}
        </button>
      </div>
      <Suspense fallback={<MapFallback className="h-56" />}>
        <LiveMap className="h-56" courier={me} courierKind={o.courier ?? 'COOK'} dest={dest} destLabel={o.dropSpotName ?? 'Drop-off'} buyer={buyerLive} />
      </Suspense>
      <div className="flex items-center gap-2 bg-white p-2 text-ink">
        <p className="min-w-0 flex-1 px-1 text-xs text-muted">
          {buyerLive ? `${o.buyerName} is sharing their live location.` : 'Pin shows the drop-off point.'}
          {dist !== null && <b className="text-ink"> {fmtDistance(dist)} to go.</b>}
        </p>
        {directions && (
          <a href={directions} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-sky-700">
            <Icon name="Send" set="bold" size={14} /> Directions
          </a>
        )}
      </div>
    </div>
  )
}

