import { Link, useNavigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useCart } from '../../store/cart'
import { money } from '../../lib/format'
import { Button, EmptyState, PageHeader } from '../../components/ui'

export default function Cart() {
  useDbVersion()
  const { cookId, qty, setQty, clear } = useCart()
  const nav = useNavigate()
  const cook = cookId ? repo.cook(cookId) : undefined

  if (!cook || !Object.keys(qty).length)
    return (
      <>
        <PageHeader title="Your cart" back />
        <EmptyState emoji="🛒" title="Your cart is empty">
          <Link to="/" className="font-semibold text-brand-700">
            Find something to eat →
          </Link>
        </EmptyState>
      </>
    )

  // Always show LIVE prices/availability; the server re-validates at checkout anyway.
  const lines = repo
    .menuFor(cook.id)
    .filter((m) => qty[m.id])
    .map((m) => ({ item: m, qty: qty[m.id], problem: !m.available || m.platesLeft === 0 ? 'Sold out' : m.platesLeft !== null && m.platesLeft < qty[m.id] ? `Only ${m.platesLeft} left` : null }))
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0)
  const blocked = lines.some((l) => l.problem) || !repo.isOpenNow(cook)

  return (
    <div>
      <PageHeader
        title="Your cart"
        back
        right={
          <button onClick={clear} className="text-sm text-red-700">
            Clear
          </button>
        }
      />
      <div className="bg-white p-4">
        <Link to={`/kitchen/${cook.id}`} className="text-sm font-semibold text-brand-700">
          {cook.emoji} {cook.displayName} · add more
        </Link>
        <ul className="mt-3 divide-y divide-stone-100">
          {lines.map(({ item, qty: q, problem }) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <span className="text-2xl" aria-hidden>
                {item.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item.name}</p>
                <p className="text-sm text-stone-600">{money(item.price)}</p>
                {problem && <p className="text-xs font-semibold text-red-700">{problem}</p>}
              </div>
              <div className="flex items-center rounded-full ring-1 ring-stone-300">
                <button className="size-9 text-lg" onClick={() => setQty(item.id, q - 1)} aria-label={`Remove one ${item.name}`}>
                  −
                </button>
                <span className="w-6 text-center font-semibold">{q}</span>
                <button
                  className="size-9 text-lg disabled:text-stone-300"
                  disabled={item.platesLeft !== null && q >= item.platesLeft}
                  onClick={() => setQty(item.id, q + 1)}
                  aria-label={`Add one ${item.name}`}
                >
                  +
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-between border-t border-stone-200 pt-3 font-semibold">
          <span>Food subtotal</span>
          <span>{money(subtotal)}</span>
        </div>
        <p className="mt-1 text-xs text-stone-500">Drop-off fee is added at checkout. No service fees, ever.</p>
      </div>
      <div className="fixed bottom-16 left-1/2 w-full max-w-md -translate-x-1/2 bg-white p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.05)]">
        {!repo.isOpenNow(cook) && <p className="mb-2 text-center text-sm text-amber-800">{cook.displayName} isn't taking orders right now.</p>}
        <Button block disabled={blocked} onClick={() => nav('/checkout')}>
          Go to checkout · {money(subtotal)}
        </Button>
      </div>
    </div>
  )
}
