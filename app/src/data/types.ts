// Domain model for Zimbo Eats (campus-first pivot).
// Mirrors the planned Supabase schema so the LocalRepo can be swapped for a SupabaseRepo.

export type Currency = 'USD'

export interface Campus {
  id: string
  shortName: string // e.g. "CUT"
  name: string // e.g. "Chinhoyi University of Technology"
  town: string
  isLive: boolean // false = "coming soon" (waitlist)
}

/** A named drop-off / pickup point: hostel block, gate, library, off-campus suburb. */
export interface DropSpot {
  id: string
  campusId: string
  name: string
  kind: 'ON_CAMPUS' | 'OFF_CAMPUS'
  lat?: number | null // surveyed pin (D-24); demo positions come from lib/geo when missing
  lng?: number | null
}

export type PaymentMethod = 'CASH' | 'ECOCASH_DIRECT' | 'INNBUCKS_DIRECT'

export interface CookDeliveryOption {
  dropSpotId: string
  fee: number // USD, charged to buyer, belongs to cook
  etaMinutes: number
}

export interface Cook {
  id: string
  campusId: string
  displayName: string // kitchen name, e.g. "Mai Tino's Kitchen"
  ownerFirstName: string
  bio: string
  emoji: string // low-data cover art until photos are uploaded
  isStudent: boolean
  isVerified: boolean // student ID / national ID checked by admin
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'
  acceptingOrders: boolean // the cook's "I'm cooking now" switch
  servesFrom: string // "11:30"
  servesUntil: string // "20:00"
  pickupSpot: string // where buyers collect, free-text landmark
  allowsPickup: boolean
  delivery: CookDeliveryOption[]
  paymentMethods: PaymentMethod[]
  // DEMO MODE ONLY: in live mode these live in cook_private and reach buyers via order snapshots.
  ecocashNumber?: string
  innbucksNumber?: string
  whatsapp?: string
  ratingSum: number
  ratingCount: number
  tags: string[]
  commissionRate: number // 0.10 default; founding-cook override possible
  coverUrl?: string | null // the cook's own kitchen/food photo (uploaded)
  commissionHold?: boolean // paused automatically: Zimbo Eats fee more than 14 days overdue
}

export interface MenuItem {
  id: string
  cookId: string
  name: string
  description: string
  price: number
  emoji: string
  category: 'Meals' | 'Fast food' | 'Snacks' | 'Drinks' | 'Baked'
  available: boolean
  platesLeft: number | null // null = unlimited; home cooks batch-cook so this is usually set
  photoUrl?: string | null // the cook's own photo of this dish (uploaded); otherwise a labelled sample is shown
}

export type OrderStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY_FOR_PICKUP'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED' // also used for "collected" on pickup orders
  | 'DELIVERY_FAILED'
  | 'REJECTED'
  | 'CANCELLED'

export type PaymentStatus =
  | 'CASH_DUE' // cash on delivery / collection, not yet collected
  | 'AWAITING_TRANSFER' // direct wallet: buyer has not submitted a reference yet
  | 'AWAITING_CONFIRMATION' // buyer says paid; cook must confirm receipt
  | 'CONFIRMED' // cook confirmed money received (or cash collected)
  | 'DISPUTED'
  | 'VOID'

export interface OrderLine {
  menuItemId: string
  name: string
  emoji: string
  unitPrice: number // snapshotted at order time
  qty: number
}

export interface StatusEvent {
  from: OrderStatus | null
  to: OrderStatus
  at: string // ISO
  by: 'BUYER' | 'COOK' | 'RIDER' | 'ADMIN' | 'SYSTEM'
  reason?: string
}

export interface Order {
  id: string
  buyerId?: string // live mode only (admins use it to suspend a buyer)
  code: string // short human code, e.g. ZE-4K7P
  idempotencyKey: string
  campusId: string
  cookId: string
  cookName: string
  cookPhone: string // snapshot at order time (WhatsApp/call the cook)
  buyerName: string
  buyerPhone: string
  fulfilment: 'DELIVERY' | 'PICKUP'
  dropSpotId: string | null
  dropSpotName: string | null
  dropDetails: string // room number, block, "wearing a red hoodie"
  notes: string
  lines: OrderLine[]
  foodSubtotal: number
  deliveryFee: number
  total: number
  commissionRate: number
  commissionAmount: number
  currency: Currency
  paymentMethod: PaymentMethod
  paymentStatus: PaymentStatus
  paymentReference: string | null
  payeeNumber: string | null // wallet number revealed only after the cook accepts
  status: OrderStatus
  history: StatusEvent[]
  createdAt: string
  rating: number | null
  review: string | null
  /** Who carries a delivery order: the cook, or a rider who took the job. null until accepted / for pickup. */
  courier: 'COOK' | 'RIDER' | null
  riderId: string | null
  riderName: string | null // snapshot when a rider takes the job
  riderPhone: string | null
  riderPayeeNumber: string | null // rider's EcoCash for the drop-off fee (optional)
}

/** A delivery partner. Riders keep the full drop-off fee, paid to them directly by the buyer. */
export interface Rider {
  id: string
  campusId: string
  displayName: string
  vehicle: 'FOOT' | 'BICYCLE' | 'MOTORBIKE'
  isStudent: boolean
  isVerified: boolean
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'
  isOnline: boolean
}

/** What an online rider sees on the job board. No buyer name, phone or room until they take it. */
export interface RiderJob {
  orderId: string
  code: string
  cookName: string
  pickupSpot: string
  dropSpotName: string
  deliveryFee: number
  itemCount: number
  foodSubtotal: number
  total: number
  paymentMethod: PaymentMethod
  status: OrderStatus
  requestedAt: string | null
}

export type LocationParty = 'BUYER' | 'COURIER'

export interface LivePoint {
  lat: number
  lng: number
  accuracy: number | null
  heading: number | null
  speed: number | null // m/s
  at: string // ISO time the device took the reading
}

export interface CheckoutInput {
  idempotencyKey: string
  cookId: string
  lines: { menuItemId: string; qty: number }[]
  buyerName: string
  buyerPhone: string
  fulfilment: 'DELIVERY' | 'PICKUP'
  dropSpotId: string | null
  dropDetails: string
  notes: string
  paymentMethod: PaymentMethod
}
