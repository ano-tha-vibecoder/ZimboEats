import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { repo, RepoError, useDbVersion, type Complaint, type ComplaintCategory } from '../../data/repo'
import type { Order, OrderStatus } from '../../data/types'
import { money, prettyPhone, timeAgo, waLink } from '../../lib/format'
import { buyerStatusText, isActive, paymentLabel, paymentStatusLabel, paySplit, timelineSteps } from '../../lib/orderFlow'
import { BuyerLiveCard } from '../../components/LiveTracking'
import { linePhoto } from '../../lib/photos'
import { splitPin } from '../../lib/location'
import { FoodImage } from '../../components/FoodArt'
import { Icon, type IconName } from '../../components/Icon'
import { Badge, Button, EmptyState, Field, PageHeader, Row, inputCls } from '../../components/ui'
import { PushPrompt } from '../../components/PushPrompt'

const stepIcon: Partial<Record<OrderStatus, IconName>> = {
  PENDING: 'Send',
  ACCEPTED: 'TickSquare',
  PREPARING: 'TimeCircle',
  READY_FOR_PICKUP: 'Bag2',
  OUT_FOR_DELIVERY: 'Discovery',
  DELIVERED: 'Heart',
}

export default function OrderTracking() {
  useDbVersion() // live: updates when the cook acts
  const { id = '' } = useParams()
  const order = repo.order(id)
  if (!order) return <EmptyState icon="Paper" title="Order not found" />

  const { title, detail } = buyerStatusText(order)
  const steps = timelineSteps(order)
  const reached = new Set(order.history.map((h) => h.to))
  const failed = ['REJECTED', 'CANCELLED', 'DELIVERY_FAILED'].includes(order.status)
  const currentIdx = steps.reduce((acc, st, i) => (reached.has(st.status) ? i : acc), 0)

  return (
    <div>
      <PageHeader title={`Order ${order.code}`} subtitle={`Placed ${timeAgo(order.createdAt)}`} back />

      <div className="container-app mt-3 lg:mt-6 lg:grid lg:grid-cols-[1fr_380px] lg:items-start lg:gap-8">
        <div className="space-y-4">
          {/* Status hero */}
          <section className={`relative overflow-hidden rounded-[2rem] p-6 text-white ${failed ? 'bg-gradient-to-br from-stone-600 to-stone-800' : 'bg-gradient-to-br from-brand-600 to-brand-900'}`}>
            <div className="absolute -top-10 -right-10 size-40 rounded-full bg-white/10" />
            <div className="relative flex items-start gap-4">
              <span className={`grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15 ${failed ? '' : isActive(order) ? 'animate-pulse-ring' : ''}`}>
                <Icon name={failed ? 'Danger' : stepIcon[steps[currentIdx].status] ?? 'Send'} set="bold" size={28} />
              </span>
              <div>
                <p className="text-xs font-semibold tracking-wider uppercase opacity-75">{order.cookName}</p>
                <h2 className="text-2xl leading-tight font-extrabold">{title}</h2>
                <p className="mt-1 text-sm opacity-85">{detail}</p>
              </div>
            </div>

            {!failed && (
              <ol className="relative mt-6 grid gap-1" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0,1fr))` }} aria-label="Order progress">
                {steps.map((st, i) => {
                  const done = reached.has(st.status)
                  const current = i === currentIdx && isActive(order)
                  return (
                    <li key={st.status} className="flex flex-col items-center gap-2 text-center">
                      <div className="flex w-full items-center">
                        <div className={`h-1 flex-1 rounded-full ${i === 0 ? 'opacity-0' : done ? 'bg-white' : 'bg-white/25'}`} />
                        <span
                          className={`grid size-9 shrink-0 place-items-center rounded-full transition ${
                            done ? 'bg-white text-brand-700' : 'bg-white/15 text-white/60'
                          } ${current ? 'animate-pulse-ring' : ''}`}
                        >
                          <Icon name={stepIcon[st.status] ?? 'TickSquare'} set={done ? 'bold' : 'light'} size={16} />
                        </span>
                        <div className={`h-1 flex-1 rounded-full ${i === steps.length - 1 ? 'opacity-0' : reached.has(steps[i + 1]?.status) ? 'bg-white' : 'bg-white/25'}`} />
                      </div>
                      <span className={`text-[10px] leading-tight sm:text-xs ${done ? 'font-bold' : 'opacity-60'}`}>
                        {st.label}
                        <span className="sr-only">{done ? ' (done)' : ''}</span>
                      </span>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>

          <BuyerLiveCard order={order} />

          <PaymentPanel order={order} />

          {/* Where */}
          <section className="card p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ember-50 text-ember-600">
                <Icon name="Location" set="bold" size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-wider text-muted uppercase">{order.fulfilment === 'PICKUP' ? 'Collect from' : 'Dropping at'}</p>
                <p className="font-extrabold">{order.dropSpotName}</p>
                {splitPin(order.dropDetails).text && <p className="text-sm text-muted">{splitPin(order.dropDetails).text}</p>}
                {splitPin(order.dropDetails).link && (
                  <a href={splitPin(order.dropDetails).link!} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm font-bold text-brand-700">
                    <Icon name="Location" set="bold" size={14} /> Your pinned location
                  </a>
                )}
              </div>
            </div>
            {order.cookPhone && isActive(order) && order.fulfilment === 'DELIVERY' && order.courier !== 'RIDER' && (
              <a
                href={waLink(order.cookPhone, `Hi, it's me for Zimbo Eats order ${order.code}. I'm sharing my live location so you can find me.`)}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-sky-700"
              >
                <Icon name="Discovery" set="bold" size={14} /> No signal in the app? Share live location on WhatsApp instead
              </a>
            )}
            {order.cookPhone && isActive(order) && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <a
                  className="flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] py-3 text-sm font-bold text-white transition hover:brightness-95"
                  href={waLink(order.cookPhone, `Hi, it's about my Zimbo Eats order ${order.code}.`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="Chat" set="bold" size={18} /> WhatsApp
                </a>
                <a className="flex items-center justify-center gap-2 rounded-2xl bg-white py-3 text-sm font-bold ring-1 ring-stone-200 hover:bg-stone-50" href={`tel:${order.cookPhone}`}>
                  <Icon name="Call" set="bold" size={18} /> Call cook
                </a>
              </div>
            )}
          </section>

          {isActive(order) && <PushPrompt compact title="Get alerts for this order" body="We'll tell you when it's accepted and on the way, even if you close the app." />}
          {order.status === 'PENDING' && <CancelButton id={order.id} />}
          {order.status === 'DELIVERED' && <RateBox order={order} />}
          {repo.mode === 'live' && order.status !== 'PENDING' && <ProblemBox order={order} />}
        </div>

        <aside className="mt-4 lg:sticky lg:top-24 lg:mt-0">
          <section className="card p-5">
            <p className="mb-3 font-extrabold">Your order</p>
            <ul className="space-y-3">
              {order.lines.map((l) => (
                <li key={l.menuItemId} className="flex items-center gap-3 text-sm">
                  <FoodImage photo={linePhoto(l.name, l.menuItemId)} alt="" tag={false} className="size-11 shrink-0" rounded="rounded-xl" />
                  <span className="min-w-0 flex-1 truncate">
                    <b>{l.qty}×</b> {l.name}
                  </span>
                  <span className="font-bold tabular-nums">{money(l.unitPrice * l.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="my-3 h-px bg-stone-100" />
            <Row label={order.courier === 'RIDER' ? `Drop-off fee · to ${order.riderName ?? 'rider'}` : 'Drop-off fee'} value={money(order.deliveryFee)} muted />
            <Row label={`Total · ${paymentLabel[order.paymentMethod]}`} value={money(order.total)} strong />
          </section>
          <Link to="/" className="mt-4 flex items-center justify-center gap-2 py-3 text-sm font-bold text-brand-700">
            <Icon name="ArrowLeft" size={18} /> Back to food
          </Link>
        </aside>
      </div>
    </div>
  )
}

function PaymentPanel({ order }: { order: Order }) {
  const [ref, setRef] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const wallet = order.paymentMethod !== 'CASH'
  const number = order.payeeNumber
  const split = paySplit(order)
  const riderFee = split.rider > 0 && isActive(order)
  const canPayNow = wallet && order.paymentStatus === 'AWAITING_TRANSFER' && ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(order.status)
  const tone =
    order.paymentStatus === 'CONFIRMED'
      ? 'bg-brand-50 text-brand-900 ring-brand-100'
      : order.paymentStatus === 'DISPUTED'
        ? 'bg-red-50 text-red-900 ring-red-100'
        : 'bg-amber-50 text-amber-950 ring-amber-100'

  if (order.paymentStatus === 'VOID') return null
  return (
    <section className={`rounded-3xl p-5 text-sm ring-1 ${tone}`}>
      <p className="flex items-center gap-2 font-extrabold">
        <Icon name={order.paymentStatus === 'CONFIRMED' ? 'ShieldDone' : 'Wallet'} set="bold" size={20} />
        {paymentStatusLabel[order.paymentStatus]}
      </p>
      {wallet && order.status === 'PENDING' && <p className="mt-2">Don't send money yet. Wait for the cook to accept, so you never pay for an order that's declined.</p>}
      {canPayNow && number && (
        <div className="mt-3 space-y-3">
          <p>
            Send <b>{money(split.cook)}</b> to <b>{prettyPhone(number)}</b> ({order.paymentMethod === 'ECOCASH_DIRECT' ? 'EcoCash' : 'InnBucks'}). Use reference <b>{order.code}</b> if your wallet asks
            for one.
          </p>
          <Field label="Transaction reference from your SMS" error={err}>
            <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. MP241202.1234.A56789" />
          </Field>
          <Button
            block
            onClick={async () => {
              try {
                await repo.submitPaymentReference(order.id, ref)
                setErr(null)
              } catch (e) {
                setErr(e instanceof RepoError ? e.message : 'Try again')
              }
            }}
          >
            I've sent the money
          </Button>
        </div>
      )}
      {order.paymentStatus === 'AWAITING_CONFIRMATION' && <p className="mt-2">Ref: {order.paymentReference}. The cook will confirm once it reflects.</p>}
      {riderFee && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-white/70 p-3">
          <Icon name="Discovery" set="bold" size={18} className="mt-0.5 shrink-0" />
          <span>
            {wallet ? (
              <>
                Pay the <b>{money(split.rider)}</b> drop-off fee to <b>{order.riderName ?? 'your rider'}</b> when they arrive, in cash
                {order.riderPayeeNumber ? <> or EcoCash to {prettyPhone(order.riderPayeeNumber)}</> : null}. The rider keeps the whole fee.
              </>
            ) : (
              <>
                Pay <b>{order.riderName ?? 'your rider'}</b> <b>{money(order.total)}</b> cash on handover: {money(split.cook)} for the food and {money(split.rider)} drop-off fee.
              </>
            )}
          </span>
        </p>
      )}
    </section>
  )
}

function CancelButton({ id }: { id: string }) {
  const [sure, setSure] = useState(false)
  return sure ? (
    <div className="grid grid-cols-2 gap-2">
      <Button tone="secondary" onClick={() => setSure(false)}>
        Keep order
      </Button>
      <Button tone="danger" onClick={() => repo.transition(id, 'CANCELLED', 'BUYER', 'Cancelled by buyer before acceptance')}>
        Yes, cancel
      </Button>
    </div>
  ) : (
    <Button tone="danger" block onClick={() => setSure(true)}>
      <Icon name="CloseSquare" size={18} /> Cancel order
    </Button>
  )
}

function RateBox({ order }: { order: Order }) {
  const [stars, setStars] = useState(0)
  const [text, setText] = useState('')
  if (order.rating)
    return (
      <p className="flex items-center justify-center gap-2 card p-5 text-sm font-semibold">
        You rated this
        <span className="flex text-amber-400">
          {Array.from({ length: order.rating }, (_, i) => (
            <Icon key={i} name="Star" set="bold" size={16} />
          ))}
        </span>
        Thanks!
      </p>
    )
  return (
    <section className="card p-5">
      <p className="font-extrabold">How was it?</p>
      <div className="mt-3 flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={stars === n}
            aria-label={`${n} stars`}
            onClick={() => setStars(n)}
            className={`transition active:scale-90 ${n <= stars ? 'scale-110 text-amber-400' : 'text-stone-300'}`}
          >
            <Icon name="Star" set={n <= stars ? 'bold' : 'light'} size={34} />
          </button>
        ))}
      </div>
      <textarea className={`${inputCls} mt-3`} rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Portion size, taste, on time? (optional)" />
      <Button className="mt-3" block disabled={!stars} onClick={() => repo.rateOrder(order.id, stars, text)}>
        Submit rating
      </Button>
    </section>
  )
}

const problemLabels: Record<ComplaintCategory, string> = {
  LATE: 'It came very late',
  NOT_DELIVERED: 'It never arrived',
  WRONG_ITEM: 'Wrong or missing food',
  QUALITY: 'Food quality / hygiene',
  PAYMENT: 'Payment problem',
  OTHER: 'Something else',
}
const complaintStatus: Record<Complaint['status'], { label: string; tone: 'amber' | 'blue' | 'green' | 'stone' }> = {
  OPEN: { label: 'Received', tone: 'amber' },
  IN_PROGRESS: { label: 'Looking into it', tone: 'blue' },
  RESOLVED: { label: 'Resolved', tone: 'green' },
  REJECTED: { label: 'Closed', tone: 'stone' },
}

/** Report a problem to Zimbo Eats (not the cook). Admins answer in the admin screen; the reply shows here. */
function ProblemBox({ order }: { order: Order }) {
  const [list, setList] = useState<Complaint[] | null>(null)
  const [open, setOpen] = useState(false)
  const [cat, setCat] = useState<ComplaintCategory>('LATE')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => void repo.myComplaints(order.id).then(setList, () => setList([])), [order.id])
  useEffect(load, [load])
  if (list === null) return null
  const hasOpen = list.some((c) => c.status === 'OPEN' || c.status === 'IN_PROGRESS')

  return (
    <section className="card p-5 text-sm">
      {list.map((c) => (
        <div key={c.id} className="mb-3 rounded-2xl bg-stone-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">{problemLabels[c.category]}</p>
            <Badge tone={complaintStatus[c.status].tone}>{complaintStatus[c.status].label}</Badge>
          </div>
          <p className="mt-1 text-stone-700">{c.description}</p>
          {c.adminResponse && (
            <p className="mt-2 rounded-xl bg-white p-2 ring-1 ring-stone-200">
              <b>Zimbo Eats:</b> {c.adminResponse}
            </p>
          )}
        </div>
      ))}
      {!hasOpen &&
        (!open ? (
          <button className="flex items-center gap-2 font-bold text-stone-600" onClick={() => setOpen(true)}>
            <Icon name="Danger" size={18} /> Report a problem with this order
          </button>
        ) : (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setErr(null)
              try {
                await repo.fileComplaint(order.id, cat, text)
                setOpen(false)
                setText('')
                load()
              } catch (e2) {
                setErr(e2 instanceof RepoError ? e2.message : "Couldn't send. Try again.")
              } finally {
                setBusy(false)
              }
            }}
          >
            <p className="font-extrabold">What went wrong?</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(problemLabels) as ComplaintCategory[]).map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={cat === k}
                  onClick={() => setCat(k)}
                  className={`rounded-xl p-2 text-left text-xs font-bold ${cat === k ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-stone-50 ring-1 ring-stone-200'}`}
                >
                  {problemLabels[k]}
                </button>
              ))}
            </div>
            <textarea className={inputCls} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell us what happened. Zimbo Eats will read this, not just the cook." />
            {err && <p className="text-red-700">{err}</p>}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" tone="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || text.trim().length < 5}>
                {busy ? 'Sending…' : 'Send report'}
              </Button>
            </div>
          </form>
        ))}
    </section>
  )
}
