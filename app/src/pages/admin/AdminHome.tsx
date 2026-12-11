import { useCallback, useEffect, useState } from 'react'
import {
  repo,
  RepoError,
  useDbVersion,
  type AdminRider,
  type CommissionMethod,
  type CommissionRow,
  type Complaint,
  type ComplaintStatus,
  type PendingCook,
  type PendingRider,
} from '../../data/repo'
import type { Order, OrderStatus } from '../../data/types'
import { money, prettyPhone, timeAgo } from '../../lib/format'
import { paymentLabel } from '../../lib/orderFlow'
import { EmailSignIn } from '../../components/EmailSignIn'
import { PushPrompt } from '../../components/PushPrompt'
import { Badge, Button, EmptyState, PageHeader, inputCls } from '../../components/ui'

type Tab = 'approvals' | 'orders' | 'fees' | 'problems' | 'people'
const TABS: [Tab, string][] = [
  ['orders', 'Orders'],
  ['approvals', 'Approvals'],
  ['problems', 'Problems'],
  ['fees', 'Fees'],
  ['people', 'People'],
]

const errText = (e: unknown) => (e instanceof RepoError ? e.message : 'Something went wrong')

/** Admin (A-02+): approvals, live orders, fee collection, complaints, suspensions. Every action is checked and audit-logged server-side. */
export default function AdminHome() {
  useDbVersion()
  const auth = repo.auth()
  const [tab, setTab] = useState<Tab>('orders')

  if (repo.mode === 'demo')
    return (
      <Shell>
        <EmptyState icon="ShieldDone" title="Admin needs the live backend" />
      </Shell>
    )
  if (auth.isAnonymous)
    return (
      <Shell>
        <div className="p-4">
          <EmailSignIn intro="Admin sign-in" />
        </div>
      </Shell>
    )
  if (!auth.isAdmin)
    return (
      <Shell>
        <EmptyState icon="Danger" title="Not an admin">
          Signed in as {auth.email}.
        </EmptyState>
      </Shell>
    )

  return (
    <Shell>
      <nav className="sticky top-0 z-10 flex gap-1 overflow-x-auto border-b border-black/5 bg-white/90 px-2 text-sm font-bold backdrop-blur-xl">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`shrink-0 px-3 py-3 ${tab === k ? 'border-b-2 border-brand-600 text-brand-700' : 'text-stone-500'}`}>
            {label}
          </button>
        ))}
      </nav>
      <div className="p-3">
        <PushPrompt compact title="Get admin alerts" body="We'll alert you when an order sits unaccepted for 5 minutes." />
      </div>
      {tab === 'approvals' && <Approvals />}
      {tab === 'orders' && <Orders />}
      {tab === 'fees' && <Fees />}
      {tab === 'problems' && <Problems />}
      {tab === 'people' && <People />}
    </Shell>
  )
}

function Approvals() {
  const [pending, setPending] = useState<PendingCook[] | null>(null)
  const [riders, setRiders] = useState<PendingRider[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => {
    repo.pendingCooks().then(setPending, (e) => setErr(errText(e)))
    repo.pendingRiders().then(setRiders, (e) => setErr(errText(e)))
  }, [])
  useEffect(load, [load])
  return (
    <>
      <h2 className="px-4 pt-2 text-sm font-bold uppercase tracking-wide text-stone-500">Cook applications</h2>
      {err && <p className="px-4 text-sm text-red-700">{err}</p>}
      {pending === null ? (
        <p className="p-4 text-sm text-stone-500">Loading…</p>
      ) : pending.length === 0 ? (
        <EmptyState icon="TickSquare" title="No pending applications" />
      ) : (
        <ul className="space-y-3 p-3">
          {pending.map((p) => (
            <Application key={p.cook.id} p={p} onDone={load} />
          ))}
        </ul>
      )}

      <h2 className="px-4 pt-6 text-sm font-bold uppercase tracking-wide text-stone-500">Rider applications</h2>
      {riders === null ? (
        <p className="p-4 text-sm text-stone-500">Loading…</p>
      ) : riders.length === 0 ? (
        <EmptyState icon="TickSquare" title="No pending riders" />
      ) : (
        <ul className="space-y-3 p-3">
          {riders.map((p) => (
            <RiderApplication key={p.rider.id} p={p} onDone={load} />
          ))}
        </ul>
      )}
    </>
  )
}

/** A reason box + buttons. Each button runs an action with the typed reason; errors show inline. */
function ReasonActions({ placeholder, actions, onDone }: { placeholder: string; actions: { label: string; tone?: 'danger' | 'secondary' | 'primary'; run: (reason: string) => Promise<unknown> }[]; onDone?: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="space-y-2">
      <input className={inputCls} placeholder={placeholder} value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button
            key={a.label}
            size="sm"
            tone={a.tone ?? 'secondary'}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setErr(null)
              try {
                await a.run(reason)
                setReason('')
                onDone?.()
              } catch (e) {
                setErr(errText(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            {a.label}
          </Button>
        ))}
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </div>
  )
}

const ACTIVE: OrderStatus[] = ['PENDING', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY']
const statusTone = (o: Order) =>
  o.status === 'DELIVERED' ? 'green' : ['REJECTED', 'CANCELLED', 'DELIVERY_FAILED'].includes(o.status) ? 'stone' : o.status === 'PENDING' ? 'amber' : 'blue'
const isStuck = (o: Order) => o.status === 'PENDING' && Date.now() - new Date(o.createdAt).getTime() > 5 * 60_000
const payProblem = (o: Order) => o.paymentStatus === 'DISPUTED' || (o.paymentStatus === 'AWAITING_CONFIRMATION' && Date.now() - new Date(o.createdAt).getTime() > 60 * 60_000)

function Orders() {
  useDbVersion()
  const [filter, setFilter] = useState<'attention' | 'active' | 'all'>('attention')
  const all = repo.allOrders()
  const lists = {
    attention: all.filter((o) => isStuck(o) || payProblem(o)),
    active: all.filter((o) => ACTIVE.includes(o.status)),
    all,
  }
  const list = lists[filter]
  return (
    <div className="px-3 pb-8">
      <div className="mb-3 flex gap-2 text-sm">
        {(
          [
            ['attention', `Needs attention (${lists.attention.length})`],
            ['active', `Active (${lists.active.length})`],
            ['all', 'Latest 200'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 font-bold ${filter === k ? 'bg-ink text-white' : 'bg-white ring-1 ring-stone-200'}`}>
            {l}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <EmptyState icon="TickSquare" title={filter === 'attention' ? 'Nothing needs you right now' : 'No orders'} />
      ) : (
        <ul className="space-y-2">
          {list.map((o) => (
            <AdminOrder key={o.id} o={o} />
          ))}
        </ul>
      )}
    </div>
  )
}

function AdminOrder({ o }: { o: Order }) {
  const [open, setOpen] = useState(false)
  const canCancel = ACTIVE.includes(o.status)
  const canDeliver = o.status === 'READY_FOR_PICKUP' || o.status === 'OUT_FOR_DELIVERY'
  return (
    <li className="rounded-2xl bg-white p-3 text-sm ring-1 ring-stone-200">
      <button className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpen(!open)}>
        <span className="min-w-0">
          <span className="font-extrabold">{o.code}</span> · {o.cookName}
          <span className="block text-xs text-stone-500">
            {timeAgo(o.createdAt)} · {o.buyerName} · {money(o.total)} {paymentLabel[o.paymentMethod]}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Badge tone={statusTone(o)}>{o.status.replace(/_/g, ' ').toLowerCase()}</Badge>
          {isStuck(o) && <Badge tone="red">not accepted</Badge>}
          {o.paymentStatus === 'DISPUTED' && <Badge tone="red">payment disputed</Badge>}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3 border-t border-stone-100 pt-3">
          <dl className="grid grid-cols-3 gap-x-2 gap-y-1">
            <dt className="text-stone-500">Buyer</dt>
            <dd className="col-span-2">
              {o.buyerName} · <a className="font-bold text-brand-700" href={`tel:${o.buyerPhone}`}>{prettyPhone(o.buyerPhone)}</a>
            </dd>
            <dt className="text-stone-500">Cook</dt>
            <dd className="col-span-2">
              {o.cookName} · <a className="font-bold text-brand-700" href={`tel:${o.cookPhone}`}>{o.cookPhone ? prettyPhone(o.cookPhone) : '—'}</a>
            </dd>
            {o.riderName && (
              <>
                <dt className="text-stone-500">Rider</dt>
                <dd className="col-span-2">
                  {o.riderName} {o.riderPhone && <a className="font-bold text-brand-700" href={`tel:${o.riderPhone}`}>{prettyPhone(o.riderPhone)}</a>}
                </dd>
              </>
            )}
            <dt className="text-stone-500">Where</dt>
            <dd className="col-span-2">
              {o.fulfilment === 'PICKUP' ? 'Pickup' : o.dropSpotName} {o.dropDetails && `· ${o.dropDetails.split('\n')[0]}`}
            </dd>
            <dt className="text-stone-500">Payment</dt>
            <dd className="col-span-2">
              {o.paymentStatus.replace(/_/g, ' ').toLowerCase()}
              {o.paymentReference && ` · ref ${o.paymentReference}`}
            </dd>
            <dt className="text-stone-500">Food</dt>
            <dd className="col-span-2">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</dd>
          </dl>
          {(canCancel || canDeliver) && (
            <ReasonActions
              placeholder="Reason (required, the buyer and cook can see it)"
              actions={[
                ...(canDeliver ? [{ label: 'Mark delivered', run: (r: string) => repo.transition(o.id, 'DELIVERED', 'ADMIN', r) }] : []),
                ...(o.status === 'OUT_FOR_DELIVERY' ? [{ label: 'Delivery failed', run: (r: string) => repo.transition(o.id, 'DELIVERY_FAILED', 'ADMIN', r) }] : []),
                ...(canCancel ? [{ label: 'Cancel order', tone: 'danger' as const, run: (r: string) => repo.transition(o.id, 'CANCELLED', 'ADMIN', r) }] : []),
              ]}
            />
          )}
          {(o.paymentStatus === 'DISPUTED' || o.paymentStatus === 'AWAITING_CONFIRMATION') && (
            <ReasonActions
              placeholder="What did you check? (e.g. saw the EcoCash SMS)"
              actions={[
                { label: 'Cook was paid', tone: 'primary', run: (r) => repo.resolvePayment(o.id, 'CONFIRMED', r) },
                { label: 'Not paid / refunded', run: (r) => repo.resolvePayment(o.id, 'VOID', r) },
              ]}
            />
          )}
          {o.buyerId && (
            <details>
              <summary className="cursor-pointer text-xs font-bold text-stone-500">Suspend or reinstate this buyer</summary>
              <div className="mt-2">
                <ReasonActions
                  placeholder="Reason (required)"
                  actions={[
                    { label: 'Suspend buyer', tone: 'danger', run: (r) => repo.setBuyerSuspended(o.buyerId!, true, r) },
                    { label: 'Reinstate', run: (r) => repo.setBuyerSuspended(o.buyerId!, false, r) },
                  ]}
                />
              </div>
            </details>
          )}
        </div>
      )}
    </li>
  )
}

const METHODS: CommissionMethod[] = ['ECOCASH', 'INNBUCKS', 'CASH', 'BANK', 'WAIVER']

function Fees() {
  const [rows, setRows] = useState<CommissionRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const load = useCallback(() => void repo.commissionOverview().then(setRows, (e) => setErr(errText(e))), [])
  useEffect(load, [load])
  const totalDue = rows?.reduce((s, r) => s + r.dueNow, 0) ?? 0
  return (
    <div className="space-y-3 px-3 pb-8">
      <div className="flex items-center justify-between rounded-2xl bg-white p-4 text-sm ring-1 ring-stone-200">
        <span>
          Due now across kitchens: <b>{money(totalDue)}</b>
        </span>
        <Button
          size="sm"
          tone="secondary"
          onClick={async () => {
            setNote(null)
            try {
              const n = await repo.refreshCommissionHolds()
              setNote(`${n} kitchen(s) paused for overdue fees.`)
              load()
            } catch (e) {
              setErr(errText(e))
            }
          }}
        >
          Re-check pauses
        </Button>
      </div>
      <p className="text-xs text-stone-500">
        Weeks run Mon–Sun; each week is due the Thursday after. Kitchens pause automatically when the oldest unpaid week is over 14 days late (checked daily). Set the
        payment number cooks see with: <code>update platform_settings set value = &apos;&quot;EcoCash 07… (Zimbo Eats)&quot;&apos; where key = &apos;commission_pay_to&apos;;</code>
      </p>
      {note && <p className="text-sm text-brand-700">{note}</p>}
      {err && <p className="text-sm text-red-700">{err}</p>}
      {rows === null ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : rows.length === 0 ? (
        <EmptyState icon="Wallet" title="No kitchens yet" />
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <FeeRow key={r.cookId} r={r} onDone={load} />
          ))}
        </ul>
      )}
    </div>
  )
}

function FeeRow({ r, onDone }: { r: CommissionRow; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<CommissionMethod>('ECOCASH')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <li className="rounded-2xl bg-white p-3 text-sm ring-1 ring-stone-200">
      <button className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpen(!open)}>
        <span>
          <b>{r.displayName}</b>
          <span className="block text-xs text-stone-500">
            Balance {money(r.balance)} · paid {money(r.paid)} of {money(r.owed)}
            {r.upheldComplaints > 0 && ` · ${r.upheldComplaints} upheld complaint${r.upheldComplaints > 1 ? 's' : ''}`}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-extrabold">{money(r.dueNow)} due</span>
          {r.onHold ? <Badge tone="red">paused</Badge> : r.daysOverdue > 0 ? <Badge tone="amber">{r.daysOverdue}d late</Badge> : null}
          {r.status === 'SUSPENDED' && <Badge tone="stone">suspended</Badge>}
        </span>
      </button>
      {open && (
        <form
          className="mt-3 space-y-2 border-t border-stone-100 pt-3"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setErr(null)
            try {
              await repo.recordCommissionPayment(r.cookId, Number(amount), method, ref, '')
              setAmount('')
              setRef('')
              setOpen(false)
              onDone()
            } catch (e2) {
              setErr(errText(e2))
            } finally {
              setBusy(false)
            }
          }}
        >
          <p className="font-bold">Record a payment</p>
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} inputMode="decimal" placeholder={`Amount (e.g. ${r.dueNow.toFixed(2)})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as CommissionMethod)}>
              {METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
          <input className={inputCls} placeholder={method === 'WAIVER' ? 'Reason for waiving (optional)' : 'Transaction reference (required)'} value={ref} onChange={(e) => setRef(e.target.value)} />
          <Button type="submit" size="sm" disabled={busy || !(Number(amount) > 0)}>
            {busy ? 'Saving…' : 'Save payment'}
          </Button>
          {err && <p className="text-red-700">{err}</p>}
        </form>
      )}
    </li>
  )
}

const complaintLabel: Record<Complaint['category'], string> = {
  LATE: 'Late',
  NOT_DELIVERED: 'Never arrived',
  WRONG_ITEM: 'Wrong / missing food',
  QUALITY: 'Quality / hygiene',
  PAYMENT: 'Payment',
  OTHER: 'Other',
}

function Problems() {
  const [list, setList] = useState<Complaint[] | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => void repo.adminComplaints().then(setList, (e) => setErr(errText(e))), [])
  useEffect(load, [load])
  const shown = (list ?? []).filter((c) => showAll || c.status === 'OPEN' || c.status === 'IN_PROGRESS')
  return (
    <div className="space-y-2 px-3 pb-8">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-brand-600" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show closed
      </label>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {list === null ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : shown.length === 0 ? (
        <EmptyState icon="TickSquare" title="No open problems" />
      ) : (
        <ul className="space-y-2">
          {shown.map((c) => (
            <li key={c.id} className="space-y-2 rounded-2xl bg-white p-3 text-sm ring-1 ring-stone-200">
              <div className="flex items-start justify-between gap-2">
                <p>
                  <b>{complaintLabel[c.category]}</b> · {c.orderCode} · {c.cookName}
                  <span className="block text-xs text-stone-500">
                    {timeAgo(c.createdAt)} · {c.buyerName} {c.buyerPhone && <a className="font-bold text-brand-700" href={`tel:${c.buyerPhone}`}>{prettyPhone(c.buyerPhone)}</a>}
                  </span>
                </p>
                <Badge tone={c.status === 'RESOLVED' ? 'green' : c.status === 'REJECTED' ? 'stone' : 'amber'}>{c.status.replace('_', ' ').toLowerCase()}</Badge>
              </div>
              <p className="rounded-xl bg-stone-50 p-2">{c.description}</p>
              {c.adminResponse && (
                <p className="text-stone-600">
                  <b>Reply:</b> {c.adminResponse}
                </p>
              )}
              {(c.status === 'OPEN' || c.status === 'IN_PROGRESS') && (
                <ReasonActions
                  placeholder="Reply to the buyer"
                  onDone={load}
                  actions={(
                    [
                      ['IN_PROGRESS', 'Looking into it', 'secondary'],
                      ['RESOLVED', 'Upheld (counts against cook)', 'primary'],
                      ['REJECTED', 'Not upheld', 'secondary'],
                    ] as [ComplaintStatus, string, 'primary' | 'secondary'][]
                  ).map(([st, label, tone]) => ({ label, tone, run: (r: string) => repo.updateComplaint(c.id, st, r) }))}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function People() {
  useDbVersion()
  const [riders, setRiders] = useState<AdminRider[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => void repo.adminRiders().then(setRiders, (e) => setErr(errText(e))), [])
  useEffect(load, [load])
  const cooks = repo.allCooks().filter((c) => c.status === 'APPROVED' || c.status === 'SUSPENDED')
  return (
    <div className="space-y-2 px-3 pb-8">
      <h2 className="pt-1 text-sm font-bold uppercase tracking-wide text-stone-500">Kitchens</h2>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <ul className="space-y-2">
        {cooks.map((c) => (
          <li key={c.id} className="rounded-2xl bg-white p-3 text-sm ring-1 ring-stone-200">
            <details>
              <summary className="flex cursor-pointer items-center justify-between gap-2">
                <b>{c.displayName}</b>
                <span className="flex gap-1">
                  {c.commissionHold && <Badge tone="red">fee pause</Badge>}
                  <Badge tone={c.status === 'APPROVED' ? 'green' : 'stone'}>{c.status.toLowerCase()}</Badge>
                </span>
              </summary>
              <div className="mt-2">
                <ReasonActions
                  placeholder="Reason (required to suspend)"
                  actions={
                    c.status === 'APPROVED'
                      ? [{ label: 'Suspend kitchen', tone: 'danger', run: (r) => repo.reviewCook(c.id, 'SUSPENDED', r, c.isVerified) }]
                      : [{ label: 'Reinstate kitchen', tone: 'primary', run: (r) => repo.reviewCook(c.id, 'APPROVED', r, c.isVerified) }]
                  }
                />
              </div>
            </details>
          </li>
        ))}
      </ul>
      <h2 className="pt-4 text-sm font-bold uppercase tracking-wide text-stone-500">Riders</h2>
      {riders === null ? (
        <p className="text-sm text-stone-500">Loading…</p>
      ) : (
        <ul className="space-y-2">
          {riders.map(({ rider: r, legalName, phone }) => (
            <li key={r.id} className="rounded-2xl bg-white p-3 text-sm ring-1 ring-stone-200">
              <details>
                <summary className="flex cursor-pointer items-center justify-between gap-2">
                  <span>
                    <b>{r.displayName}</b> <span className="text-xs text-stone-500">{legalName} · {phone ? prettyPhone(phone) : ''}</span>
                  </span>
                  <span className="flex gap-1">
                    {r.isOnline && <Badge tone="green">online</Badge>}
                    <Badge tone={r.status === 'APPROVED' ? 'green' : 'stone'}>{r.status.toLowerCase()}</Badge>
                  </span>
                </summary>
                <div className="mt-2">
                  <ReasonActions
                    placeholder="Reason (required to suspend)"
                    onDone={load}
                    actions={
                      r.status === 'APPROVED'
                        ? [{ label: 'Suspend rider', tone: 'danger', run: (why) => repo.reviewRider(r.id, 'SUSPENDED', why, r.isVerified) }]
                        : [{ label: 'Reinstate rider', tone: 'primary', run: (why) => repo.reviewRider(r.id, 'APPROVED', why, r.isVerified) }]
                    }
                  />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const vehicle = { FOOT: 'On foot', BICYCLE: 'Bicycle', MOTORBIKE: 'Motorbike' } as const

function RiderApplication({ p, onDone }: { p: PendingRider; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [verified, setVerified] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const decide = async (status: 'APPROVED' | 'REJECTED') => {
    setBusy(true)
    setErr(null)
    try {
      await repo.reviewRider(p.rider.id, status, note, status === 'APPROVED' && verified)
      onDone()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-bold">{p.rider.displayName}</p>
          <p className="text-xs text-stone-500">
            Applied {timeAgo(p.createdAt)} · {p.rider.campusId.toUpperCase()} · {vehicle[p.rider.vehicle]}
          </p>
        </div>
        {p.rider.isStudent && <Badge tone="blue">Student</Badge>}
      </div>
      <dl className="grid grid-cols-3 gap-x-2 gap-y-1 text-sm">
        <dt className="text-stone-500">Name</dt>
        <dd className="col-span-2">{p.legalName}</dd>
        <dt className="text-stone-500">Phone</dt>
        <dd className="col-span-2">{p.phone ? prettyPhone(p.phone) : '—'}</dd>
        {p.studentNumber && (
          <>
            <dt className="text-stone-500">Student no.</dt>
            <dd className="col-span-2">{p.studentNumber}</dd>
          </>
        )}
      </dl>
      <input className={inputCls} placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-brand-600" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
        ID / student card checked
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button tone="danger" disabled={busy} onClick={() => decide('REJECTED')}>
          Reject
        </Button>
        <Button disabled={busy} onClick={() => decide('APPROVED')}>
          Approve
        </Button>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </li>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-3xl bg-canvas">
      <PageHeader title="Zimbo Eats admin" back />
      {children}
    </div>
  )
}

function Application({ p, onDone }: { p: PendingCook; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [verified, setVerified] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const decide = async (status: 'APPROVED' | 'REJECTED') => {
    setBusy(true)
    setErr(null)
    try {
      await repo.reviewCook(p.cook.id, status, note, status === 'APPROVED' && verified)
      onDone()
    } catch (e) {
      setErr(e instanceof RepoError ? e.message : 'Failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <div className="flex items-start justify-between">
        <div>
          <p className="font-bold">{p.cook.displayName}</p>
          <p className="text-xs text-stone-500">Applied {timeAgo(p.createdAt)} · {p.cook.campusId.toUpperCase()}</p>
        </div>
        {p.cook.isStudent && <Badge tone="blue">Student</Badge>}
      </div>
      <dl className="grid grid-cols-3 gap-x-2 gap-y-1 text-sm">
        <dt className="text-stone-500">Name</dt>
        <dd className="col-span-2">{p.legalName}</dd>
        <dt className="text-stone-500">Phone</dt>
        <dd className="col-span-2">{p.phone ? prettyPhone(p.phone) : '—'}</dd>
        {p.studentNumber && (
          <>
            <dt className="text-stone-500">Student no.</dt>
            <dd className="col-span-2">{p.studentNumber}</dd>
          </>
        )}
        <dt className="text-stone-500">Cooks</dt>
        <dd className="col-span-2">{p.whatYouCook || '—'}</dd>
        <dt className="text-stone-500">Pickup</dt>
        <dd className="col-span-2">{p.cook.pickupSpot || '—'}</dd>
      </dl>
      <input className={inputCls} placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-brand-600" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
        ID / student card checked (shows ✓ Verified)
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button tone="danger" disabled={busy} onClick={() => decide('REJECTED')}>
          Reject
        </Button>
        <Button disabled={busy} onClick={() => decide('APPROVED')}>
          Approve
        </Button>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
    </li>
  )
}
