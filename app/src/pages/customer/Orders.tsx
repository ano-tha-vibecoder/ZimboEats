import { Link, useNavigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useCart } from '../../store/cart'
import { useSession } from '../../store/session'
import { money, timeAgo } from '../../lib/format'
import { buyerStatusText, isActive } from '../../lib/orderFlow'
import { Badge, EmptyState, PageHeader } from '../../components/ui'

export default function Orders() {
  useDbVersion()
  const { myOrderIds } = useSession()
  const cart = useCart()
  const nav = useNavigate()
  const orders = repo.ordersByIds(myOrderIds)

  if (!orders.length)
    return (
      <>
        <PageHeader title="Orders" />
        <EmptyState emoji="🧾" title="No orders yet">
          Your orders will show up here.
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

  return (
    <div>
      <PageHeader title="Orders" />
      <ul className="space-y-2 p-3">
        {orders.map((o) => (
          <li key={o.id} className="rounded-2xl bg-white p-3 ring-1 ring-stone-200">
            <Link to={`/order/${o.id}`} className="block">
              <div className="flex items-center justify-between">
                <p className="font-semibold">{o.cookName}</p>
                {isActive(o) ? <Badge tone="green">{buyerStatusText(o).title}</Badge> : <Badge>{buyerStatusText(o).title}</Badge>}
              </div>
              <p className="mt-0.5 truncate text-sm text-stone-600">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</p>
              <p className="mt-0.5 text-xs text-stone-500">
                {o.code} · {money(o.total)} · {timeAgo(o.createdAt)}
              </p>
            </Link>
            {!isActive(o) && (
              <button onClick={() => reorder(o.id)} className="mt-2 text-sm font-semibold text-brand-700">
                ↻ Order again
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
