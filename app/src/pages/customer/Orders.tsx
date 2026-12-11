import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useCart } from '../../store/cart'
import { useSession } from '../../store/session'
import { money, timeAgo } from '../../lib/format'
import { buyerStatusText, isActive } from '../../lib/orderFlow'
import { linePhoto } from '../../lib/photos'
import { FoodImage } from '../../components/FoodArt'
import { Icon } from '../../components/Icon'
import { Badge, EmptyState, PageHeader } from '../../components/ui'
import { EmailSignIn } from '../../components/EmailSignIn'

export default function Orders() {
  useDbVersion()
  const { myOrderIds } = useSession()
  const cart = useCart()
  const nav = useNavigate()
  const orders = repo.myOrders(myOrderIds)
  const [tab, setTab] = useState<'active' | 'past'>(() => (orders.some(isActive) ? 'active' : 'past'))

  if (repo.mode === 'live' && repo.auth().isAnonymous)
    return (
      <>
        <PageHeader title="Orders" />
        <div className="container-app mt-4 max-w-md">
          <EmailSignIn intro="Sign in with your email to see your orders." />
        </div>
      </>
    )

  if (!orders.length)
    return (
      <>
        <PageHeader title="Orders" />
        <EmptyState icon="Paper" title="No orders yet">
          Your orders will show up here.{' '}
          <Link to="/" className="font-bold text-brand-700">
            Order something
          </Link>
        </EmptyState>
      </>
    )

  /** Reorder: rebuild the cart from the old order. Prices come from the live menu, not the old order. */
  const reorder = (id: string) => {
    const o = repo.order(id)!
    cart.clear()
    for (const l of o.lines) {
      const item = repo.menuFor(o.cookId).find((m) => m.id === l.menuItemId)
      if (item?.available) for (let i = 0; i < l.qty; i++) cart.add(o.cookId, item.id)
    }
    nav('/cart')
  }

  const active = orders.filter(isActive)
  const past = orders.filter((o) => !isActive(o))
  const list = tab === 'active' ? active : past

  return (
    <div>
      <PageHeader title="Orders" />
      <div className="container-app mt-2">
        <div className="inline-grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-soft ring-1 ring-black/5">
          {(
            [
              ['active', `Active (${active.length})`],
              ['past', `Past (${past.length})`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-xl px-5 py-2 text-sm font-bold transition ${tab === k ? 'bg-ink text-white' : 'text-stone-500'}`}>
              {label}
            </button>
          ))}
        </div>

        {list.length ? (
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {list.map((o) => {
              const st = buyerStatusText(o)
              return (
                <li key={o.id} className="animate-fade-up card p-4">
                  <Link to={`/order/${o.id}`} className="flex gap-3">
                    <div className="flex -space-x-4">
                      {o.lines.slice(0, 2).map((l) => (
                        <FoodImage key={l.menuItemId} photo={linePhoto(l.name, l.menuItemId)} alt="" tag={false} className="size-16 ring-2 ring-white" rounded="rounded-2xl" />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate font-extrabold">{o.cookName}</p>
                        <Badge tone={isActive(o) ? 'green' : ['REJECTED', 'CANCELLED', 'DELIVERY_FAILED'].includes(o.status) ? 'red' : 'stone'}>{st.title}</Badge>
                      </div>
                      <p className="mt-0.5 truncate text-sm text-muted">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</p>
                      <p className="mt-1 text-xs font-semibold text-stone-500">
                        {o.code} · <span className="text-ink">{money(o.total)}</span> · {timeAgo(o.createdAt)}
                      </p>
                    </div>
                  </Link>
                  {!isActive(o) && (
                    <button onClick={() => reorder(o.id)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-50 py-2.5 text-sm font-bold text-brand-700 transition hover:bg-brand-100">
                      <Icon name="Swap" size={18} /> Order again
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <EmptyState icon="Paper" title={tab === 'active' ? 'No active orders' : 'No past orders'} />
        )}
      </div>
    </div>
  )
}
