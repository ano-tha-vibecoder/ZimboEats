/**
 * LIVE REPOSITORY (Supabase).
 * - Anyone can browse without an account. Everyone (buyers, cooks, riders, admins) signs in with an
 *   emailed code before ordering or selling; orders follow the account across phones.
 * - Reads come from an in-memory cache, refreshed on start, on auth change and on realtime events.
 * - Every write goes through a Postgres RPC or an RLS-guarded column update. No business rule lives only here.
 */
import { createClient, type PostgrestError } from '@supabase/supabase-js'
import type { Campus, CheckoutInput, Cook, DropSpot, LivePoint, LocationParty, MenuItem, Order, OrderStatus, Rider, RiderJob, StatusEvent } from './types'
import {
  RepoError,
  type AdminRider,
  type AuthInfo,
  type CommissionRow,
  type CommissionStatement,
  type Complaint,
  type PendingCook,
  type PendingRider,
  type Repo,
} from './repoTypes'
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
    commissionHold: r.commission_hold ?? false,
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
    buyerId: r.buyer_id,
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

function toComplaint(r: any): Complaint {
  const o = Array.isArray(r.orders) ? r.orders[0] : r.orders
  return {
    id: r.id,
    orderId: r.order_id,
    orderCode: o?.code,
    cookId: o?.cook_id,
    cookName: o?.cook_name,
    buyerName: o?.buyer_name,
    buyerPhone: o?.buyer_phone,
    category: r.category,
    description: r.description,
    status: r.status,
    adminResponse: r.admin_response,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
  }
}

function toStatement(d: any): CommissionStatement {
  return {
    owed: Number(d.owed),
    paid: Number(d.paid),
    balance: Number(d.balance),
    dueNow: Number(d.due_now),
    oldestUnpaidWeek: d.oldest_unpaid_week,
    dueDate: d.due_date,
    daysOverdue: d.days_overdue ?? 0,
    graceDays: d.grace_days ?? 14,
    onHold: !!d.on_hold,
    payTo: d.pay_to ?? null,
    weeks: (d.weeks ?? []).map((w: any) => ({ weekStart: w.week_start, orders: w.orders, food: Number(w.food), commission: Number(w.commission) })),
    payments: (d.payments ?? []).map((p: any) => ({ amount: Number(p.amount), method: p.method, reference: p.reference, receivedAt: p.received_at })),
  }
}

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
let myProfile: { fullName: string | null; phone: string | null } | null = null
let ver = 0
const listeners = new Set<() => void>()
const bump = () => {
  ver++
  listeners.forEach((l) => l())
}

async function loadAll() {
  const { data: u } = await supabase.auth.getUser()
  const user = u.user
  const signedIn = !!user && !user.is_anonymous
  const [c, s, k, o, m, ord, adm, rid, prof] = await Promise.all([
    supabase.from('campuses').select('*').order('is_live', { ascending: false }).order('short_name'),
    supabase.from('drop_spots').select('*').order('sort'),
    supabase.from('cooks').select('*'),
    supabase.from('cook_delivery_options').select('*'),
    supabase.from('menu_items').select('*').order('sort'),
    user ? supabase.from('orders').select('*, order_items(*), order_events(*)').order('created_at', { ascending: false }).limit(200) : Promise.resolve({ data: [], error: null }),
    user ? supabase.from('admins').select('user_id').eq('user_id', user.id) : Promise.resolve({ data: [], error: null }),
    signedIn ? supabase.from('riders').select('*').eq('owner_id', user.id) : Promise.resolve({ data: [], error: null }),
    signedIn ? supabase.from('profiles').select('full_name, phone').eq('id', user.id) : Promise.resolve({ data: [], error: null }),
  ])
  for (const r of [c, s, k, o, m, ord, adm, rid, prof]) if (r.error) console.error('[zimbo] load failed', r.error)
  const p = (prof.data ?? [])[0] as { full_name: string | null; phone: string | null } | undefined
  myProfile = p ? { fullName: p.full_name, phone: p.phone } : null
  if (c.error) authInfo = { ...authInfo, error: "Can't reach Zimbo Eats right now. Check your connection." }
  else if (authInfo.error?.startsWith("Can't reach")) authInfo = { ...authInfo, error: null }

  campuses = (c.data ?? []).map((r) => ({ id: r.id, shortName: r.short_name, name: r.name, town: r.town, isLive: r.is_live }))
  spots = (s.data ?? []).map((r) => ({ id: r.id, campusId: r.campus_id, name: r.name, kind: r.kind, lat: r.lat ?? null, lng: r.lng ?? null }))
  cooks = (k.data ?? []).map((r) => toCook(r, o.data ?? []))
  menu = (m.data ?? []).map(toItem)
  orders = (ord.data ?? []).map(toOrder)
  myRiderRow = (rid.data ?? []).map(toRider)[0]
  ownedCookId = signedIn ? (k.data ?? []).find((r) => r.owner_id === user.id)?.id : undefined
  myBuyerOrderIds = new Set((ord.data ?? []).filter((r) => r.buyer_id === user?.id).map((r) => r.id as string))
  authInfo = {
    userId: user?.id ?? null,
    email: user?.email ?? null,
    isAnonymous: !signedIn,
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
  isOpenNow: (c) => c.status === 'APPROVED' && c.acceptingOrders && !c.commissionHold && isWithinHours(c.servesFrom, c.servesUntil),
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

  profile: () => myProfile,
  async sendEmailCode(email, captchaToken) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // The link in the email brings them back to the page they signed in from (e.g. checkout).
      options: { shouldCreateUser: true, emailRedirectTo: `${location.origin}${location.pathname}`, captchaToken },
    })
    if (error) fail(error)
  },
  async verifyEmailCode(email, code, captchaToken) {
    const { error } = await supabase.auth.verifyOtp({ email, token: code.replace(/\s/g, ''), type: 'email', options: { captchaToken } })
    if (error) fail(error)
    await loadAll()
  },
  async signOut() {
    await supabase.auth.signOut()
    await loadAll()
  },

  async savePushSubscription(sub) {
    const { error } = await supabase.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_user_agent: navigator.userAgent })
    if (error) fail(error)
  },
  async deletePushSubscription(endpoint) {
    await supabase.rpc('delete_push_subscription', { p_endpoint: endpoint })
  },

  async fileComplaint(orderId, category, description) {
    const { error } = await supabase.rpc('file_complaint', { p_order_id: orderId, p_category: category, p_description: description })
    if (error) fail(error)
  },
  async myComplaints(orderId) {
    const { data, error } = await supabase.from('complaints').select('*').eq('order_id', orderId).order('created_at', { ascending: false })
    if (error) fail(error)
    return (data ?? []).map(toComplaint)
  },
  async commissionStatement(cookId) {
    const { data, error } = await supabase.rpc('cook_commission_statement', { p_cook_id: cookId })
    if (error) fail(error)
    return toStatement(data)
  },

  allOrders: () => orders,
  allCooks: () => cooks,
  async adminRiders(): Promise<AdminRider[]> {
    const { data, error } = await supabase.from('riders').select('*, rider_private(legal_name, phone)').neq('status', 'PENDING_APPROVAL').order('display_name')
    if (error) fail(error)
    return (data ?? []).map((r) => {
      const p = Array.isArray(r.rider_private) ? r.rider_private[0] : r.rider_private
      return { rider: toRider(r), legalName: p?.legal_name ?? '', phone: p?.phone ?? '' }
    })
  },
  async adminComplaints() {
    const { data, error } = await supabase
      .from('complaints')
      .select('*, orders(code, cook_id, cook_name, buyer_name, buyer_phone)')
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) fail(error)
    return (data ?? []).map(toComplaint)
  },
  async updateComplaint(id, status, response) {
    const { error } = await supabase.rpc('admin_update_complaint', { p_id: id, p_status: status, p_response: response })
    if (error) fail(error)
  },
  async commissionOverview(): Promise<CommissionRow[]> {
    const { data, error } = await supabase.rpc('admin_commission_overview')
    if (error) fail(error)
    return ((data ?? []) as any[]).map((r) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      cookId: r.cook_id,
      displayName: r.display_name,
      campusId: r.campus_id,
      status: r.status,
      owed: Number(r.owed),
      paid: Number(r.paid),
      balance: Number(r.balance),
      dueNow: Number(r.due_now),
      daysOverdue: r.days_overdue,
      onHold: r.on_hold,
      upheldComplaints: r.upheld_complaints,
    }))
  },
  async recordCommissionPayment(cookId, amount, method, reference, note) {
    await rpc('admin_record_commission_payment', { p_cook_id: cookId, p_amount: amount, p_method: method, p_reference: reference, p_note: note })
  },
  async refreshCommissionHolds() {
    return (await rpc('admin_refresh_commission_holds', {})) as number
  },
  async resolvePayment(orderId, outcome, note) {
    await rpc('admin_resolve_payment', { p_order_id: orderId, p_outcome: outcome, p_note: note })
  },
  async setBuyerSuspended(userId, suspended, note) {
    await rpc('admin_set_buyer_suspended', { p_user_id: userId, p_suspended: suspended, p_note: note })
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
