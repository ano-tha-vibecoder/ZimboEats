import type { Order, OrderStatus, PaymentMethod, PaymentStatus } from '../data/types'

/**
 * Allowed status transitions and who may perform them.
 * In production this table lives in Postgres and is enforced by an RPC; clients never write `status`.
 */
type Actor = 'BUYER' | 'COOK' | 'ADMIN'
const T: Record<OrderStatus, Partial<Record<OrderStatus, Actor[]>>> = {
  PENDING: { ACCEPTED: ['COOK'], REJECTED: ['COOK'], CANCELLED: ['BUYER', 'ADMIN'] },
  ACCEPTED: { PREPARING: ['COOK'], CANCELLED: ['ADMIN'] },
  PREPARING: { READY_FOR_PICKUP: ['COOK'], OUT_FOR_DELIVERY: ['COOK'], CANCELLED: ['ADMIN'] },
  READY_FOR_PICKUP: { DELIVERED: ['COOK'], OUT_FOR_DELIVERY: ['COOK'], CANCELLED: ['ADMIN'] },
  OUT_FOR_DELIVERY: { DELIVERED: ['COOK'], DELIVERY_FAILED: ['COOK'] },
  DELIVERED: {},
  DELIVERY_FAILED: {},
  REJECTED: {},
  CANCELLED: {},
}

export function canTransition(from: OrderStatus, to: OrderStatus, actor: Actor): boolean {
  return T[from][to]?.includes(actor) ?? false
}

/** The "next step" buttons a cook sees, in order. Pickup orders skip OUT_FOR_DELIVERY. */
export function cookNextSteps(o: Order): { to: OrderStatus; label: string; tone: 'primary' | 'danger' }[] {
  switch (o.status) {
    case 'PENDING':
      return [
        { to: 'ACCEPTED', label: 'Accept order', tone: 'primary' },
        { to: 'REJECTED', label: 'Reject', tone: 'danger' },
      ]
    case 'ACCEPTED':
      return [{ to: 'PREPARING', label: 'Start cooking', tone: 'primary' }]
    case 'PREPARING':
      return o.fulfilment === 'PICKUP'
        ? [{ to: 'READY_FOR_PICKUP', label: 'Ready for collection', tone: 'primary' }]
        : [{ to: 'OUT_FOR_DELIVERY', label: "I'm on my way", tone: 'primary' }]
    case 'READY_FOR_PICKUP':
      return [{ to: 'DELIVERED', label: 'Buyer collected', tone: 'primary' }]
    case 'OUT_FOR_DELIVERY':
      return [
        { to: 'DELIVERED', label: 'Delivered', tone: 'primary' },
        { to: 'DELIVERY_FAILED', label: "Couldn't deliver", tone: 'danger' },
      ]
    default:
      return []
  }
}

export const TERMINAL: OrderStatus[] = ['DELIVERED', 'DELIVERY_FAILED', 'REJECTED', 'CANCELLED']
export const isActive = (o: Order) => !TERMINAL.includes(o.status)

/** Plain-language status for the buyer (PRD C-15). */
export function buyerStatusText(o: Order): { title: string; detail: string } {
  const pickup = o.fulfilment === 'PICKUP'
  switch (o.status) {
    case 'PENDING':
      return { title: 'Waiting for the cook', detail: `${o.cookName} has your order and will confirm shortly.` }
    case 'ACCEPTED':
      return { title: 'Order confirmed', detail: 'The cook has accepted and will start cooking soon.' }
    case 'PREPARING':
      return { title: 'Cooking now', detail: 'Your food is being prepared.' }
    case 'READY_FOR_PICKUP':
      return { title: 'Ready for collection', detail: 'Head to the pickup spot and show your order code.' }
    case 'OUT_FOR_DELIVERY':
      return { title: 'On the way', detail: `Your food is heading to ${o.dropSpotName}. Keep your phone close.` }
    case 'DELIVERED':
      return { title: pickup ? 'Collected' : 'Delivered', detail: 'Enjoy your meal! Rate the cook to help other students.' }
    case 'DELIVERY_FAILED':
      return { title: "Couldn't deliver", detail: 'The cook could not reach you. Raise a problem if you were charged.' }
    case 'REJECTED':
      return { title: 'Order declined', detail: o.history.at(-1)?.reason ?? 'The cook could not take this order.' }
    case 'CANCELLED':
      return { title: 'Cancelled', detail: 'This order was cancelled.' }
  }
}

export const timelineSteps = (o: Order): { status: OrderStatus; label: string }[] => [
  { status: 'PENDING', label: 'Sent' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'PREPARING', label: 'Cooking' },
  o.fulfilment === 'PICKUP'
    ? { status: 'READY_FOR_PICKUP', label: 'Ready' }
    : { status: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { status: 'DELIVERED', label: o.fulfilment === 'PICKUP' ? 'Collected' : 'Delivered' },
]

export const paymentLabel: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  ECOCASH_DIRECT: 'EcoCash (to cook)',
  INNBUCKS_DIRECT: 'InnBucks (to cook)',
}

export const paymentStatusLabel: Record<PaymentStatus, string> = {
  CASH_DUE: 'Pay cash on handover',
  AWAITING_TRANSFER: 'Payment not sent yet',
  AWAITING_CONFIRMATION: 'Waiting for the cook to confirm your payment',
  CONFIRMED: 'Payment confirmed',
  DISPUTED: 'Payment disputed. Support will contact you',
  VOID: 'No payment due',
}

export const REJECT_REASONS = ['Sold out', 'Too busy right now', "Can't deliver to that spot", 'Closing soon', 'Other']
