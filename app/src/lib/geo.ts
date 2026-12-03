import type { DropSpot, LivePoint } from '../data/types'

export type LatLng = { lat: number; lng: number }

/**
 * APPROXIMATE demo positions around CUT so the map has something to draw.
 * They are NOT surveyed hostel locations. Replace with real pins from the D-24 campus walk
 * (stored in drop_spots.lat/lng); real coordinates always win over these.
 */
export const CAMPUS_CENTER: Record<string, LatLng> = { cut: { lat: -17.3615, lng: 30.2011 } }
const DEMO_SPOT_OFFSETS: Record<string, [number, number]> = {
  'cut-gate': [0.0042, -0.0035],
  'cut-library': [-0.0008, 0.0009],
  'cut-hostels': [-0.0047, 0.0041],
  'cut-lecture': [0.0011, 0.0024],
  'cut-sports': [-0.0031, -0.0042],
  'chi-coldstream': [0.012, -0.011],
  'chi-orangegrove': [0.016, 0.006],
  'chi-cbd': [0.021, -0.017],
}

export function spotPosition(spot: Pick<DropSpot, 'id' | 'campusId' | 'lat' | 'lng'>): LatLng | null {
  if (typeof spot.lat === 'number' && typeof spot.lng === 'number') return { lat: spot.lat, lng: spot.lng }
  const c = CAMPUS_CENTER[spot.campusId]
  const off = DEMO_SPOT_OFFSETS[spot.id]
  return c && off ? { lat: c.lat + off[0], lng: c.lng + off[1] } : (c ?? null)
}

/** Demo kitchens sit a short walk from the centre (deterministic per cook id). */
export function demoKitchenPosition(cookId: string, campusId: string): LatLng | null {
  const c = CAMPUS_CENTER[campusId]
  if (!c) return null
  const h = [...cookId].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7)
  const ang = (h / 997) * Math.PI * 2
  return { lat: c.lat + Math.sin(ang) * 0.004, lng: c.lng + Math.cos(ang) * 0.004 }
}

/** Pulls lat/lng out of the "· Pin: https://maps.google.com/?q=lat,lng" suffix saved at checkout. */
export function pinFromDetails(details: string): LatLng | null {
  const m = details.match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null
}

/** Great-circle distance in metres. */
export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6371000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/**
 * Rough ETA: straight line ÷ speed, +1 min to get to the door. Walking pace (4.5 km/h) unless GPS
 * says they're moving faster than 8 km/h (bike / kombi). Campus is small; no routing API needed.
 */
export function etaMinutes(from: LivePoint, to: LatLng): number {
  const d = distanceM(from, to)
  const speed = from.speed && from.speed > 2.2 ? from.speed : 1.25
  return Math.max(1, Math.round(d / speed / 60 + 1))
}

export const fmtDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)

export function lerp(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }
}

export function bearing(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat))
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
