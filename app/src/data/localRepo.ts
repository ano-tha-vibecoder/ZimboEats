/**
 * DEMO REPOSITORY (localStorage). Used when no Supabase env vars are set.
 * Mirrors the Postgres RPC rules (supabase/migrations) so the prototype behaves like production:
 * price snapshots, idempotent checkout, plate reservation, transition table, pay-after-accept.
 * Changes sync across tabs via the `storage` event. Nothing here is a real payment confirmation.
 */
import { campuses as seedCampuses, cooks as seedCooks, dropSpots as seedSpots, menuItems as seedMenu } from './seed'
import type { CheckoutInput, Cook, MenuItem, Order, OrderLine, OrderStatus } from './types'
import { RepoError, type Repo } from './repoTypes'
import { canTransition } from '../lib/orderFlow'
import { fromCents, isWithinHours, newId, normaliseZwPhone, orderCode, roundMoney, toCents } from '../lib/format'

const KEY = 'ze.db.v2'

interface Db {
  cooks: Cook[]
  menu: MenuItem[]
  orders: Order[]
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Db
  } catch {
    /* corrupted storage: fall through to seed */
  }
  return { cooks: structuredClone(seedCooks), menu: structuredClone(seedMenu), orders: [] }
}

let db: Db = load()
let ver = 0
const listeners = new Set<() => void>()

function commit() {
  localStorage.setItem(KEY, JSON.stringify(db))
  ver++
  listeners.forEach((l) => l())
}

window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  db = load()
  ver++
  listeners.forEach((l) => l())
})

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
    }
    db.orders.push(order)
    commit()
    return order
  },

  async transition(orderId, to, actor, reason) {
    const o = localRepo.order(orderId)
    if (!o) throw new RepoError('Order not found.')
    if (!canTransition(o.status, to, actor)) throw new RepoError(`Can't move this order from ${o.status} to ${to}.`)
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

  async joinWaitlist() {
    /* demo: remembered in the session store only */
  },

  sendEmailCode: demoOnly,
  verifyEmailCode: demoOnly,
  signOut: async () => {},
  async applyAsCook(a) {
    const apps = JSON.parse(localStorage.getItem('ze.applications') ?? '[]')
    apps.push({ ...a, submittedAt: new Date().toISOString(), status: 'PENDING_APPROVAL' })
    localStorage.setItem('ze.applications', JSON.stringify(apps))
  },
  pendingCooks: async () => [],
  reviewCook: demoOnly,

  resetDemo() {
    localStorage.removeItem(KEY)
    db = load()
    commit()
  },
}
