import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { fromCents, money, toCents } from '../../lib/format'
import { CookSwitcher } from './CookOrders'

/** Transparent earnings: what you made, and the 10% Zimbo Eats fee (earned on DELIVERED orders only). */
export default function CookEarnings() {
  useDbVersion()
  const { demoCookId } = useSession()
  const cook = repo.cook(demoCookId)
  const delivered = cook ? repo.ordersForCook(cook.id).filter((o) => o.status === 'DELIVERED') : []

  const sum = (f: (o: (typeof delivered)[number]) => number) => fromCents(delivered.reduce((s, o) => s + toCents(f(o)), 0))
  const food = sum((o) => o.foodSubtotal)
  const fees = sum((o) => o.deliveryFee)
  const commission = sum((o) => o.commissionAmount)
  // At launch every payment goes straight to the cook (cash or direct wallet), so all commission is owed to us.
  const owed = commission

  return (
    <div className="flex-1">
      <header className="flex items-center justify-between bg-stone-900 px-4 py-4 text-white">
        <div>
          <p className="text-xs text-stone-300">Earnings · all time (demo)</p>
          <p className="font-bold">{cook?.displayName}</p>
        </div>
        <CookSwitcher />
      </header>
      <section className="m-3 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
        <p className="text-sm text-stone-600">You keep</p>
        <p className="text-3xl font-extrabold text-brand-700">{money(fromCents(toCents(food) + toCents(fees) - toCents(commission)))}</p>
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
            <dt>Drop-off fees (100% yours)</dt>
            <dd>{money(fees)}</dd>
          </div>
          <div className="flex justify-between text-stone-600">
            <dt>Zimbo Eats fee ({Math.round((cook?.commissionRate ?? 0.1) * 100)}% of food only)</dt>
            <dd>−{money(commission)}</dd>
          </div>
        </dl>
      </section>
      <section className="mx-3 rounded-2xl bg-amber-50 p-4 text-sm ring-1 ring-amber-200">
        <p className="font-semibold">Owed to Zimbo Eats: {money(owed)}</p>
        <p className="mt-1 text-stone-700">
          Buyers pay you directly (cash or wallet), so you settle the fee with Zimbo Eats weekly.
        </p>
      </section>
    </div>
  )
}
