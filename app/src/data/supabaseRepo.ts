/**
 * LIVE REPOSITORY (Supabase).
 * - Buyers get a silent anonymous account (orders stay tied to this phone; RLS scopes everything).
 * - Cooks/admins sign in with an email code.
 * - Reads come from an in-memory cache, refreshed on start, on auth change and on realtime events.
 * - Every write goes through a Postgres RPC or an RLS-guarded column update. No business rule lives only here.
 */
import { createClient, type PostgrestError } from '@supabase/supabase-js'
import type { Campus, CheckoutInput, Cook, DropSpot, LivePoint, LocationParty, MenuItem, Order, OrderStatus, Rider, RiderJob, StatusEvent } from './types'
import { RepoError, type AuthInfo, type PendingCook, type PendingRider, type Repo } from './repoTypes'
import { isWithinHours } from '../lib/format'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string
export const supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })

// ---------- food photos (public Storage bucket, files under <cook_id>/) ----------
const BUCKET = 'food-photos'
const photoUrl = (path: string | null | undefined) => (path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null)
const pathFromUrl = (u: string | null | undefined) => (u ? (u.split(`/object/public/${BUCKET}/`)[1] ?? null) : null)

/** Upload a new file, point the row at it, then delete the old file. Old file stays if the row update fails. */
async function replacePhoto(folder: string, name: string, blob: Blob | null, oldUrl: string | null | undefined, save: (path: string | null) => Promise<{ error: PostgrestError | null }>) {
  let path: string | null = null
  if (blob) {
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg'
    path = `${folder}/${name}-${Date.now()}.${ext}`
    const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false })
    if (up.error) fail(up.error)
  }
  const { error } = await save(path)
  if (error) {
    if (path) await supabase.storage.from(BUCKET).remove([path])
    fail(error)
  }
  const old = pathFromUrl(oldUrl)
  if (old) await supabase.storage.from(BUCKET).remove([old]) // best effort
}

// ---------- row → model mapping ----------
/* eslint-disable @typescript-eslint/no-explicit-any */
const hhmm = (t: string) => t.slice(0, 5)

function toCook(r: any, opts: any[]): Cook {
  return {
    id: r.id,
    campusId: r.campus_id,
    displayName: r.display_name,
    ownerFirstName: r.owner_first_name,
    bio: r.bio,
    emoji: r.emoji,
    isStudent: r.is_student,
    isVerified: r.is_verified,
    status: r.status,
    acceptingOrders: r.accepting_orders,
    servesFrom: hhmm(r.serves_from),
    servesUntil: hhmm(r.serves_until),
    pickupSpot: r.pickup_spot,
    allowsPickup: r.allows_pickup,
    delivery: opts.filter((o) => o.cook_id === r.id).map((o) => ({ dropSpotId: o.drop_spot_id, fee: Number(o.fee), etaMinutes: o.eta_minutes })),
    paymentMethods: r.payment_methods,
    ratingSum: r.rating_sum,
    ratingCount: r.rating_count,
    tags: r.tags,
    commissionRate: Number(r.commission_rate),
    coverUrl: photoUrl(r.cover_path),
  }
}

const toItem = (r: any): MenuItem => ({
  id: r.id,
  cookId: r.cook_id,
  name: r.name,
  description: r.description,
  price: Number(r.price),
  emoji: r.emoji,
  category: r.category,
  available: r.available,
  platesLeft: r.plates_left,
  photoUrl: photoUrl(r.image_path),
})

function toOrder(r: any): Order {
  const events: any[] = [...(r.order_events ?? [])].sort((a, b) => a.id - b.id)
  return {
    id: r.id,
    code: r.code,
    idempotencyKey: r.idempotency_key,
    campusId: r.campus_id,
    cookId: r.cook_id,
    cookName: r.cook_name,
    cookPhone: r.cook_phone,
    buyerName: r.buyer_name,
    buyerPhone: r.buyer_phone,
    fulfilment: r.fulfilment,
    dropSpotId: r.drop_spot_id,
    dropSpotName: r.drop_spot_name,
    dropDetails: r.drop_details,
    notes: r.notes,
    lines: (r.order_items ?? []).map((i: any) => ({ menuItemId: i.menu_item_id ?? i.id, name: i.name, emoji: i.emoji, unitPrice: Number(i.unit_price), qty: i.qty })),
    foodSubtotal: Number(r.food_subtotal),
    deliveryFee: Number(r.delivery_fee),
    total: Number(r.total),
    commissionRate: Number(r.commission_rate),
    commissionAmount: Number(r.commission_amount),
    currency: 'USD',
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    paymentReference: r.payment_reference,
    payeeNumber: r.payee_number,
    status: r.status,
    history: events.map((e): StatusEvent => ({ from: e.from_status, to: e.to_status, at: e.created_at, by: e.actor_kind, reason: e.reason ?? undefined })),
    createdAt: r.created_at,
    rating: r.rating,
    review: r.review,
    courier: r.courier ?? null,
    riderId: r.rider_id ?? null,
    riderName: r.rider_name ?? null,
    riderPhone: r.rider_phone ?? null,
    riderPayeeNumber: r.rider_payee_number ?? null,
  }
}

const toRider = (r: any): Rider => ({
  id: r.id,
  campusId: r.campus_id,
  displayName: r.display_name,
  vehicle: r.vehicle,
  isStudent: r.is_student,
  isVerified: r.is_verified,
  status: r.status,
  isOnline: r.is_online,
})

const toPoint = (r: any): LivePoint => ({
  lat: r.lat,
  lng: r.lng,
  accuracy: r.accuracy_m,
  heading: r.heading,
  speed: r.speed_mps,
  at: r.updated_at,
})
/* eslint-enable @typescript-eslint/no-explicit-any */

function fail(e: PostgrestError | Error | null): never {
  // Postgres `raise exception` messages are written for users; pass them through.
  throw new RepoError(e?.message?.replace(/^.*?ERROR:\s*/, '') || 'Something went wrong. Check your connection and try again.')
}

// ---------- cache ----------
let campuses: Campus[] = []
let spots: DropSpot[] = []
let cooks: Cook[] = []
let menu: MenuItem[] = []
let orders: Order[] = []
let ownedCookId: string | undefined
let myRiderRow: Rider | undefined
let myBuyerOrderIds = new Set<string>()
let authInfo: AuthInfo = { userId: null, email: null, isAnonymous: true, isAdmin: false, error: null }
let ver = 0
const listeners = new Set<() => void>()
const bump = () => {
  ver++
  listeners.forEach((l) => l())
}

async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return
  const { error } = await supabase.auth.signInAnonymously()
  if (error) authInfo = { ...authInfo, error: `Couldn't start a session: ${error.message}. (Is "anonymous sign-ins" enabled in Supabase Auth settings?)` }
}

async function loadAll() {
  const { data: u } = await supabase.auth.getUser()
  const user = u.user
  const [c, s, k, o, m, ord, adm, rid] = await Promise.all([
    supabase.from('campuses').select('*').order('is_live', { ascending: false }).order('short_name'),
    supabase.from('drop_spots').select('*').order('sort'),
    supabase.from('cooks').select('*'),
    supabase.from('cook_delivery_options').select('*'),
    supabase.from('menu_items').select('*').order('sort'),
    user ? supabase.from('orders').select('*, order_items(*), order_events(*)').order('created_at', { ascending: false }).limit(200) : Promise.resolve({ data: [], error: null }),
    user ? supabase.from('admins').select('user_id').eq('user_id', user.id) : Promise.resolve({ data: [], error: null }),
    user && !user.is_anonymous ? supabase.from('riders').select('*').eq('owner_id', user.id) : Promise.resolve({ data: [], error: null }),
  ])
  for (const r of [c, s, k, o, m, ord, adm, rid]) if (r.error) console.error('[zimbo] load failed', r.error)

  campuses = (c.data ?? []).map((r) => ({ id: r.id, shortName: r.short_name, name: r.name, town: r.town, isLive: r.is_live }))
  spots = (s.data ?? []).map((r) => ({ id: r.id, campusId: r.campus_id, name: r.name, kind: r.kind, lat: r.lat ?? null, lng: r.lng ?? null }))
  cooks = (k.data ?? []).map((r) => toCook(r, o.data ?? []))
  menu = (m.data ?? []).map(toItem)
  orders = (ord.data ?? []).map(toOrder)
  myRiderRow = (rid.data ?? []).map(toRider)[0]
  ownedCookId = user && !user.is_anonymous ? (k.data ?? []).find((r) => r.owner_id === user.id)?.id : undefined
  myBuyerOrderIds = new Set((ord.data ?? []).filter((r) => r.buyer_id === user?.id).map((r) => r.id as string))
  authInfo = {
    userId: user?.id ?? null,
    email: user?.email ?? null,
    isAnonymous: user?.is_anonymous ?? true,
    isAdmin: (adm.data ?? []).length > 0,
    error: authInfo.error,
  }
  bump()
}

let reloadTimer: ReturnType<typeof setTimeout> | undefined
const scheduleReload = () => {
  clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => void loadAll(), 250)
}

const ready = (async () => {
  await ensureSession()
  await loadAll()
  supabase
    .channel('zimbo-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cooks' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'riders' }, scheduleReload)
    .subscribe()
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') scheduleReload()
  })
})()

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) fail(error)
  await loadAll()
  return data
}

export const supabaseRepo: Repo = {
  mode: 'live',
  ready,
  subscribe: (l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  version: () => ver,

  auth: () => authInfo,
  campuses: () => campuses,
  dropSpots: (campusId) => spots.filter((s) => s.campusId === campusId),
  cooksForCampus: (campusId) => cooks.filter((c) => c.campusId === campusId && c.status === 'APPROVED'),
  cook: (id) => cooks.find((c) => c.id === id),
  menuFor: (cookId) => menu.filter((m) => m.cookId === cookId),
  allMenuForCampus: (campusId) => {
    const ids = new Set(supabaseRepo.cooksForCampus(campusId).map((c) => c.id))
    return menu.filter((m) => ids.has(m.cookId))
  },
  order: (id) => orders.find((o) => o.id === id),
  myOrders: () => orders.filter((o) => myBuyerOrderIds.has(o.id)),
  ordersForCook: (cookId) => orders.filter((o) => o.cookId === cookId),
  myCook: () => (ownedCookId ? cooks.find((c) => c.id === ownedCookId) : undefined),
  isOpenNow: (c) => c.status === 'APPROVED' && c.acceptingOrders && isWithinHours(c.servesFrom, c.servesUntil),
  rating: (c) => (c.ratingCount ? c.ratingSum / c.ratingCount : null),

  async placeOrder(i: CheckoutInput) {
    const row = (await rpc('place_order', {
      p_idempotency_key: i.idempotencyKey,
      p_cook_id: i.cookId,
      p_lines: i.lines.map((l) => ({ menu_item_id: l.menuItemId, qty: l.qty })),
      p_buyer_name: i.buyerName,
      p_buyer_phone: i.buyerPhone,
      p_fulfilment: i.fulfilment,
      p_drop_spot_id: i.dropSpotId,
      p_drop_details: i.dropDetails,
      p_notes: i.notes,
      p_payment_method: i.paymentMethod,
    })) as { id: string }
    const o = supabaseRepo.order(row.id)
    if (!o) throw new RepoError('Order placed, but it could not be loaded. Check My orders.')
    return o
  },
  async transition(orderId: string, to: OrderStatus, _actor, reason) {
    await rpc('transition_order', { p_order_id: orderId, p_to: to, p_reason: reason ?? null })
  },
  async submitPaymentReference(orderId, ref) {
    await rpc('submit_payment_reference', { p_order_id: orderId, p_reference: ref })
  },
  async cookConfirmPayment(orderId, received) {
    await rpc('cook_confirm_payment', { p_order_id: orderId, p_received: received })
  },
  async rateOrder(orderId, rating, review) {
    await rpc('rate_order', { p_order_id: orderId, p_rating: rating, p_review: review })
  },
  async updateMenuItem(id, patch) {
    const row: Record<string, unknown> = {}
    if (patch.available !== undefined) row.available = patch.available
    if (patch.platesLeft !== undefined) row.plates_left = patch.platesLeft
    if (patch.price !== undefined) row.price = patch.price
    const { error } = await supabase.from('menu_items').update(row).eq('id', id)
    if (error) fail(error)
    await loadAll()
  },
  async setAcceptingOrders(cookId, accepting) {
    const { error } = await supabase.from('cooks').update({ accepting_orders: accepting }).eq('id', cookId)
    if (error) fail(error)
    await loadAll()
  },
  async setDishPhoto(menuItemId, blob) {
    const item = menu.find((m) => m.id === menuItemId)
    if (!item) throw new RepoError('Dish not found.')
    await replacePhoto(item.cookId, `dish-${menuItemId}`, blob, item.photoUrl, async (path) =>
      supabase.from('menu_items').update({ image_path: path }).eq('id', menuItemId),
    )
    await loadAll()
  },
  async setCoverPhoto(cookId, blob) {
    const cook = cooks.find((c) => c.id === cookId)
    if (!cook) throw new RepoError('Kitchen not found.')
    await replacePhoto(cookId, 'cover', blob, cook.coverUrl, async (path) => supabase.from('cooks').update({ cover_path: path }).eq('id', cookId))
    await loadAll()
  },
  async joinWaitlist(campusId) {
    if (!authInfo.userId) return
    const { error } = await supabase.from('campus_waitlist').upsert({ campus_id: campusId, user_id: authInfo.userId }, { ignoreDuplicates: true })
    if (error) fail(error)
  },

  async sendEmailCode(email) {
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: `${location.origin}/cook` } })
    if (error) fail(error)
  },
  async verifyEmailCode(email, code) {
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' })
    if (error) fail(error)
    await loadAll()
  },
  async signOut() {
    await supabase.auth.signOut()
    await ensureSession()
    await loadAll()
  },
  async applyAsCook(a) {
    await rpc('apply_as_cook', {
      p_campus_id: a.campusId,
      p_display_name: a.kitchenName,
      p_legal_name: a.fullName,
      p_phone: a.phone,
      p_is_student: a.isStudent,
      p_student_number: a.studentNumber,
      p_what_you_cook: a.whatYouCook,
      p_pickup_spot: a.pickupSpot,
      p_ecocash: a.ecocash,
      p_hygiene_pledge: a.hygiene,
      p_terms: a.terms,
    })
  },
  async pendingCooks(): Promise<PendingCook[]> {
    const { data, error } = await supabase
      .from('cooks')
      .select('*, cook_private(legal_name, phone, student_number, what_you_cook)')
      .eq('status', 'PENDING_APPROVAL')
      .order('created_at')
    if (error) fail(error)
    return (data ?? []).map((r) => {
      const p = Array.isArray(r.cook_private) ? r.cook_private[0] : r.cook_private
      return { cook: toCook(r, []), legalName: p?.legal_name ?? '', phone: p?.phone ?? '', studentNumber: p?.student_number ?? null, whatYouCook: p?.what_you_cook ?? null, createdAt: r.created_at }
    })
  },
  async reviewCook(cookId, status, note, verified) {
    await rpc('admin_review_cook', { p_cook_id: cookId, p_status: status, p_note: note || null, p_verified: verified })
  },

  async setCourier(orderId, useRider) {
    await rpc('set_courier', { p_order_id: orderId, p_use_rider: useRider })
  },
  myRider: () => myRiderRow,
  ordersForRider: (riderId) => orders.filter((o) => o.riderId === riderId),
  async applyAsRider(a) {
    await rpc('apply_as_rider', {
      p_campus_id: a.campusId,
      p_display_name: a.displayName,
      p_legal_name: a.fullName,
      p_phone: a.phone,
      p_vehicle: a.vehicle,
      p_is_student: a.isStudent,
      p_student_number: a.studentNumber,
      p_ecocash: a.ecocash,
      p_terms: a.terms,
    })
  },
  async riderSetOnline(online) {
    await rpc('rider_set_online', { p_online: online })
  },
  async riderOpenJobs(): Promise<RiderJob[]> {
    const { data, error } = await supabase.rpc('rider_open_jobs')
    if (error) fail(error)
    return ((data ?? []) as any[]).map((r) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      orderId: r.order_id,
      code: r.code,
      cookName: r.cook_name,
      pickupSpot: r.pickup_spot,
      dropSpotName: r.drop_spot_name,
      deliveryFee: Number(r.delivery_fee),
      itemCount: r.item_count,
      foodSubtotal: Number(r.food_subtotal),
      total: Number(r.total),
      paymentMethod: r.payment_method,
      status: r.status,
      requestedAt: r.requested_at,
    }))
  },
  async riderAcceptJob(orderId) {
    await rpc('rider_accept_job', { p_order_id: orderId })
  },
  async riderReleaseJob(orderId, reason) {
    await rpc('rider_release_job', { p_order_id: orderId, p_reason: reason || null })
  },
  async pendingRiders(): Promise<PendingRider[]> {
    const { data, error } = await supabase
      .from('riders')
      .select('*, rider_private(legal_name, phone, student_number)')
      .eq('status', 'PENDING_APPROVAL')
      .order('created_at')
    if (error) fail(error)
    return (data ?? []).map((r) => {
      const p = Array.isArray(r.rider_private) ? r.rider_private[0] : r.rider_private
      return { rider: toRider(r), legalName: p?.legal_name ?? '', phone: p?.phone ?? '', studentNumber: p?.student_number ?? null, createdAt: r.created_at }
    })
  },
  async reviewRider(riderId, status, note, verified) {
    await rpc('admin_review_rider', { p_rider_id: riderId, p_status: status, p_note: note || null, p_verified: verified })
  },

  // No loadAll() here: this runs every 30 s while delivering.
  async shareLocation(orderId, party, p) {
    const { error } = await supabase.rpc('share_location', {
      p_order_id: orderId,
      p_party: party,
      p_lat: p.lat,
      p_lng: p.lng,
      p_accuracy: p.accuracy == null ? null : Math.round(p.accuracy),
      p_heading: p.heading,
      p_speed: p.speed,
    })
    if (error) fail(error)
  },
  async lastLocations(orderId) {
    const { data, error } = await supabase.from('order_locations').select('*').eq('order_id', orderId)
    if (error) fail(error)
    const out: Partial<Record<LocationParty, LivePoint>> = {}
    for (const r of data ?? []) out[r.party as LocationParty] = toPoint(r)
    return out
  },
  track(orderId, party, onPoint) {
    // Private Broadcast channels; who may join/send is enforced by policies on realtime.messages.
    const topics: [LocationParty, string][] = [
      ['COURIER', `order:${orderId}:courier`],
      ['BUYER', `order:${orderId}:buyer`],
    ]
    let closed = false
    const channels: ReturnType<typeof supabase.channel>[] = []
    void (async () => {
      await supabase.realtime.setAuth()
      if (closed) return
      for (const [from, topic] of topics) {
        const ch = supabase.channel(topic, { config: { private: true, broadcast: { self: false } } })
        ch.on('broadcast', { event: 'loc' }, (msg) => onPoint(from, msg.payload as LivePoint)).subscribe()
        channels.push(ch)
      }
    })()
    const mine = party === 'COURIER' ? 0 : party === 'BUYER' ? 1 : -1
    return {
      send: (p) => {
        const ch = mine >= 0 ? channels[mine] : undefined
        void ch?.send({ type: 'broadcast', event: 'loc', payload: p })
      },
      close: () => {
        closed = true
        channels.forEach((c) => void supabase.removeChannel(c))
      },
    }
  },
}
