/**
 * In-app live tracking (Bolt-style). See docs/03-live-tracking-plan.md.
 * - Fast path: every ~5 s / 15 m the sharer broadcasts a point on the order's private channel (not stored).
 * - Slow path: every 30 s the latest point is saved via share_location() so late joiners see it.
 * - The server deletes stored points the moment the order ends.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { repo } from '../data/repo'
import type { TrackingLink } from '../data/repo'
import type { LivePoint, LocationParty, Order } from '../data/types'
import { distanceM, pinFromDetails, spotPosition, type LatLng } from './geo'

type Points = Partial<Record<LocationParty, LivePoint>>

/** Join an order's live channel. `me` is the party this device sends as (null = watch only). */
export function useLiveOrder(orderId: string | undefined, me: LocationParty | null, enabled: boolean) {
  const [points, setPoints] = useState<Points>({})
  const link = useRef<TrackingLink | null>(null)

  useEffect(() => {
    if (!orderId || !enabled) return
    let alive = true
    repo
      .lastLocations(orderId)
      .then((stored) => alive && setPoints((live) => ({ ...stored, ...live })))
      .catch(() => {})
    link.current = repo.track(orderId, me, (from, p) => setPoints((prev) => ({ ...prev, [from]: p })))
    return () => {
      alive = false
      link.current?.close()
      link.current = null
    }
  }, [orderId, me, enabled])

  const send = useCallback(
    (p: LivePoint) => {
      link.current?.send(p)
      if (me) setPoints((prev) => ({ ...prev, [me]: p }))
    },
    [me],
  )
  return { points, send }
}

export type ShareState = 'off' | 'starting' | 'on' | 'denied' | 'unavailable'

const prefKey = (orderId: string, party: LocationParty) => `ze.sharing.${orderId}.${party}`

/**
 * Share this phone's position for one order while `active` is true.
 * Stops by itself when the order leaves the tracking window. Keeps the screen awake while on.
 */
export function useShareLocation(orderId: string | undefined, party: LocationParty, active: boolean, send: (p: LivePoint) => void) {
  const [want, setWant] = useState(() => !!orderId && localStorage.getItem(prefKey(orderId, party)) === '1')
  const [state, setState] = useState<ShareState>('off')
  const [error, setError] = useState<string | null>(null)
  const sendRef = useRef(send)
  useEffect(() => {
    sendRef.current = send
  }, [send])

  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator
  const on = want && active && !!orderId && supported

  useEffect(() => {
    if (!on || !orderId) return
    let lastSent: LivePoint | null = null
    let lastSentAt = 0
    let lastStoredAt = 0
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const p: LivePoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          heading: Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
          speed: Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          at: new Date(pos.timestamp).toISOString(),
        }
        setState('on')
        setError(null)
        const now = Date.now()
        if (!lastSent || now - lastSentAt >= 5000 || distanceM(lastSent, p) >= 15) {
          sendRef.current(p)
          lastSent = p
          lastSentAt = now
        }
        if (now - lastStoredAt >= 30000) {
          lastStoredAt = now
          repo.shareLocation(orderId, party, p).catch((e: Error) => setError(e.message))
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setState('denied')
          setWant(false)
          localStorage.removeItem(prefKey(orderId, party))
        } else setError(err.code === err.TIMEOUT ? 'Waiting for GPS… step outside if you are indoors.' : "Can't get your location right now.")
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    )

    // Keep the screen on: browsers stop GPS for pages in the background.
    let lock: WakeLockSentinel | null = null
    const grab = () => {
      if (document.visibilityState === 'visible')
        navigator.wakeLock
          ?.request('screen')
          .then((l) => (lock = l))
          .catch(() => {})
    }
    grab()
    document.addEventListener('visibilitychange', grab)
    return () => {
      navigator.geolocation.clearWatch(watch)
      document.removeEventListener('visibilitychange', grab)
      void lock?.release().catch(() => {})
    }
  }, [on, orderId, party])

  // Forget the preference once this order is out of the tracking window.
  useEffect(() => {
    if (orderId && !active) localStorage.removeItem(prefKey(orderId, party))
  }, [active, orderId, party])

  const start = useCallback(() => {
    if (!orderId) return
    localStorage.setItem(prefKey(orderId, party), '1')
    setState('off')
    setWant(true)
  }, [orderId, party])
  const stop = useCallback(() => {
    if (orderId) localStorage.removeItem(prefKey(orderId, party))
    setState('off')
    setWant(false)
  }, [orderId, party])

  const shown: ShareState = !supported ? 'unavailable' : on ? (state === 'on' ? 'on' : 'starting') : state === 'denied' ? 'denied' : 'off'
  return { state: shown, error, start, stop }
}

/** Re-render every `ms` so "updated 5 s ago" stays fresh. */
export function useNow(ms = 5000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function agoText(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 10) return 'just now'
  if (s < 60) return `${s} s ago`
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min ago` : 'over an hour ago'
}

/** Call before moving an order to OUT_FOR_DELIVERY so sharing starts by itself on the next screen. */
export function armSharing(orderId: string) {
  localStorage.setItem(prefKey(orderId, 'COURIER'), '1')
}

/** Where the food is going: the buyer's saved pin, else the drop spot's position. */
export function useDestination(o: Order): LatLng | null {
  return useMemo(() => {
    const pin = pinFromDetails(o.dropDetails)
    if (pin) return pin
    const spot = repo.dropSpots(o.campusId).find((s) => s.id === o.dropSpotId)
    return spot ? spotPosition(spot) : null
  }, [o.dropDetails, o.campusId, o.dropSpotId])
}
