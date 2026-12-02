import { useEffect } from 'react'
import { useLocation, useParams } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { dropSpots } from '../../data/seed'
import type { MenuItem } from '../../data/types'
import { useCart } from '../../store/cart'
import { useSession } from '../../store/session'
import { money } from '../../lib/format'
import { paymentLabel } from '../../lib/orderFlow'
import { useAddToCart } from '../../components/AddToCart'
import { PlatesLeft } from '../../components/PlatesLeft'
import { Badge, EmptyState, PageHeader, Stars } from '../../components/ui'

export default function Kitchen() {
  useDbVersion()
  const { id = '' } = useParams()
  const { hash } = useLocation()
  const cook = repo.cook(id)
  const { dropSpotId } = useSession()
  const { qty, cookId: cartCookId } = useCart()
  const { addItem, sheet } = useAddToCart()

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' })
  }, [hash])

  if (!cook) return <EmptyState emoji="🤷🏾" title="Cook not found" />

  const open = repo.isOpenNow(cook)
  const menu = repo.menuFor(cook.id)
  const groups = [...new Set(menu.map((m) => m.category))]
  const myOpt = cook.delivery.find((d) => d.dropSpotId === dropSpotId)
  const mySpot = dropSpots.find((s) => s.id === dropSpotId)
  const share = () => {
    const url = `${location.origin}/kitchen/${cook.id}`
    if (navigator.share) navigator.share({ title: cook.displayName, text: `Order from ${cook.displayName} on Zimbo Eats`, url }).catch(() => {})
    else window.open(`https://wa.me/?text=${encodeURIComponent(`Order from ${cook.displayName} on Zimbo Eats: ${url}`)}`, '_blank')
  }

  return (
    <div>
      <PageHeader
        title={cook.displayName}
        back
        right={
          <button onClick={share} className="rounded-full px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">
            Share
          </button>
        }
      />
      <section className="bg-white px-4 pt-4 pb-4">
        <div className="flex gap-3">
          <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-50 to-brand-50 text-4xl" aria-hidden>
            {cook.emoji}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-1">
              <Stars value={repo.rating(cook)} count={cook.ratingCount} />
              {cook.isVerified && <Badge tone="green">✓ Verified</Badge>}
              {cook.isStudent && <Badge tone="blue">🎓 Student</Badge>}
            </div>
            <p className="mt-1 text-sm text-stone-700">{cook.bio}</p>
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-stone-50 p-2">
            <dt className="text-stone-500">Serving</dt>
            <dd className="font-semibold">
              {cook.servesFrom}–{cook.servesUntil} {open ? <span className="text-brand-700">· Open</span> : <span className="text-red-700">· Closed</span>}
            </dd>
          </div>
          <div className="rounded-xl bg-stone-50 p-2">
            <dt className="text-stone-500">{mySpot ? `To ${mySpot.name}` : 'Drop-off'}</dt>
            <dd className="font-semibold">
              {myOpt ? `${money(myOpt.fee)} · ~${myOpt.etaMinutes} min` : mySpot ? 'Not delivered here' : `from ${money(Math.min(...cook.delivery.map((d) => d.fee)))}`}
            </dd>
          </div>
          {cook.allowsPickup && (
            <div className="col-span-2 rounded-xl bg-stone-50 p-2">
              <dt className="text-stone-500">Collect for free</dt>
              <dd className="font-semibold">{cook.pickupSpot}</dd>
            </div>
          )}
        </dl>
        <p className="mt-2 text-xs text-stone-500">Pay with: {cook.paymentMethods.map((p) => paymentLabel[p]).join(' · ')}</p>
        {!open && (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {cook.acceptingOrders ? `Opens at ${cook.servesFrom}.` : 'Not cooking right now.'} You can browse the menu, but ordering is paused.
          </p>
        )}
      </section>

      {groups.map((g) => (
        <section key={g} className="mt-3 bg-white px-4 py-3">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-stone-500">{g}</h2>
          <ul className="divide-y divide-stone-100">
            {menu
              .filter((m) => m.category === g)
              .map((m) => (
                <MenuRow
                  key={m.id}
                  item={m}
                  inCart={cartCookId === cook.id ? qty[m.id] ?? 0 : 0}
                  canOrder={open}
                  onAdd={() => addItem(m)}
                />
              ))}
          </ul>
        </section>
      ))}
      {sheet}
    </div>
  )
}

function MenuRow({ item, inCart, canOrder, onAdd }: { item: MenuItem; inCart: number; canOrder: boolean; onAdd: () => void }) {
  const soldOut = !item.available || item.platesLeft === 0
  const maxed = item.platesLeft !== null && inCart >= item.platesLeft
  return (
    <li id={item.id} className={`flex gap-3 py-3 ${soldOut ? 'opacity-50' : ''}`}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{item.name}</p>
        <p className="text-sm text-stone-600">{item.description}</p>
        <div className="mt-1 flex items-center gap-2">
          <span className="font-bold">{money(item.price)}</span>
          {soldOut ? <span className="text-xs font-semibold text-stone-500">Sold out today</span> : <PlatesLeft n={item.platesLeft} />}
        </div>
      </div>
      <div className="relative grid size-20 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-50 to-brand-50 text-4xl">
        <span aria-hidden>{item.emoji}</span>
        {!soldOut && canOrder && (
          <button
            onClick={onAdd}
            disabled={maxed}
            aria-label={`Add ${item.name}`}
            className="absolute -right-1 -bottom-1 grid h-9 min-w-9 place-items-center rounded-full bg-brand-600 px-2 text-sm font-bold text-white shadow disabled:bg-stone-400"
          >
            {inCart ? `${inCart} +` : '+'}
          </button>
        )}
      </div>
    </li>
  )
}
