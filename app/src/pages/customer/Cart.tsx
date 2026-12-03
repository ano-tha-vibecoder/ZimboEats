import { Link, useNavigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useCart } from '../../store/cart'
import { money } from '../../lib/format'
import { cookPhoto, dishPhoto } from '../../lib/photos'
import { FoodImage } from '../../components/FoodArt'
import { Icon } from '../../components/Icon'
import { Button, PageHeader, Row, Stepper } from '../../components/ui'

export default function Cart() {
  useDbVersion()
  const { cookId, qty, setQty, clear } = useCart()
  const nav = useNavigate()
  const cook = cookId ? repo.cook(cookId) : undefined

  if (!cook || !Object.keys(qty).length)
    return (
      <>
        <PageHeader title="Your cart" back />
        <div className="flex animate-fade-up flex-col items-center px-6 py-16 text-center">
          <div className="relative mb-6 grid size-32 place-items-center">
            <div className="absolute inset-0 rounded-full bg-gradient-to-br from-brand-50 to-ember-50" />
            <div className="absolute inset-3 rounded-full bg-white shadow-soft" />
            <span className="relative animate-cart-roll text-brand-600">
              <Icon name="Buy" set="bulk" size={56} />
            </span>
          </div>
          <p className="text-xl font-extrabold">Your cart is empty</p>
          <p className="mt-1 max-w-xs text-sm text-muted">Hungry? Plenty of cooks on campus are cooking right now.</p>
          <Link to="/" className="mt-6">
            <Button tabIndex={-1}>
              Find something to eat <Icon name="ArrowRight" size={18} />
            </Button>
          </Link>
        </div>
      </>
    )

  // Always show LIVE prices/availability; the server re-validates at checkout anyway.
  const lines = repo
    .menuFor(cook.id)
    .filter((m) => qty[m.id])
    .map((m) => ({
      item: m,
      qty: qty[m.id],
      problem: !m.available || m.platesLeft === 0 ? 'Sold out' : m.platesLeft !== null && m.platesLeft < qty[m.id] ? `Only ${m.platesLeft} left` : null,
    }))
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0)
  const isOpen = repo.isOpenNow(cook)
  const blocked = lines.some((l) => l.problem) || !isOpen
  const minFee = cook.delivery.length ? Math.min(...cook.delivery.map((d) => d.fee)) : 0

  return (
    <div>
      <PageHeader
        title="Your cart"
        subtitle={`${lines.reduce((s, l) => s + l.qty, 0)} items`}
        back
        right={
          <button onClick={clear} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50">
            <Icon name="Delete" size={18} /> Clear
          </button>
        }
      />
      <div className="container-app mt-3 lg:mt-6 lg:grid lg:grid-cols-[1fr_380px] lg:items-start lg:gap-8">
        <div>
          <Link to={`/kitchen/${cook.id}`} className="flex items-center gap-3 card p-3 transition hover:shadow-lift">
            <FoodImage photo={cookPhoto(cook)} alt="" tag={false} className="size-14 shrink-0" rounded="rounded-2xl" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-extrabold">{cook.displayName}</p>
              <p className="text-xs font-semibold text-brand-700">+ Add more from this kitchen</p>
            </div>
            <Icon name="ChevronRight" size={20} className="text-stone-400" />
          </Link>

          <ul className="mt-3 space-y-3">
            {lines.map(({ item, qty: q, problem }) => (
              <li key={item.id} className="flex animate-fade-up items-center gap-3 card p-3">
                <FoodImage photo={dishPhoto(item)} alt={item.name} className="size-20 shrink-0" rounded="rounded-2xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">{item.name}</p>
                  <p className="text-sm text-muted tabular-nums">{money(item.price)} each</p>
                  {problem ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-red-600">
                      <Icon name="Danger" size={14} /> {problem}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm font-extrabold text-brand-700 tabular-nums">{money(item.price * q)}</p>
                  )}
                </div>
                <Stepper
                  value={q}
                  label={item.name}
                  onDec={() => setQty(item.id, q - 1)}
                  onInc={() => setQty(item.id, q + 1)}
                  incDisabled={item.platesLeft !== null && q >= item.platesLeft}
                />
              </li>
            ))}
          </ul>
        </div>

        <aside className="mt-4 lg:sticky lg:top-24 lg:mt-0">
          <div className="card p-5">
            <p className="mb-2 font-extrabold">Summary</p>
            <Row label="Food subtotal" value={money(subtotal)} />
            <Row label="Drop-off fee" value={minFee === 0 ? 'Free' : `from ${money(minFee)}`} muted />
            <Row label="Service fee" value={<span className="font-bold text-brand-700">$0.00</span>} muted />
            <div className="my-3 h-px bg-stone-100" />
            <Row label="Total so far" value={money(subtotal)} strong />
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-brand-50 p-3 text-xs text-brand-800">
              <Icon name="Discount" set="bold" size={16} className="mt-px" />
              No service fees, ever. Collect it yourself and drop-off is free too.
            </p>
            <div className="hidden lg:block">
              {!isOpen && <p className="mt-3 text-center text-sm font-semibold text-amber-800">{cook.displayName} isn't taking orders right now.</p>}
              <Button block size="lg" className="mt-4" disabled={blocked} onClick={() => nav('/checkout')}>
                Go to checkout <Icon name="ArrowRight" size={18} />
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-[4.6rem] z-20 border-t border-black/5 bg-white/95 p-3 backdrop-blur-xl lg:hidden">
        {!isOpen && <p className="mb-2 text-center text-sm font-semibold text-amber-800">{cook.displayName} isn't taking orders right now.</p>}
        <Button block size="lg" disabled={blocked} onClick={() => nav('/checkout')}>
          Checkout · {money(subtotal)}
        </Button>
      </div>
      <div className="h-24 lg:hidden" />
    </div>
  )
}
