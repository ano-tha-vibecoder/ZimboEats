/**
 * Leaflet + OpenStreetMap map for live tracking. Lazy-loaded (see LiveTracking.tsx) so the
 * ~40 KB map code and tiles only download when someone is actually tracking an order.
 */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { LivePoint } from '../data/types'
import type { LatLng } from '../lib/geo'

export interface LiveMapProps {
  courier?: LivePoint | null
  courierKind?: 'RIDER' | 'COOK'
  dest?: LatLng | null
  destLabel?: string
  buyer?: LivePoint | null // buyer's live dot ("help the cook find me")
  kitchen?: LatLng | null
  className?: string
}

const pinSvg = `<svg width="34" height="44" viewBox="0 0 34 44" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M17 43c0 0 15-14.2 15-25.5C32 8.4 25.3 2 17 2S2 8.4 2 17.5C2 28.8 17 43 17 43z" fill="#0b8a43" stroke="white" stroke-width="3"/><circle cx="17" cy="17" r="6" fill="white"/></svg>`
const bikeSvg = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 17.5V14l-3-3 4-3 2 3h2"/></svg>`
const potSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11h18v3a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7v-3z"/><path d="M8 7c0-1 1-2 1-3M12 7c0-1 1-2 1-3M16 7c0-1 1-2 1-3"/></svg>`

const courierIcon = (kind: 'RIDER' | 'COOK') =>
  L.divIcon({
    className: '',
    iconSize: [48, 48],
    iconAnchor: [24, 24],
    html: `<div class="ze-courier"><span class="ze-courier-ring"></span><span class="ze-courier-dot">${kind === 'RIDER' ? bikeSvg : potSvg}</span></div>`,
  })
const destIcon = L.divIcon({ className: '', iconSize: [34, 44], iconAnchor: [17, 42], html: pinSvg })
const buyerIcon = L.divIcon({ className: '', iconSize: [20, 20], iconAnchor: [10, 10], html: '<div class="ze-me"></div>' })
const kitchenIcon = L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 14], html: `<div class="ze-kitchen">${potSvg}</div>` })

/** Glide a marker to its new spot instead of jumping (Bolt-style). */
function glide(m: L.Marker, to: L.LatLngExpression, ms = 1200) {
  const from = m.getLatLng()
  const target = L.latLng(to)
  if (from.distanceTo(target) > 2000) return m.setLatLng(target) // teleport after a long gap
  const t0 = performance.now()
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms)
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
    m.setLatLng([from.lat + (target.lat - from.lat) * e, from.lng + (target.lng - from.lng) * e])
    if (k < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

export default function LiveMap({ courier, courierKind = 'COOK', dest, destLabel, buyer, kitchen, className = '' }: LiveMapProps) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layers = useRef<{ courier?: L.Marker; acc?: L.Circle; dest?: L.Marker; buyer?: L.Marker; kitchen?: L.Marker; line?: L.Polyline }>({})
  const userMoved = useRef(false)

  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([-17.3615, 30.2011], 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    m.on('dragstart zoomstart', (e) => {
      if ((e as L.LeafletEvent & { originalEvent?: Event }).originalEvent !== undefined || e.type === 'dragstart') userMoved.current = true
    })
    map.current = m
    return () => {
      m.remove()
      map.current = null
      layers.current = {}
    }
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const ly = layers.current

    const place = (key: 'dest' | 'buyer' | 'kitchen', pos: LatLng | null | undefined, icon: L.DivIcon, title?: string) => {
      if (!pos) {
        ly[key]?.remove()
        delete ly[key]
        return
      }
      if (ly[key]) ly[key]!.setLatLng(pos)
      else ly[key] = L.marker(pos, { icon, title, keyboard: false }).addTo(m)
    }
    place('dest', dest, destIcon, destLabel)
    place('buyer', buyer, buyerIcon, 'You')
    place('kitchen', courier ? null : kitchen, kitchenIcon, 'Kitchen')

    if (courier) {
      if (ly.courier) glide(ly.courier, courier)
      else ly.courier = L.marker(courier, { icon: courierIcon(courierKind), zIndexOffset: 1000, keyboard: false }).addTo(m)
      const acc = courier.accuracy ?? 0
      if (acc > 25) {
        if (ly.acc) ly.acc.setLatLng(courier).setRadius(acc)
        else ly.acc = L.circle(courier, { radius: acc, color: '#0b8a43', weight: 1, fillOpacity: 0.08 }).addTo(m)
      } else {
        ly.acc?.remove()
        delete ly.acc
      }
    }

    const target = buyer ?? dest
    if (courier && target) {
      const pts: L.LatLngExpression[] = [courier, target]
      if (ly.line) ly.line.setLatLngs(pts)
      else ly.line = L.polyline(pts, { color: '#16181d', weight: 3, opacity: 0.55, dashArray: '2 8', lineCap: 'round' }).addTo(m)
    } else {
      ly.line?.remove()
      delete ly.line
    }

    // Keep everyone in view until the user pans/zooms themselves.
    if (!userMoved.current) {
      const pts = [courier, dest, buyer, courier ? null : kitchen].filter(Boolean) as LatLng[]
      if (pts.length >= 2) m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [56, 56], maxZoom: 17, animate: true })
      else if (pts.length === 1) m.setView(pts[0], 17, { animate: true })
    }
  }, [courier, courierKind, dest, destLabel, buyer, kitchen])

  const recenter = () => {
    userMoved.current = false
    const pts = [courier, dest, buyer].filter(Boolean) as LatLng[]
    if (pts.length && map.current) map.current.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [56, 56], maxZoom: 17 })
  }

  return (
    <div className={`relative isolate overflow-hidden bg-stone-200 ${className}`}>
      <div ref={el} className="absolute inset-0" role="application" aria-label="Live delivery map" />
      <button
        onClick={recenter}
        className="absolute right-3 bottom-24 z-[500] grid size-10 place-items-center rounded-xl bg-white text-ink shadow-lift ring-1 ring-black/5"
        aria-label="Recenter map"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      </button>
    </div>
  )
}
