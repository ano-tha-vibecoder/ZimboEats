/**
 * DEMO REPOSITORY (localStorage).
 * Enforces the same business rules the Supabase RPCs will: price snapshots, idempotent checkout,
 * plate-count stock, single-cook orders, and the status transition table.
 * Changes propagate across browser tabs via the `storage` event, so a buyer tab and a cook tab stay in sync.
 * Swap for a SupabaseRepo in Stage 4b. Nothing here is a real payment confirmation.
 */
import { useSyncExternalStore } from 'react'
import { cooks as seedCooks, dropSpots, menuItems as seedMenu } from './seed'
import type { CheckoutInput, Cook, MenuItem, Order, OrderLine, OrderStatus } from './types'
import { canTransition } from '../lib/orderFlow'
import { newId, normaliseZwPhone, orderCode, roundMoney, toCents, fromCents, isWithinHours } from '../lib/format'

const KEY = 'ze.db.v1'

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
let version = 0
const listeners = new Set<() => void>()

function commit() {
  localStorage.setItem(KEY, JSON.stringify(db))
  version++
  listeners.forEach((l) => l())
}

window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return
  db = load()
  version++
  listeners.forEach((l) => l())
})

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Re-render when the DB changes. Use with plain repo reads in the component body. */
export function useDbVersion() {
  return useSyncExternalStore(subscribe, () => version)
}

export class RepoError extends Error {}

// ---------- reads ----------
export const repo = {
  cooksForCampus: (campusId: string) =>
    db.cooks.filter((c) => c.campusId === campusId && c.status === 'APPROVED'),
  cook: (id: string) => db.cooks.find((c) => c.id === id),
  menuFor: (cookId: string) => db.menu.filter((m) => m.cookId === cookId),
  allMenuForCampus: (campusId: string) => {
    const ids = new Set(repo.cooksForCampus(campusId).map((c) => c.id))
    return db.menu.filter((m) => ids.has(m.cookId))
  },
  order: (id: string) => db.orders.find((o) => o.id === id),
  ordersByIds: (ids: string[]) =>
    db.orders.filter((o) => ids.includes(o.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  ordersForCook: (cookId: string) =>
    db.orders.filter((o) => o.cookId === cookId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),

  isOpenNow: (c: Cook) => c.acceptingOrders && isWithinHours(c.servesFrom, c.servesUntil),
  rating: (c: Cook) => (c.ratingCount ? c.ratingSum / c.ratingCount : null),

  // ---------- writes (would be Postgres RPCs) ----------
  async placeOrder(input: CheckoutInput): Promise<Order> {
    const dupe = db.orders.find((o) => o.idempotencyKey === input.idempotencyKey)
    if (dupe) return dupe // double-tap / retry safe (PRD C-12)

    const cook = repo.cook(input.cookId)
    if (!cook || cook.status !== 'APPROVED') throw new RepoError('This cook is not available.')
    if (!repo.isOpenNow(cook)) throw new RepoError(`${cook.displayName} is not taking orders right now.`)
    if (!cook.paymentMethods.includes(input.paymentMethod)) throw new RepoError('Payment method not accepted by this cook.')
    const phone = normaliseZwPhone(input.buyerPhone)
    if (!phone) throw new RepoError('Enter a valid Zimbabwe mobile number, e.g. 077 123 4567.')
    if (!input.buyerName.trim()) throw new RepoError('Enter your name so the cook knows who to look for.')
    if (!input.lines.length) throw new RepoError('Your cart is empty.')

    let deliveryFee = 0
    let dropSpotName: string | null = null
    if (input.fulfilment === 'DELIVERY') {
      const opt = cook.delivery.find((d) => d.dropSpotId === input.dropSpotId)
      if (!opt) throw new RepoError("This cook doesn't deliver to that spot.")
      deliveryFee = opt.fee
      dropSpotName = dropSpots.find((s) => s.id === input.dropSpotId)?.name ?? null
    } else if (!cook.allowsPickup) {
      throw new RepoError('This cook only delivers.')
    }

    // Validate against LIVE menu, then snapshot (PRD C-08, M-06).
    const lines: OrderLine[] = input.lines.map((l) => {
      const item = db.menu.find((m) => m.id === l.menuItemId && m.cookId === cook.id)
      if (!item || !item.available) throw new RepoError(`${item?.name ?? 'An item'} is no longer available.`)
      if (l.qty < 1 || !Number.isInteger(l.qty)) throw new RepoError('Invalid quantity.')
      if (item.platesLeft !== null && item.platesLeft < l.qty)
        throw new RepoError(`Only ${item.platesLeft} plate(s) of ${item.name} left.`)
      return { menuItemId: item.id, name: item.name, emoji: item.emoji, unitPrice: item.price, qty: l.qty }
    })

    const subtotalCents = lines.reduce((s, l) => s + toCents(l.unitPrice) * l.qty, 0)
    const foodSubtotal = fromCents(subtotalCents)
    const total = fromCents(subtotalCents + toCents(deliveryFee))
    const commissionAmount = roundMoney(foodSubtotal * cook.commissionRate)

    // Reserve plates (released again on reject/cancel).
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
      total,
      commissionRate: cook.commissionRate,
      commissionAmount,
      currency: 'USD',
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentMethod === 'CASH' ? 'CASH_DUE' : 'AWAITING_TRANSFER',
      paymentReference: null,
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

  async transition(orderId: string, to: OrderStatus, actor: 'BUYER' | 'COOK' | 'ADMIN', reason?: string) {
    const o = repo.order(orderId)
    if (!o) throw new RepoError('Order not found.')
    if (!canTransition(o.status, to, actor)) throw new RepoError(`Can't move order from ${o.status} to ${to}.`)
    if ((to === 'REJECTED' || to === 'DELIVERY_FAILED') && !reason) throw new RepoError('A reason is required.')

    if (to === 'REJECTED' || to === 'CANCELLED') {
      for (const l of o.lines) {
        const item = db.menu.find((m) => m.id === l.menuItemId)
        if (item && item.platesLeft !== null) item.platesLeft += l.qty
      }
      o.paymentStatus = o.paymentStatus === 'CONFIRMED' ? 'DISPUTED' : 'VOID' // a confirmed wallet payment needs a refund
    }
    if (to === 'DELIVERED' && o.paymentMethod === 'CASH') o.paymentStatus = 'CONFIRMED' // cash collected on handover (M-10)

    o.history.push({ from: o.status, to, at: new Date().toISOString(), by: actor, reason })
    o.status = to
    commit()
  },

  /** Buyer says "I've sent the money". This is NOT a confirmation; the cook must confirm receipt. */
  async submitPaymentReference(orderId: string, ref: string) {
    const o = repo.order(orderId)
    if (!o || o.paymentMethod === 'CASH') throw new RepoError('Not a wallet order.')
    if (!['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(o.status))
      throw new RepoError('Pay only after the cook accepts your order.')
    if (ref.trim().length < 4) throw new RepoError('Enter the transaction reference from your SMS.')
    o.paymentReference = ref.trim()
    o.paymentStatus = 'AWAITING_CONFIRMATION'
    commit()
  },

  async cookConfirmPayment(orderId: string, received: boolean) {
    const o = repo.order(orderId)
    if (!o) throw new RepoError('Order not found.')
    o.paymentStatus = received ? 'CONFIRMED' : 'DISPUTED'
    commit()
  },

  async rateOrder(orderId: string, rating: number, review: string) {
    const o = repo.order(orderId)
    if (!o || o.status !== 'DELIVERED') throw new RepoError('You can rate delivered orders only.')
    if (o.rating) throw new RepoError('Already rated.')
    if (rating < 1 || rating > 5) throw new RepoError('Rating must be 1–5.')
    o.rating = rating
    o.review = review.trim() || null
    const cook = repo.cook(o.cookId)!
    cook.ratingSum += rating
    cook.ratingCount += 1
    commit()
  },

  async updateMenuItem(id: string, patch: Partial<Pick<MenuItem, 'available' | 'platesLeft' | 'price'>>) {
    const m = db.menu.find((x) => x.id === id)
    if (!m) throw new RepoError('Item not found.')
    if (patch.price !== undefined && (patch.price <= 0 || patch.price > 100)) throw new RepoError('Price looks wrong.')
    Object.assign(m, patch)
    commit()
  },

  async setAcceptingOrders(cookId: string, accepting: boolean) {
    const c = repo.cook(cookId)
    if (!c) throw new RepoError('Cook not found.')
    c.acceptingOrders = accepting
    commit()
  },

  resetDemo() {
    localStorage.removeItem(KEY)
    db = load()
    commit()
  },
}
