import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import type { MenuItem } from '../../data/types'
import { useCart } from '../../store/cart'
import { useSession } from '../../store/session'
import { money } from '../../lib/format'
import { paymentLabel } from '../../lib/orderFlow'
import { cookPhoto, dishPhoto } from '../../lib/photos'
import { useAddToCart } from '../../components/AddToCart'
import { useCartSummary } from '../../store/useCartSummary'
import { CartIcon } from '../../components/CartIcon'
import { FoodImage } from '../../components/FoodArt'
import { Icon } from '../../components/Icon'
import { PlatesLeft } from '../../components/PlatesLeft'
import { AddButton, Badge, Button, EmptyState, Stars, Stepper } from '../../components/ui'

export default function Kitchen() {
  useDbVersion()
  const { id = '' } = useParams()
  const { hash } = useLocation()
  const nav = useNavigate()
  const cook = repo.cook(id)
  const { dropSpotId } = useSession()
  const { qty, cookId: cartCookId, setQty } = useCart()
  const { addItem, sheet } = useAddToCart()
  const summary = useCartSummary()
  const [activeGroup, setActiveGroup] = useState<string | null>(null)

  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1))
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el?.classList.add('ring-2', 'ring-brand-500')
      const t = setTimeout(() => el?.classList.remove('ring-2', 'ring-brand-500'), 1600)
      return () => clearTimeout(t)
    }
  }, [hash])

  if (!cook) return <EmptyState icon="Search" title="Cook not found" />

  const open = repo.isOpenNow(cook)
  const menu = repo.menuFor(cook.id)
  const groups = [...new Set(menu.map((m) => m.category))]
  const myOpt = cook.delivery.find((d) => d.dropSpotId === dropSpotId)
  const mySpot = repo.dropSpots(cook.campusId).find((s) => s.id === dropSpotId)
  const share = () => {
    const url = `${location.origin}/kitchen/${cook.id}`
    if (navigator.share) navigator.share({ title: cook.displayName, text: `Order from ${cook.displayName} on Zimbo Eats`, url }).catch(() => {})
    else window.open(`https://wa.me/?text=${encodeURIComponent(`Order from ${cook.displayName} on Zimbo Eats: ${url}`)}`, '_blank')
  }
  const cartHere = cartCookId === cook.id && summary.count > 0
  const cartLines = cartHere ? menu.filter((m) => qty[m.id]) : []

  return (
    <div>
      {/* Cover */}
      <div className="relative lg:container-app lg:pt-6">
        <FoodImage photo={cookPhoto(cook)} alt={cook.displayName} rounded="lg:rounded-[2rem]" className="h-60 w-full sm:h-72 lg:h-80" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-transparent lg:inset-x-8 lg:top-6 lg:rounded-[2rem]" />
        <div className="absolute inset-x-0 top-0 flex justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] lg:inset-x-8 lg:top-6">
          <button
            onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}
            aria-label="Back"
            className="grid size-11 place-items-center rounded-2xl bg-white/95 shadow-lift backdrop-blur transition active:scale-95"
          >
            <Icon name="ArrowLeft" size={20} />
          </button>
          <button onClick={share} aria-label="Share kitchen" className="grid size-11 place-items-center rounded-2xl bg-white/95 shadow-lift backdrop-blur transition active:scale-95">
            <Icon name="Send" size={20} />
          </button>
        </div>
      </div>

      <div className="container-app lg:grid lg:grid-cols-[1fr_360px] lg:gap-8">
        <div className="min-w-0">
          {/* Info card */}
          <section className="relative z-10 -mt-12 card p-5 sm:p-6 lg:mt-6">
            <div className="flex flex-wrap items-center gap-1.5">
              {cook.isVerified && (
                <Badge tone="green">
                  <Icon name="ShieldDone" set="bold" size={13} /> Verified
                </Badge>
              )}
              {cook.isStudent && (
                <Badge tone="blue">
                  <Icon name="People" set="bold" size={13} /> Student cook
                </Badge>
              )}
              {open ? <Badge tone="green">Open now</Badge> : <Badge tone="red">Closed</Badge>}
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{cook.displayName}</h1>
            <div className="mt-1 flex items-center gap-2 text-sm text-muted">
              <Stars value={repo.rating(cook)} count={cook.ratingCount} />
              <span>·</span>
              <span className="truncate">{cook.tags.join(' · ')}</span>
            </div>
            <p className="mt-3 text-[15px] text-stone-600">{cook.bio}</p>

            <div className="mt-4 grid grid-cols-3 divide-x divide-stone-100 rounded-2xl bg-stone-50 py-3 text-center">
              <div className="px-2">
                <Icon name="TimeCircle" size={20} className="mx-auto text-brand-600" />
                <p className="mt-1 text-sm font-extrabold">{myOpt ? `~${myOpt.etaMinutes} min` : `${cook.servesFrom}`}</p>
                <p className="text-[11px] text-muted">{myOpt ? 'Delivery' : `to ${cook.servesUntil}`}</p>
              </div>
              <div className="px-2">
                <Icon name="Discovery" size={20} className="mx-auto text-brand-600" />
                <p className="mt-1 text-sm font-extrabold">
                  {myOpt ? money(myOpt.fee) : mySpot ? '—' : `from ${money(Math.min(...cook.delivery.map((d) => d.fee)))}`}
                </p>
                <p className="truncate text-[11px] text-muted">{mySpot ? (myOpt ? `to ${mySpot.name}` : 'Not delivered here') : 'Drop-off'}</p>
              </div>
              <div className="px-2">
                <Icon name="Wallet" size={20} className="mx-auto text-brand-600" />
                <p className="mt-1 text-sm font-extrabold">{cook.paymentMethods.length} ways</p>
                <p className="truncate text-[11px] text-muted">{cook.paymentMethods.map((p) => paymentLabel[p].split(' ')[0]).join(', ')}</p>
              </div>
            </div>
            {cook.allowsPickup && (
              <p className="mt-3 flex items-center gap-2 text-sm text-stone-600">
                <Icon name="Location" size={18} className="text-ember-500" />
                <span>
                  Collect free: <b className="text-ink">{cook.pickupSpot}</b>
                </span>
              </p>
            )}
            {!open && (
              <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
                <Icon name="InfoCircle" size={18} className="mt-0.5" />
                {cook.acceptingOrders ? `Opens at ${cook.servesFrom}.` : 'Not cooking right now.'} You can browse the menu, but ordering is paused.
              </p>
            )}
          </section>

          {/* Category tabs */}
          {groups.length > 1 && (
            <nav className="no-scrollbar sticky top-0 z-20 -mx-4 mt-4 flex gap-2 overflow-x-auto bg-canvas/90 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:top-[4.5rem] lg:mx-0 lg:px-0">
              {groups.map((g) => (
                <a
                  key={g}
                  href={`#cat-${g}`}
                  onClick={(e) => {
                    e.preventDefault()
                    setActiveGroup(g)
                    document.getElementById(`cat-${g}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                    (activeGroup ?? groups[0]) === g ? 'bg-ink text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200'
                  }`}
                >
                  {g}
                </a>
              ))}
            </nav>
          )}

          {groups.map((g) => (
            <section key={g} id={`cat-${g}`} className="mt-5 scroll-mt-20">
              <h2 className="mb-3 text-lg font-extrabold tracking-tight">{g}</h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {menu
                  .filter((m) => m.category === g)
                  .map((m) => (
                    <MenuRow
                      key={m.id}
                      item={m}
                      inCart={cartCookId === cook.id ? qty[m.id] ?? 0 : 0}
                      canOrder={open}
                      onAdd={(el) => addItem(m, el)}
                      onDec={() => setQty(m.id, (qty[m.id] ?? 0) - 1)}
                    />
                  ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Desktop cart panel */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 mt-6 card p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                <CartIcon count={cartHere ? summary.count : 0} size={22} />
              </span>
              <div>
                <p className="font-extrabold">Your order</p>
                <p className="text-xs text-muted">From {cook.displayName}</p>
              </div>
            </div>
            {cartLines.length ? (
              <>
                <ul className="mt-4 space-y-3">
                  {cartLines.map((m) => (
                    <li key={m.id} className="flex items-center gap-3">
                      <FoodImage photo={dishPhoto(m)} alt="" tag={false} className="size-12 shrink-0" rounded="rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{m.name}</p>
                        <p className="text-xs text-muted">{money(m.price * qty[m.id])}</p>
                      </div>
                      <Stepper
                        size="sm"
                        value={qty[m.id]}
                        label={m.name}
                        onDec={() => setQty(m.id, qty[m.id] - 1)}
                        onInc={() => setQty(m.id, qty[m.id] + 1)}
                        incDisabled={m.platesLeft !== null && qty[m.id] >= m.platesLeft}
                      />
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex justify-between border-t border-stone-100 pt-4 font-extrabold">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{money(summary.subtotal)}</span>
                </div>
                <Button block className="mt-4" onClick={() => nav('/cart')}>
                  Go to checkout
                </Button>
              </>
            ) : (
              <div className="py-8 text-center">
                <div className="mx-auto grid size-16 animate-cart-roll place-items-center rounded-full bg-stone-100 text-stone-400">
                  <Icon name="Buy" size={30} />
                </div>
                <p className="mt-3 text-sm font-bold">Your cart is empty</p>
                <p className="text-xs text-muted">Tap + on a dish to add it.</p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Phone cart bar */}
      {cartHere && (
        <div className="fixed inset-x-3 bottom-[5.25rem] z-30 animate-fade-up lg:hidden">
          <Link to="/cart" className="flex items-center gap-3 rounded-2xl bg-brand-600 px-3 py-3 text-white shadow-brand">
            <span className="grid size-10 place-items-center rounded-xl bg-white/15">
              <CartIcon count={summary.count} size={20} badgeClass="bg-ember-500 text-white ring-brand-600" />
            </span>
            <span className="flex-1 text-sm font-extrabold">View cart</span>
            <span className="text-base font-extrabold tabular-nums">{money(summary.subtotal)}</span>
          </Link>
        </div>
      )}
      {sheet}
      <div className={cartHere ? 'h-20 lg:hidden' : ''} />
    </div>
  )
}

function MenuRow({
  item,
  inCart,
  canOrder,
  onAdd,
  onDec,
}: {
  item: MenuItem
  inCart: number
  canOrder: boolean
  onAdd: (el?: HTMLElement) => void
  onDec: () => void
}) {
  const soldOut = !item.available || item.platesLeft === 0
  const maxed = item.platesLeft !== null && inCart >= item.platesLeft
  return (
    <li id={item.id} className={`flex gap-4 card p-3 transition ${soldOut ? 'opacity-55' : ''} ${inCart ? 'ring-brand-200' : ''}`}>
      <div className="flex min-w-0 flex-1 flex-col py-1 pl-1">
        <p className="font-extrabold tracking-tight">{item.name}</p>
        <p className="mt-0.5 line-clamp-2 text-sm text-muted">{item.description}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <span className="text-base font-extrabold text-brand-700 tabular-nums">{money(item.price)}</span>
          {soldOut ? <span className="text-xs font-bold text-stone-400">Sold out today</span> : <PlatesLeft n={item.platesLeft} />}
        </div>
      </div>
      <div className="relative shrink-0">
        <FoodImage photo={dishPhoto(item)} alt={item.name} className="size-28 sm:size-32" rounded="rounded-2xl" />
        {!soldOut && canOrder && (
          <div className="absolute -right-1 -bottom-1">
            {inCart ? (
              <Stepper size="sm" tone="brand" value={inCart} label={item.name} onDec={onDec} onInc={() => onAdd()} incDisabled={maxed} />
            ) : (
              <AddButton onClick={(el) => onAdd(el)} label={`Add ${item.name}`} />
            )}
          </div>
        )}
      </div>
    </li>
  )
}
