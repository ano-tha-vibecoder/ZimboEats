import { repo, useDbVersion } from '../../data/repo'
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
      <section className="mx-3 rounded-3xl bg-amber-50 p-5 text-sm ring-1 ring-amber-200 sm:mx-6 lg:mx-8 lg:max-w-2xl">
        <p className="font-semibold">Owed to Zimbo Eats: {money(owed)}</p>
        <p className="mt-1 text-stone-700">
          Buyers pay you directly (cash or wallet), so you settle the fee with Zimbo Eats weekly.
        </p>
      </section>
    </div>
  )
}
