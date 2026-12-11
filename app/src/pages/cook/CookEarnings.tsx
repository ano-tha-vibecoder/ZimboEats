import { useEffect, useState } from 'react'
import { repo, useDbVersion, type CommissionStatement } from '../../data/repo'
import { useActiveCook } from './useActiveCook'
import { fromCents, money, toCents } from '../../lib/format'
import { CookSwitcher } from './CookOrders'

/** Transparent earnings: what you made, and the 10% Zimbo Eats fee (earned on DELIVERED orders only). */
export default function CookEarnings() {
  useDbVersion()
  const { cook, gate } = useActiveCook()
  if (!cook) return <div className="flex-1">{gate}</div>
  const delivered = repo.ordersForCook(cook.id).filter((o) => o.status === 'DELIVERED')

  const sum = (f: (o: (typeof delivered)[number]) => number) => fromCents(delivered.reduce((s, o) => s + toCents(f(o)), 0))
  const food = sum((o) => o.foodSubtotal)
  const fees = sum((o) => (o.courier === 'RIDER' ? 0 : o.deliveryFee)) // rider orders: the rider keeps the fee
  const commission = sum((o) => o.commissionAmount)
  // At launch every payment goes straight to the cook (cash or direct wallet), so all commission is owed to us.
  const owed = commission

  return (
    <div className="flex-1">
      <header className="flex items-center justify-between bg-ink px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 text-white sm:px-6 lg:rounded-b-[2rem] lg:px-8 lg:pt-8">
        <div>
          <p className="text-xs text-stone-300">Earnings · all time</p>
          <p className="text-xl font-extrabold tracking-tight">{cook.displayName}</p>
        </div>
        <CookSwitcher />
      </header>
      <section className="m-3 rounded-3xl bg-white p-6 shadow-soft ring-1 ring-black/5 sm:m-6 lg:m-8 lg:max-w-2xl">
        <p className="text-sm text-stone-600">You keep</p>
        <p className="text-4xl font-extrabold tracking-tight text-brand-700">{money(fromCents(toCents(food) + toCents(fees) - toCents(commission)))}</p>
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Completed orders</dt>
            <dd>{delivered.length}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Food sales</dt>
            <dd>{money(food)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Drop-off fees you delivered (100% yours)</dt>
            <dd>{money(fees)}</dd>
          </div>
          <div className="flex justify-between text-stone-600">
            <dt>Zimbo Eats fee ({Math.round(cook.commissionRate * 100)}% of food only)</dt>
            <dd>−{money(commission)}</dd>
          </div>
        </dl>
      </section>
      {repo.mode === 'live' ? (
        <Statement cookId={cook.id} version={delivered.length} />
      ) : (
        <section className="mx-3 rounded-3xl bg-amber-50 p-5 text-sm ring-1 ring-amber-200 sm:mx-6 lg:mx-8 lg:max-w-2xl">
          <p className="font-semibold">Owed to Zimbo Eats: {money(owed)}</p>
          <p className="mt-1 text-stone-700">Buyers pay you directly (cash or wallet), so you settle the fee with Zimbo Eats weekly.</p>
        </section>
      )}
    </div>
  )
}

// Statement dates are calendar dates (YYYY-MM-DD, campus time). Handle them in UTC so no timezone shifts a day.
const day = (ymd: string) => new Date(ymd + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const addDays = (ymd: string, n: number) => {
  const d = new Date(ymd + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Weekly statement (D-03): weeks run Mon–Sun, each week's fee is due the following Thursday. */
function Statement({ cookId, version }: { cookId: string; version: number }) {
  const [st, setSt] = useState<CommissionStatement | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    repo.commissionStatement(cookId).then(setSt, () => setErr(true))
  }, [cookId, version])
  if (err) return <p className="mx-3 text-sm text-red-700 sm:mx-6 lg:mx-8">Couldn't load your statement. Check your connection.</p>
  if (!st) return null
  const overdue = st.daysOverdue > 0
  return (
    <div className="mx-3 space-y-3 pb-8 sm:mx-6 lg:mx-8 lg:max-w-2xl">
      <section className={`rounded-3xl p-5 text-sm ring-1 ${st.onHold ? 'bg-red-50 ring-red-200' : overdue ? 'bg-amber-50 ring-amber-200' : 'bg-white ring-black/5'}`}>
        <p className="text-stone-600">Zimbo Eats fee due now</p>
        <p className="text-3xl font-extrabold tracking-tight">{money(st.dueNow)}</p>
        {st.dueDate && st.dueNow > 0 && (
          <p className="mt-1 font-semibold">
            {overdue ? `${st.daysOverdue} day${st.daysOverdue === 1 ? '' : 's'} overdue (was due ${day(st.dueDate)})` : `Due ${day(st.dueDate)}`}
          </p>
        )}
        {st.balance > st.dueNow && <p className="mt-1 text-stone-600">Plus {money(st.balance - st.dueNow)} from this week so far (due next Thursday).</p>}
        {st.onHold ? (
          <p className="mt-2 font-semibold text-red-700">Your kitchen is paused because the fee is more than {st.graceDays} days overdue. Pay now and we'll switch you back on.</p>
        ) : (
          overdue && <p className="mt-2 text-stone-700">Your kitchen pauses automatically if it gets more than {st.graceDays} days overdue.</p>
        )}
        <p className="mt-3 rounded-2xl bg-white/70 p-3 ring-1 ring-black/5">
          <b>How to pay:</b> {st.payTo ?? 'Ask Zimbo Eats support for the payment number.'} Use your kitchen name as the reference. We record it within a day.
        </p>
      </section>

      <section className="rounded-3xl bg-white p-5 text-sm shadow-soft ring-1 ring-black/5">
        <p className="mb-2 font-extrabold">Weekly statements</p>
        {st.weeks.length === 0 ? (
          <p className="text-muted">No completed orders yet.</p>
        ) : (
          <table className="w-full text-left tabular-nums">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-1 font-semibold">Week</th>
                <th className="py-1 text-right font-semibold">Orders</th>
                <th className="py-1 text-right font-semibold">Food</th>
                <th className="py-1 text-right font-semibold">Fee</th>
              </tr>
            </thead>
            <tbody>
              {st.weeks.map((w) => (
                <tr key={w.weekStart} className="border-t border-stone-100">
                  <td className="py-1.5">
                    {day(w.weekStart)} – {day(addDays(w.weekStart, 6))}
                  </td>
                  <td className="py-1.5 text-right">{w.orders}</td>
                  <td className="py-1.5 text-right">{money(w.food)}</td>
                  <td className="py-1.5 text-right font-bold">{money(w.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-3 flex justify-between border-t border-stone-100 pt-2">
          <span>Total fees · paid so far</span>
          <span className="font-bold">
            {money(st.owed)} · {money(st.paid)}
          </span>
        </p>
      </section>

      {st.payments.length > 0 && (
        <section className="rounded-3xl bg-white p-5 text-sm shadow-soft ring-1 ring-black/5">
          <p className="mb-2 font-extrabold">Payments received</p>
          <ul className="space-y-1">
            {st.payments.map((p, i) => (
              <li key={i} className="flex justify-between">
                <span>
                  {new Date(p.receivedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {p.method === 'WAIVER' ? 'Waived' : p.method}
                  {p.reference ? ` · ${p.reference}` : ''}
                </span>
                <span className="font-bold">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
