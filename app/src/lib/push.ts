/**
 * Web Push: alerts that arrive with the app closed (new orders for cooks, status changes for buyers, jobs for riders).
 * Needs VITE_VAPID_PUBLIC_KEY at build time and the `send-push` Edge Function on the server.
 * iPhone: only works after "Add to Home Screen" (iOS 16.4+), and must be switched on from a tap.
 */
import { repo } from '../data/repo'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on'

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export const pushConfigured = () => repo.mode === 'live' && !!VAPID

function urlB64ToBytes(b64: string) {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export async function pushState(): Promise<PushState> {
  if (!pushConfigured()) return 'unsupported'
  if (isIos() && !isStandalone()) return 'needs-install'
  if (!('PushManager' in window) || !('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

/** Call from a button tap (browsers block permission prompts that aren't user-initiated). */
export async function enablePush(): Promise<PushState> {
  if (!pushConfigured()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = (await registration()) ?? (await navigator.serviceWorker.ready)
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(VAPID!) })
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  await repo.savePushSubscription({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth })
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const sub = await (await registration())?.pushManager.getSubscription()
  if (sub) {
    await repo.deletePushSubscription(sub.endpoint)
    await sub.unsubscribe()
  }
  return 'off'
}

/** Re-link this device after sign-in (the subscription may belong to the previous account, or have rotated). */
export async function resyncPush() {
  if ((await pushState()) !== 'on') return
  const sub = await (await registration())?.pushManager.getSubscription()
  const json = sub?.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } } | undefined
  if (json) await repo.savePushSubscription({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }).catch(() => {})
}
