/**
 * DEMO REPOSITORY (localStorage). Used when no Supabase env vars are set.
 * Mirrors the Postgres RPC rules (supabase/migrations) so the prototype behaves like production:
 * price snapshots, idempotent checkout, plate reservation, transition table, pay-after-accept.
 * Changes sync across tabs via the `storage` event. Nothing here is a real payment confirmation.
 */
import { campuses as seedCampuses, cooks as seedCooks, dropSpots as seedSpots, menuItems as seedMenu } from './seed'
import type { CheckoutInput, Cook, LivePoint, LocationParty, MenuItem, Order, OrderLine, OrderStatus, Rider, RiderJob } from './types'
import { RepoError, type Repo } from './repoTypes'
import { canTransition } from '../lib/orderFlow'
import { bearing, demoKitchenPosition, lerp, pinFromDetails, spotPosition } from '../lib/geo'
import { blobToDataUrl } from '../lib/imageCompress'
import { fromCents, isWithinHours, newId, normaliseZwPhone, orderCode, roundMoney, toCents } from '../lib/format'

const KEY = 'ze.db.v2'

interface Db {
  cooks: Cook[]
  menu: MenuItem[]
  orders: Order[]
  riders: Rider[]
}

/** The one demo rider this device acts as on the rider screens. Fictional. */
const seedRiders: Rider[] = [
  { id: 'r1', campusId: 'cut', displayName: 'Tapiwa (demo rider)', vehicle: 'BICYCLE', isStudent: true, isVerified: true, status: 'APPROVED', isOnline: false },
]
const DEMO_RIDER_PHONE = '+263780000009'

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as Partial<Db>
      return {
        cooks: d.cooks ?? structuredClone(seedCooks),
        menu: d.menu ?? structuredClone(seedMenu),
        riders: d.riders ?? structuredClone(seedRiders),
        // orders saved before riders existed
        orders: (d.orders ?? []).map((o) => ({ ...o, courier: o.courier ?? null, riderId: o.riderId ?? null, riderName: o.riderName ?? null, riderPhone: o.riderPhone ?? null, riderPayeeNumber: o.riderPayeeNumber ?? null })),
      }
    }
  } catch {
    /* corrupted storage: fall through to seed */
  }
  return { cooks: structuredClone(seedCooks), menu: structuredClone(seedMenu), orders: [], riders: structuredClone(seedRiders) }
}

let db: Db = load()
let ver = 0
const listeners = new Set<() => void>()

function commit() {
  localStorage.setItem(KEY, JSON.stringify(db))
  ver++
  listeners.forEach((l) => l())
}

/** Photos can fill this browser's ~5 MB storage in demo mode; undo the change if so. */
function safeCommit() {
  try {
    commit()
  } catch {
    db = load()
    throw new RepoError('This demo has no room left for photos on this device. Use "Reset demo" in Profile.')
  }
}

window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  db = load()
  ver++
  listeners.forEach((l) => l())
})

const locKey = (orderId: string) => `ze.loc.${orderId}`

/** DEMO ONLY: a pretend courier walking (~1.4 m/s) from the kitchen to the drop-off since dispatch. */
function simulatedCourier(o: Order): LivePoint | null {
  const from = demoKitchenPosition(o.cookId, o.campusId)
  const spot = seedSpots.find((s) => s.id === o.dropSpotId)
  const to = pinFromDetails(o.dropDetails) ?? (spot ? spotPosition(spot) : null)
  if (!from || !to) return null
  const since = o.history.findLast((h) => h.to === 'OUT_FOR_DELIVERY')?.at ?? o.createdAt
  const t = Math.min(0.97, (Date.now() - Date.parse(since)) / 1000 / 240) // ~4 min walk
  const wobble = Math.sin(t * 9) * 0.00012
  const pos = lerp(from, to, t)
  return { lat: pos.lat + wobble, lng: pos.lng - wobble, accuracy: 12, heading: bearing(from, to), speed: 1.4, at: new Date().toISOString() }
}

const ACTIVE: OrderStatus[] = ['PENDING', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY']
const demoOnly = async () => {
  throw new RepoError('Accounts need the live backend. This is demo mode.')
}

export const localRepo: Repo = {
  mode: 'demo',
  ready: Promise.resolve(),
  subscribe: (l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  version: () => ver,

  auth: () => ({ userId: null, email: null, isAnonymous: true, isAdmin: false, error: null }),
  campuses: () => seedCampuses,
  dropSpots: (campusId) => seedSpots.filter((s) => s.campusId === campusId),
  cooksForCampus: (campusId) => db.cooks.filter((c) => c.campusId === campusId && c.status === 'APPROVED'),
  cook: (id) => db.cooks.find((c) => c.id === id),
  menuFor: (cookId) => db.menu.filter((m) => m.cookId === cookId),
  allMenuForCampus: (campusId) => {
    const ids = new Set(localRepo.cooksForCampus(campusId).map((c) => c.id))
    return db.menu.filter((m) => ids.has(m.cookId))
  },
  order: (id) => db.orders.find((o) => o.id === id),
  myOrders: (ids) => db.orders.filter((o) => ids.includes(o.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  ordersForCook: (cookId) => db.orders.filter((o) => o.cookId === cookId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  myCook: () => undefined,
  isOpenNow: (c) => c.status === 'APPROVED' && c.acceptingOrders && isWithinHours(c.servesFrom, c.servesUntil),
  rating: (c) => (c.ratingCount ? c.ratingSum / c.ratingCount : null),

  async placeOrder(input: CheckoutInput) {
    const dupe = db.orders.find((o) => o.idempotencyKey === input.idempotencyKey)
    if (dupe) return dupe

    if (db.orders.filter((o) => ACTIVE.includes(o.status)).length >= 2)
      throw new RepoError('You already have 2 active orders. Wait for one to finish first.')
    const cook = localRepo.cook(input.cookId)
    if (!cook || cook.status !== 'APPROVED') throw new RepoError('This cook is not available.')
    if (!localRepo.isOpenNow(cook)) throw new RepoError(`${cook.displayName} is not taking orders right now.`)
    if (!cook.paymentMethods.includes(input.paymentMethod)) throw new RepoError('Payment method not accepted by this cook.')
    const phone = normaliseZwPhone(input.buyerPhone)
    if (!phone) throw new RepoError('Enter a valid Zimbabwe mobile number, e.g. 077 123 4567.')
    if (input.buyerName.trim().length < 2) throw new RepoError('Enter your name so the cook knows who to look for.')
    if (!input.lines.length) throw new RepoError('Your cart is empty.')

    let deliveryFee = 0
    let dropSpotName: string | null = null
    if (input.fulfilment === 'DELIVERY') {
      const opt = cook.delivery.find((d) => d.dropSpotId === input.dropSpotId)
      if (!opt) throw new RepoError("This cook doesn't deliver to that spot.")
      if (input.dropDetails.trim().length < 2) throw new RepoError('Tell the cook exactly where to find you.')
      deliveryFee = opt.fee
      dropSpotName = seedSpots.find((s) => s.id === input.dropSpotId)?.name ?? null
    } else if (!cook.allowsPickup) {
      throw new RepoError('This cook only delivers.')
    }

    const lines: OrderLine[] = input.lines.map((l) => {
      const item = db.menu.find((m) => m.id === l.menuItemId && m.cookId === cook.id)
      if (!item || !item.available) throw new RepoError(`${item?.name ?? 'An item'} is no longer available.`)
      if (l.qty < 1 || !Number.isInteger(l.qty)) throw new RepoError('Invalid quantity.')
      if (item.platesLeft !== null && item.platesLeft < l.qty) throw new RepoError(`Only ${item.platesLeft} plate(s) of ${item.name} left.`)
      return { menuItemId: item.id, name: item.name, emoji: item.emoji, unitPrice: item.price, qty: l.qty }
    })

    const subtotalCents = lines.reduce((s, l) => s + toCents(l.unitPrice) * l.qty, 0)
    const foodSubtotal = fromCents(subtotalCents)
    for (const l of lines) {
      const item = db.menu.find((m) => m.id === l.menuItemId)!
      if (item.platesLeft !== null) item.platesLeft -= l.qty
    }

    const now = new Date().toISOString()
    const order: Order = {
      id: newId(),
      code: orderCode(),
      idempotencyKey: input.idempotencyKey,
      campusId: cook.campusId,
      cookId: cook.id,
      cookName: cook.displayName,
      cookPhone: cook.whatsapp ?? '',
      buyerName: input.buyerName.trim(),
      buyerPhone: phone,
      fulfilment: input.fulfilment,
      dropSpotId: input.fulfilment === 'DELIVERY' ? input.dropSpotId : null,
      dropSpotName: input.fulfilment === 'DELIVERY' ? dropSpotName : cook.pickupSpot,
      dropDetails: input.fulfilment === 'DELIVERY' ? input.dropDetails.trim() : '',
      notes: input.notes.trim(),
      lines,
      foodSubtotal,
      deliveryFee,
      total: fromCents(subtotalCents + toCents(deliveryFee)),
      commissionRate: cook.commissionRate,
      commissionAmount: roundMoney(foodSubtotal * cook.commissionRate),
      currency: 'USD',
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentMethod === 'CASH' ? 'CASH_DUE' : 'AWAITING_TRANSFER',
      paymentReference: null,
      payeeNumber: null,
      status: 'PENDING',
      history: [{ from: null, to: 'PENDING', at: now, by: 'BUYER' }],
      createdAt: now,
      rating: null,
      review: null,
      courier: null,
      riderId: null,
      riderName: null,
      riderPhone: null,
      riderPayeeNumber: null,
    }
    db.orders.push(order)
    commit()
    return order
  },

  async transition(orderId, to, actor, reason) {
    const o = localRepo.order(orderId)
    if (!o) throw new RepoError('Order not found.')
    if (!canTransition(o.status, to, actor)) throw new RepoError(`Can't move this order from ${o.status} to ${to}.`)
    if (actor === 'RIDER' && (o.courier !== 'RIDER' || !o.riderId)) throw new RepoError(`Can't move this order from ${o.status} to ${to}.`)
    if (actor === 'COOK' && o.courier === 'RIDER' && ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED'].includes(to))
      throw new RepoError('A rider is delivering this order. Switch to "I\'ll deliver" first if no rider has taken it.')
    if ((to === 'REJECTED' || to === 'DELIVERY_FAILED' || (actor === 'ADMIN' && to === 'CANCELLED')) && !reason?.trim())
      throw new RepoError('A reason is required.')

    if (to === 'REJECTED' || to === 'CANCELLED') {
      for (const l of o.lines) {
        const item = db.menu.find((m) => m.id === l.menuItemId)
        if (item && item.platesLeft !== null) item.platesLeft += l.qty
      }
      o.paymentStatus = o.paymentStatus === 'CONFIRMED' ? 'DISPUTED' : 'VOID'
    }
    if (to === 'ACCEPTED' && o.paymentMethod !== 'CASH') {
      const cook = localRepo.cook(o.cookId)!
      o.payeeNumber = (o.paymentMethod === 'ECOCASH_DIRECT' ? cook.ecocashNumber : cook.innbucksNumber) ?? null
      if (!o.payeeNumber) throw new RepoError('Add your wallet number before accepting wallet orders.')
    }
    if (to === 'DELIVERED' && o.paymentMethod === 'CASH') o.paymentStatus = 'CONFIRMED'
    if (to === 'ACCEPTED' && o.fulfilment === 'DELIVERY') o.courier ??= 'COOK'
    if (['DELIVERED', 'DELIVERY_FAILED', 'REJECTED', 'CANCELLED'].includes(to)) localStorage.removeItem(locKey(o.id))

    o.history.push({ from: o.status, to, at: new Date().toISOString(), by: actor, reason })
    o.status = to
    commit()
  },

  async submitPaymentReference(orderId, ref) {
    const o = localRepo.order(orderId)
    if (!o || o.paymentMethod === 'CASH') throw new RepoError('Not a wallet order.')
    if (!['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(o.status))
      throw new RepoError('Pay only after the cook accepts your order.')
    if (ref.trim().length < 4) throw new RepoError('Enter the transaction reference from your SMS.')
    o.paymentReference = ref.trim()
    o.paymentStatus = 'AWAITING_CONFIRMATION'
    commit()
  },

  async cookConfirmPayment(orderId, received) {
    const o = localRepo.order(orderId)
    if (!o || o.paymentStatus !== 'AWAITING_CONFIRMATION') throw new RepoError('Nothing to confirm.')
    o.paymentStatus = received ? 'CONFIRMED' : 'DISPUTED'
    commit()
  },

  async rateOrder(orderId, rating, review) {
    const o = localRepo.order(orderId)
    if (!o || o.status !== 'DELIVERED') throw new RepoError('You can rate delivered orders only.')
    if (o.rating) throw new RepoError('Already rated.')
    if (rating < 1 || rating > 5) throw new RepoError('Rating must be 1–5.')
    o.rating = rating
    o.review = review.trim() || null
    const cook = localRepo.cook(o.cookId)!
    cook.ratingSum += rating
    cook.ratingCount += 1
    commit()
  },

  async updateMenuItem(id, patch) {
    const m = db.menu.find((x) => x.id === id)
    if (!m) throw new RepoError('Item not found.')
    if (patch.price !== undefined && (patch.price <= 0 || patch.price > 100)) throw new RepoError('Price looks wrong.')
    Object.assign(m, patch)
    commit()
  },

  async setAcceptingOrders(cookId, accepting) {
    const c = localRepo.cook(cookId)
    if (!c) throw new RepoError('Cook not found.')
    c.acceptingOrders = accepting
    commit()
  },

  // Demo: photos are kept on this device as data URLs (no upload).
  async setDishPhoto(menuItemId, blob) {
    const m = db.menu.find((x) => x.id === menuItemId)
    if (!m) throw new RepoError('Dish not found.')
    m.photoUrl = blob ? await blobToDataUrl(blob) : null
    safeCommit()
  },
  async setCoverPhoto(cookId, blob) {
    const c = localRepo.cook(cookId)
    if (!c) throw new RepoError('Kitchen not found.')
    c.coverUrl = blob ? await blobToDataUrl(blob) : null
    safeCommit()
  },

  async joinWaitlist() {
    /* demo: remembered in the session store only */
  },

  profile: () => null,
  sendEmailCode: demoOnly,
  verifyEmailCode: demoOnly,
  signOut: async () => {},
  savePushSubscription: demoOnly,
  deletePushSubscription: async () => {},
  fileComplaint: demoOnly,
  myComplaints: async () => [],
  commissionStatement: demoOnly,
  allOrders: () => db.orders,
  allCooks: () => db.cooks,
  adminRiders: async () => [],
  adminComplaints: async () => [],
  updateComplaint: demoOnly,
  commissionOverview: async () => [],
  recordCommissionPayment: demoOnly,
  refreshCommissionHolds: async () => 0,
  resolvePayment: demoOnly,
  setBuyerSuspended: demoOnly,
  async applyAsCook(a) {
    const apps = JSON.parse(localStorage.getItem('ze.applications') ?? '[]')
    apps.push({ ...a, submittedAt: new Date().toISOString(), status: 'PENDING_APPROVAL' })
    localStorage.setItem('ze.applications', JSON.stringify(apps))
  },
  pendingCooks: async () => [],
  reviewCook: demoOnly,

  async setCourier(orderId, useRider) {
    const o = localRepo.order(orderId)
    if (!o) throw new RepoError('Order not found.')
    if (o.fulfilment !== 'DELIVERY') throw new RepoError("Pickup orders don't need a rider.")
    if (!['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status))
      throw new RepoError('You can only change who delivers before the food leaves your kitchen.')
    if (useRider) {
      if (o.paymentMethod !== 'CASH' && ['AWAITING_CONFIRMATION', 'CONFIRMED'].includes(o.paymentStatus))
        throw new RepoError('The buyer already paid you including the drop-off fee. Deliver it yourself.')
      o.courier = 'RIDER'
    } else {
      if (o.riderId) throw new RepoError('A rider has already taken this job. Ask them to release it first.')
      o.courier = 'COOK'
    }
    commit()
  },
  myRider: () => db.riders[0],
  ordersForRider: (riderId) => db.orders.filter((o) => o.riderId === riderId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  applyAsRider: async (a) => {
    const apps = JSON.parse(localStorage.getItem('ze.riderApplications') ?? '[]')
    apps.push({ ...a, submittedAt: new Date().toISOString(), status: 'PENDING_APPROVAL' })
    localStorage.setItem('ze.riderApplications', JSON.stringify(apps))
  },
  async riderSetOnline(online) {
    db.riders[0].isOnline = online
    commit()
  },
  async riderOpenJobs(): Promise<RiderJob[]> {
    const r = db.riders[0]
    if (!r.isOnline) return []
    return db.orders
      .filter((o) => o.campusId === r.campusId && o.courier === 'RIDER' && !o.riderId && ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status))
      .map((o) => ({
        orderId: o.id,
        code: o.code,
        cookName: o.cookName,
        pickupSpot: localRepo.cook(o.cookId)?.pickupSpot ?? '',
        dropSpotName: o.dropSpotName ?? '',
        deliveryFee: o.deliveryFee,
        itemCount: o.lines.reduce((s, l) => s + l.qty, 0),
        foodSubtotal: o.foodSubtotal,
        total: o.total,
        paymentMethod: o.paymentMethod,
        status: o.status,
        requestedAt: o.createdAt,
      }))
  },
  async riderAcceptJob(orderId) {
    const r = db.riders[0]
    if (!r.isOnline) throw new RepoError('Go online to take jobs.')
    const o = localRepo.order(orderId)
    if (!o || o.courier !== 'RIDER' || o.riderId || !['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status))
      throw new RepoError('Another rider already took this job.')
    if (db.orders.filter((x) => x.riderId === r.id && ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(x.status)).length >= 2)
      throw new RepoError('Finish your current deliveries first (max 2 at a time).')
    Object.assign(o, { riderId: r.id, riderName: r.displayName, riderPhone: DEMO_RIDER_PHONE, riderPayeeNumber: DEMO_RIDER_PHONE })
    commit()
  },
  async riderReleaseJob(orderId) {
    const o = localRepo.order(orderId)
    if (!o || o.riderId !== db.riders[0].id) throw new RepoError('Job not found.')
    if (!['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(o.status))
      throw new RepoError("You already collected the food. Deliver it, or mark it as couldn't deliver.")
    Object.assign(o, { riderId: null, riderName: null, riderPhone: null, riderPayeeNumber: null })
    commit()
  },
  pendingRiders: async () => [],
  reviewRider: demoOnly,

  async shareLocation(orderId, party, p) {
    const all = JSON.parse(localStorage.getItem(locKey(orderId)) ?? '{}')
    all[party] = p
    localStorage.setItem(locKey(orderId), JSON.stringify(all))
  },
  lastLocations: async (orderId) => JSON.parse(localStorage.getItem(locKey(orderId)) ?? '{}'),
  track(orderId, party, onPoint) {
    // Other tabs on this device (cook/rider tab ↔ buyer tab) talk over a BroadcastChannel.
    const ch = 'BroadcastChannel' in window ? new BroadcastChannel(`ze-track-${orderId}`) : null
    let lastReal = 0
    if (ch)
      ch.onmessage = (e: MessageEvent<{ from: LocationParty; p: LivePoint }>) => {
        if (e.data.from === party) return
        if (e.data.from === 'COURIER') lastReal = Date.now()
        onPoint(e.data.from, e.data.p)
      }
    // Nobody delivering on this device? Simulate the courier walking from the kitchen to the drop-off.
    const sim = party === 'COURIER' ? undefined : setInterval(() => {
      const o = localRepo.order(orderId)
      if (!o || o.status !== 'OUT_FOR_DELIVERY' || Date.now() - lastReal < 8000) return
      const p = simulatedCourier(o)
      if (p) onPoint('COURIER', p)
    }, 2000)
    return {
      send: (p) => ch?.postMessage({ from: party, p }),
      close: () => {
        clearInterval(sim)
        ch?.close()
      },
    }
  },

  resetDemo() {
    localStorage.removeItem(KEY)
    db = load()
    commit()
  },
}
