/**
 * Buyer location pin.
 * No schema change: the pin travels as a Google Maps link inside `dropDetails` (max 200 chars in the DB),
 * and the cook's dashboard turns it back into an "Open in Maps" button.
 */
export type Pin = { lat: number; lng: number; accuracy: number }

export const DETAILS_MAX = 140 // leaves room for " · Pin: <maps link>" within the 200-char column

export const mapsLink = (p: Pick<Pin, 'lat' | 'lng'>) => `https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`

export function withPin(details: string, pin: Pin | null) {
  const d = details.trim().slice(0, DETAILS_MAX)
  return pin ? `${d ? `${d} · ` : ''}Pin: ${mapsLink(pin)}` : d
}

/** Splits stored details back into text + map link. */
export function splitPin(details: string): { text: string; link: string | null } {
  const m = details.match(/(?:\s·\s)?Pin:\s(https:\/\/maps\.google\.com\/\?q=[-\d.,]+)/)
  if (!m) return { text: details, link: null }
  return { text: details.replace(m[0], '').trim(), link: m[1] }
}

export function getPin(): Promise<Pin> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('Location is not available on this device.'))
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) }),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? 'Location permission was blocked. Allow it in your browser settings, or type where you are.'
              : "Couldn't get your location. Step outside or near a window and try again.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    )
  })
}

/** Hostels are the main drop-off points, so they sort first everywhere. */
export const isHostel = (name: string) => /hostel|residence|res\b|block/i.test(name)
