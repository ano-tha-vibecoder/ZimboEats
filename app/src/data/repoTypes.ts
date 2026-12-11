import type { Campus, CheckoutInput, Cook, DropSpot, LivePoint, LocationParty, MenuItem, Order, OrderStatus, Rider, RiderJob } from './types'
import type { Actor } from '../lib/orderFlow'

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

export interface RiderApplication {
  campusId: string
  displayName: string
  fullName: string
  phone: string
  vehicle: Rider['vehicle']
  isStudent: boolean
  studentNumber: string
  ecocash: string
  terms: boolean
}

export interface PendingRider {
  rider: Rider
  legalName: string
  phone: string
  studentNumber: string | null
  createdAt: string
}

/** A live tracking connection for one order. Close it when the screen unmounts. */
export interface TrackingLink {
  /** Send a point to everyone watching (fast, not stored). */
  send(p: LivePoint): void
  close(): void
}

export interface AuthInfo {
  userId: string | null
  email: string | null
  /** True until the person signs in with their email (live mode). Browsing works without an account. */
  isAnonymous: boolean
  isAdmin: boolean
  error: string | null
}

export type ComplaintCategory = 'WRONG_ITEM' | 'LATE' | 'NOT_DELIVERED' | 'QUALITY' | 'PAYMENT' | 'OTHER'
export type ComplaintStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED'
export interface Complaint {
  id: string
  orderId: string
  orderCode?: string
  cookId?: string
  cookName?: string
  buyerName?: string
  buyerPhone?: string
  category: ComplaintCategory
  description: string
  status: ComplaintStatus
  adminResponse: string | null
  createdAt: string
  resolvedAt: string | null
}

export interface CommissionWeek {
  weekStart: string // Monday, YYYY-MM-DD
  orders: number
  food: number
  commission: number
}
export interface CommissionStatement {
  owed: number // all-time fees on delivered orders
  paid: number
  balance: number // owed - paid (includes the week in progress)
  dueNow: number // unpaid fees for weeks that have ended
  oldestUnpaidWeek: string | null
  dueDate: string | null // Thursday after the oldest unpaid week
  daysOverdue: number
  graceDays: number
  onHold: boolean
  payTo: string | null // how to pay Zimbo Eats (platform setting)
  weeks: CommissionWeek[]
  payments: { amount: number; method: string; reference: string | null; receivedAt: string }[]
}
export interface CommissionRow {
  cookId: string
  displayName: string
  campusId: string
  status: Cook['status']
  owed: number
  paid: number
  balance: number
  dueNow: number
  daysOverdue: number
  onHold: boolean
  upheldComplaints: number
}
export type CommissionMethod = 'ECOCASH' | 'INNBUCKS' | 'CASH' | 'BANK' | 'WAIVER'

export interface AdminRider {
  rider: Rider
  legalName: string
  phone: string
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
  transition(orderId: string, to: OrderStatus, actor: Actor, reason?: string): Promise<void>
  submitPaymentReference(orderId: string, ref: string): Promise<void>
  cookConfirmPayment(orderId: string, received: boolean): Promise<void>
  rateOrder(orderId: string, rating: number, review: string): Promise<void>
  updateMenuItem(id: string, patch: Partial<Pick<MenuItem, 'available' | 'platesLeft' | 'price'>>): Promise<void>
  setAcceptingOrders(cookId: string, accepting: boolean): Promise<void>
  /** Cook: set (compressed image) or remove (null) the photo of one dish. */
  setDishPhoto(menuItemId: string, photo: Blob | null): Promise<void>
  /** Cook: set or remove the kitchen cover photo. */
  setCoverPhoto(cookId: string, photo: Blob | null): Promise<void>
  joinWaitlist(campusId: string): Promise<void>

  // accounts (live mode): everyone signs in with an emailed code
  /** Name + phone saved from the buyer's last order (live mode), to prefill checkout on a new phone. */
  profile(): { fullName: string | null; phone: string | null } | null
  sendEmailCode(email: string, captchaToken?: string): Promise<void>
  verifyEmailCode(email: string, code: string, captchaToken?: string): Promise<void>
  signOut(): Promise<void>

  // push notifications (live mode)
  savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }): Promise<void>
  deletePushSubscription(endpoint: string): Promise<void>

  // problems with an order
  fileComplaint(orderId: string, category: ComplaintCategory, description: string): Promise<void>
  myComplaints(orderId: string): Promise<Complaint[]>

  // Zimbo Eats fee (commission) statement for a kitchen (owner or admin)
  commissionStatement(cookId: string): Promise<CommissionStatement>

  // admin (live mode; every action is checked and audit-logged server-side)
  allOrders(): Order[]
  allCooks(): Cook[]
  adminRiders(): Promise<AdminRider[]>
  adminComplaints(): Promise<Complaint[]>
  updateComplaint(id: string, status: ComplaintStatus, response: string): Promise<void>
  commissionOverview(): Promise<CommissionRow[]>
  recordCommissionPayment(cookId: string, amount: number, method: CommissionMethod, reference: string, note: string): Promise<void>
  refreshCommissionHolds(): Promise<number>
  resolvePayment(orderId: string, outcome: 'CONFIRMED' | 'VOID', note: string): Promise<void>
  setBuyerSuspended(userId: string, suspended: boolean, note: string): Promise<void>
  applyAsCook(a: CookApplication): Promise<void>
  pendingCooks(): Promise<PendingCook[]>
  reviewCook(cookId: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED', note: string, verified: boolean): Promise<void>

  // delivery: cook chooses who carries it; riders take jobs
  /** Cook: true = post the job to riders, false = deliver it myself. */
  setCourier(orderId: string, useRider: boolean): Promise<void>
  /** The rider profile of the signed-in user (live) or the demo rider. */
  myRider(): Rider | undefined
  /** Jobs the current rider holds or held (newest first). */
  ordersForRider(riderId: string): Order[]
  applyAsRider(a: RiderApplication): Promise<void>
  riderSetOnline(online: boolean): Promise<void>
  riderOpenJobs(): Promise<RiderJob[]>
  riderAcceptJob(orderId: string): Promise<void>
  riderReleaseJob(orderId: string, reason: string): Promise<void>
  pendingRiders(): Promise<PendingRider[]>
  reviewRider(riderId: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED', note: string, verified: boolean): Promise<void>

  // live tracking
  /** Store the latest point (throttled server-side) so late joiners see it. */
  shareLocation(orderId: string, party: LocationParty, p: LivePoint): Promise<void>
  /** Latest stored points for an order. */
  lastLocations(orderId: string): Promise<Partial<Record<LocationParty, LivePoint>>>
  /** Join the order's live channel as `party` (sender) and hear the other parties. */
  track(orderId: string, party: LocationParty | null, onPoint: (from: LocationParty, p: LivePoint) => void): TrackingLink

  resetDemo?(): void
}
