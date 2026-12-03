import { useState } from 'react'
import { repo, useDbVersion } from '../../data/repo'
import { useActiveRider } from './useActiveRider'
import { fromCents, money, timeAgo, toCents } from '../../lib/format'
import { EmptyState } from '../../components/ui'

/** What the rider made: drop-off fees on delivered jobs (100% theirs, paid by buyers directly). */
export default function RiderEarnings() {
  useDbVersion()
  const { rider, gate } = useActiveRider()
  const [today] = useState(() => new Date().toDateString())
  if (!rider) return <div className="flex-1">{gate}</div>
  const delivered = repo.ordersForRider(rider.id).filter((o) => o.status === 'DELIVERED')
  const sum = (list: typeof delivered) => fromCents(list.reduce((s, o) => s + toCents(o.deliveryFee), 0))
  const todays = delivered.filter((o) => new Date(o.createdAt).toDateString() === today)

  return (
    <div className="flex-1">
      <header className="bg-ink px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 text-white sm:px-6 lg:rounded-b-[2rem] lg:px-8 lg:pt-8">
        <p className="text-xs text-stone-300">Earnings</p>
        <p className="text-xl font-extrabold tracking-tight">{rider.displayName}</p>
      </header>
      <section className="m-3 grid grid-cols-2 gap-3 sm:m-6 lg:m-8 lg:max-w-2xl">
        <div className="card p-5">
          <p className="text-sm text-muted">Today</p>
          <p className="text-3xl font-extrabold tracking-tight text-brand-700">{money(sum(todays))}</p>
          <p className="text-xs text-muted">{todays.length} deliveries</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-muted">All time</p>
          <p className="text-3xl font-extrabold tracking-tight">{money(sum(delivered))}</p>
          <p className="text-xs text-muted">{delivered.length} deliveries</p>
        </div>
        <p className="col-span-2 rounded-2xl bg-brand-50 p-4 text-sm text-brand-900">
          Drop-off fees are 100% yours and buyers pay you directly. Zimbo Eats takes nothing from riders.
        </p>
      </section>
      <section className="mx-3 sm:mx-6 lg:mx-8 lg:max-w-2xl">
        {delivered.length ? (
          <ul className="card divide-y divide-stone-100">
            {delivered.map((o) => (
              <li key={o.id} className="flex items-center justify-between p-4 text-sm">
                <span>
                  <b>{o.code}</b> · {o.cookName} → {o.dropSpotName}
                  <span className="block text-xs text-muted">{timeAgo(o.createdAt)}</span>
                </span>
                <b className="tabular-nums">{money(o.deliveryFee)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="Wallet" title="No deliveries yet">
            Go online on the Jobs tab to start earning.
          </EmptyState>
        )}
      </section>
    </div>
  )
}
