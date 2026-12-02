import type { Campus, CheckoutInput, Cook, DropSpot, MenuItem, Order, OrderStatus } from './types'

export class RepoError extends Error {}

export interface CookApplication {
  campusId: string
  kitchenName: string
  fullName: string
  phone: string
  isStudent: boolean
  studentNumber: string
  whatYouCook: string
  pickupSpot: string
  ecocash: string
  hygiene: boolean
  terms: boolean
}

export interface PendingCook {
  cook: Cook
  legalName: string
  phone: string
  studentNumber: string | null
  whatYouCook: string | null
  createdAt: string
}

export interface AuthInfo {
  userId: string | null
  email: string | null
  isAnonymous: boolean
  isAdmin: boolean
  error: string | null // e.g. anonymous sign-ins disabled in the Supabase dashboard
}

/**
 * The app talks to this interface only. Reads are synchronous from an in-memory cache
 * (re-rendered via useDbVersion); writes are async and go through server-side rules.
 * - LocalRepo: demo data in localStorage.
 * - SupabaseRepo: Postgres + RLS + RPCs, cache refreshed by realtime.
 */
export interface Repo {
  mode: 'demo' | 'live'
  ready: Promise<void>
  subscribe(listener: () => void): () => void
  version(): number

  auth(): AuthInfo
  campuses(): Campus[]
  dropSpots(campusId: string): DropSpot[]
  cooksForCampus(campusId: string): Cook[]
  cook(id: string): Cook | undefined
  menuFor(cookId: string): MenuItem[]
  allMenuForCampus(campusId: string): MenuItem[]
  order(id: string): Order | undefined
  /** Buyer's orders. Demo mode filters by the ids this device placed; live mode uses RLS. */
  myOrders(deviceOrderIds: string[]): Order[]
  ordersForCook(cookId: string): Order[]
  /** The kitchen owned by the signed-in user (live), or undefined. */
  myCook(): Cook | undefined
  isOpenNow(c: Cook): boolean
  rating(c: Cook): number | null

  placeOrder(input: CheckoutInput): Promise<Order>
  transition(orderId: string, to: OrderStatus, actor: 'BUYER' | 'COOK' | 'ADMIN', reason?: string): Promise<void>
  submitPaymentReference(orderId: string, ref: string): Promise<void>
  cookConfirmPayment(orderId: string, received: boolean): Promise<void>
  rateOrder(orderId: string, rating: number, review: string): Promise<void>
  updateMenuItem(id: string, patch: Partial<Pick<MenuItem, 'available' | 'platesLeft' | 'price'>>): Promise<void>
  setAcceptingOrders(cookId: string, accepting: boolean): Promise<void>
  joinWaitlist(campusId: string): Promise<void>

  // accounts (live mode)
  sendEmailCode(email: string): Promise<void>
  verifyEmailCode(email: string, code: string): Promise<void>
  signOut(): Promise<void>
  applyAsCook(a: CookApplication): Promise<void>
  pendingCooks(): Promise<PendingCook[]>
  reviewCook(cookId: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED', note: string, verified: boolean): Promise<void>

  resetDemo?(): void
}
