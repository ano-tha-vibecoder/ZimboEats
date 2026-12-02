import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { repo, RepoError, useDbVersion } from '../../data/repo'
import type { Order } from '../../data/types'
import { money, prettyPhone, timeAgo, waLink } from '../../lib/format'
import { buyerStatusText, isActive, paymentLabel, paymentStatusLabel, timelineSteps } from '../../lib/orderFlow'
import { Button, EmptyState, Field, PageHeader, inputCls } from '../../components/ui'

export default function OrderTracking() {
  useDbVersion() // live: updates when the cook acts (other tab / realtime later)
  const { id = '' } = useParams()
  const order = repo.order(id)
  if (!order) return <EmptyState emoji="🧾" title="Order not found" />

  const cook = repo.cook(order.cookId)
  const { title, detail } = buyerStatusText(order)
  const steps = timelineSteps(order)
  const reached = new Set(order.history.map((h) => h.to))
  const failed = ['REJECTED', 'CANCELLED', 'DELIVERY_FAILED'].includes(order.status)

  return (
    <div className="pb-8">
      <PageHeader title={`Order ${order.code}`} back />

      <section className={`px-4 py-5 text-white ${failed ? 'bg-stone-700' : 'bg-brand-600'}`}>
        <p className="text-xs uppercase tracking-wide opacity-80">{order.cookName}</p>
        <h2 className="text-2xl font-extrabold">{title}</h2>
        <p className="mt-1 text-sm opacity-90">{detail}</p>
        {!failed && (
          <ol className="mt-4 flex items-center gap-1" aria-label="Order progress">
            {steps.map((st) => {
              const done = reached.has(st.status)
              return (
                <li key={st.status} className="flex flex-1 flex-col items-center gap-1">
                  <div className={`h-1.5 w-full rounded-full ${done ? 'bg-white' : 'bg-white/30'}`} />
                  <span className={`text-[10px] ${done ? 'font-semibold' : 'opacity-70'}`}>
                    {st.label}
                    <span className="sr-only">{done ? ' (done)' : ''}</span>
                  </span>
                </li>
              )
            })}
          </ol>
        )}
      </section>

      <PaymentPanel order={order} ecocash={cook?.ecocashNumber} innbucks={cook?.innbucksNumber} />

      <section className="mt-3 bg-white p-4 text-sm">
        <p className="text-xs font-semibold uppercase text-stone-500">{order.fulfilment === 'PICKUP' ? 'Collect from' : 'Dropping at'}</p>
        <p className="font-semibold">{order.dropSpotName}</p>
        {order.dropDetails && <p className="text-stone-600">{order.dropDetails}</p>}
        {cook && isActive(order) && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              className="rounded-xl bg-[#25D366] py-2.5 text-center font-semibold text-white"
              href={waLink(cook.whatsapp, `Hi ${cook.ownerFirstName}, it's about my Zimbo Eats order ${order.code}.`)}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp cook
            </a>
            <a className="rounded-xl py-2.5 text-center font-semibold ring-1 ring-stone-300" href={`tel:${cook.whatsapp}`}>
              Call cook
            </a>
          </div>
        )}
      </section>

      <section className="mt-3 bg-white p-4 text-sm">
        {order.lines.map((l) => (
          <p key={l.menuItemId} className="flex justify-between py-0.5">
            <span>
              {l.qty}× {l.emoji} {l.name}
            </span>
            <span>{money(l.unitPrice * l.qty)}</span>
          </p>
        ))}
        <p className="mt-2 flex justify-between border-t border-stone-200 pt-2 text-stone-600">
          <span>Drop-off fee</span>
          <span>{money(order.deliveryFee)}</span>
        </p>
        <p className="flex justify-between font-bold">
          <span>Total · {paymentLabel[order.paymentMethod]}</span>
          <span>{money(order.total)}</span>
        </p>
        <p className="mt-2 text-xs text-stone-500">Placed {timeAgo(order.createdAt)}</p>
      </section>

      {order.status === 'PENDING' && <CancelButton id={order.id} />}
      {order.status === 'DELIVERED' && <RateBox order={order} />}

      <p className="mt-6 text-center text-sm">
        <Link to="/" className="font-semibold text-brand-700">
          ← Back to food
        </Link>
      </p>
    </div>
  )
}

function PaymentPanel({ order, ecocash, innbucks }: { order: Order; ecocash?: string; innbucks?: string }) {
  const [ref, setRef] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const wallet = order.paymentMethod !== 'CASH'
  const number = order.paymentMethod === 'ECOCASH_DIRECT' ? ecocash : innbucks
  const canPayNow = wallet && order.paymentStatus === 'AWAITING_TRANSFER' && ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(order.status)
  const tone =
    order.paymentStatus === 'CONFIRMED' ? 'bg-brand-50 text-brand-800' : order.paymentStatus === 'DISPUTED' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'

  if (order.paymentStatus === 'VOID') return null
  return (
    <section className={`mx-4 mt-3 rounded-2xl p-4 text-sm ${tone}`}>
      <p className="font-semibold">💳 {paymentStatusLabel[order.paymentStatus]}</p>
      {wallet && order.status === 'PENDING' && <p className="mt-1">Don't send money yet. Wait for the cook to accept, so you never pay for an order that's declined.</p>}
      {canPayNow && number && (
        <div className="mt-2 space-y-2">
          <p>
            Send <b>{money(order.total)}</b> to <b>{prettyPhone(number)}</b> ({order.paymentMethod === 'ECOCASH_DIRECT' ? 'EcoCash' : 'InnBucks'}). Use reference{' '}
            <b>{order.code}</b> if your wallet asks for one.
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
      {order.paymentStatus === 'AWAITING_CONFIRMATION' && <p className="mt-1">Ref: {order.paymentReference}. The cook will confirm once it reflects.</p>}
    </section>
  )
}

function CancelButton({ id }: { id: string }) {
  const [sure, setSure] = useState(false)
  return (
    <div className="mx-4 mt-4">
      {sure ? (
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
          Cancel order
        </Button>
      )}
    </div>
  )
}

function RateBox({ order }: { order: Order }) {
  const [stars, setStars] = useState(0)
  const [text, setText] = useState('')
  if (order.rating)
    return <p className="mx-4 mt-4 rounded-2xl bg-white p-4 text-center text-sm">You rated this {'★'.repeat(order.rating)}. Thanks!</p>
  return (
    <section className="mx-4 mt-4 rounded-2xl bg-white p-4">
      <p className="font-semibold">How was it?</p>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={stars === n} aria-label={`${n} stars`} onClick={() => setStars(n)} className={`text-3xl ${n <= stars ? 'text-ember-500' : 'text-stone-300'}`}>
            ★
          </button>
        ))}
      </div>
      <textarea className={`${inputCls} mt-2`} rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Portion size, taste, on time? (optional)" />
      <Button className="mt-2" block disabled={!stars} onClick={() => repo.rateOrder(order.id, stars, text)}>
        Submit rating
      </Button>
    </section>
  )
}
