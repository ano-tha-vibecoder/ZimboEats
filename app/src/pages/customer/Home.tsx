import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { campuses, dropSpots } from '../../data/seed'
import type { MenuItem } from '../../data/types'
import { useSession } from '../../store/session'
import { CookCard } from '../../components/CookCard'
import { DishTile } from '../../components/DishTile'
import { Badge, EmptyState, Sheet } from '../../components/ui'

const budgets = [
  { label: 'Any price', max: Infinity },
  { label: 'Under $1', max: 1 },
  { label: 'Under $2.50', max: 2.5 },
  { label: 'Under $3.50', max: 3.5 },
]
const categories: (MenuItem['category'] | 'All')[] = ['All', 'Meals', 'Fast food', 'Snacks', 'Baked', 'Drinks']

function greeting() {
  const h = new Date().getHours()
  if (h < 11) return 'Breakfast before lectures? ☕'
  if (h < 15) return "What's for lunch? 🍛"
  if (h < 21) return 'Supper sorted 🍲'
  return 'Late-night study fuel 🌙'
}

export default function Home() {
  useDbVersion()
  const { campusId, dropSpotId, setDrop } = useSession()
  const [budget, setBudget] = useState(0)
  const [cat, setCat] = useState<(typeof categories)[number]>('All')
  const [spotOpen, setSpotOpen] = useState(false)

  const campus = campuses.find((c) => c.id === campusId)
  const spots = dropSpots.filter((s) => s.campusId === campusId)
  const spot = spots.find((s) => s.id === dropSpotId)

  const cooks = campusId ? repo.cooksForCampus(campusId) : []
  const max = budgets[budget].max

  // Dishes you can actually order right now, filtered by budget/category, scarce ones first.
  const openIds = new Set(cooks.filter(repo.isOpenNow).map((c) => c.id))
  const dishes = campusId
    ? repo
        .allMenuForCampus(campusId)
        .filter((m) => openIds.has(m.cookId) && m.available && m.platesLeft !== 0)
        .filter((m) => m.price <= max && (cat === 'All' || m.category === cat))
        .sort((a, b) => (a.platesLeft ?? 999) - (b.platesLeft ?? 999))
    : []

  if (!campus) return <Navigate to="/welcome" replace />

  const sortedCooks = [...cooks].sort((a, b) => Number(repo.isOpenNow(b)) - Number(repo.isOpenNow(a)) || (repo.rating(b) ?? 0) - (repo.rating(a) ?? 0))
  const visibleCooks =
    max === Infinity && cat === 'All'
      ? sortedCooks
      : sortedCooks.filter((c) => repo.menuFor(c.id).some((m) => m.available && m.price <= max && (cat === 'All' || m.category === cat)))

  return (
    <div>
      <header className="bg-brand-600 px-4 pt-4 pb-5 text-white">
        <div className="flex items-center justify-between">
          <Link to="/welcome" className="text-xs font-semibold text-brand-100">
            📍 {campus.shortName} · change
          </Link>
          <Badge tone="amber">Demo data</Badge>
        </div>
        <button onClick={() => setSpotOpen(true)} className="mt-1 text-left">
          <span className="block text-xs text-brand-100">Drop-off at</span>
          <span className="text-lg font-bold underline decoration-brand-300 underline-offset-4">{spot ? spot.name : 'Choose your spot ▾'}</span>
        </button>
        <p className="mt-3 text-xl font-extrabold">{greeting()}</p>
      </header>

      <div className="no-scrollbar -mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {budgets.map((b, i) => (
          <button
            key={b.label}
            onClick={() => setBudget(i)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium shadow-sm ${i === budget ? 'bg-ember-500 text-white' : 'bg-white text-stone-700'}`}
          >
            {b.label}
          </button>
        ))}
      </div>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto px-4">
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ring-1 ${c === cat ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-700 ring-stone-200'}`}
          >
            {c}
          </button>
        ))}
      </div>

      <section className="mt-5">
        <h2 className="px-4 text-base font-bold">🔥 Cooking right now</h2>
        <p className="px-4 text-xs text-stone-500">Plates are limited. When they're gone, they're gone.</p>
        {dishes.length ? (
          <div className="no-scrollbar mt-2 flex gap-3 overflow-x-auto px-4 pb-2">
            {dishes.slice(0, 10).map((m) => (
              <DishTile key={m.id} item={m} />
            ))}
          </div>
        ) : (
          <p className="px-4 py-4 text-sm text-stone-500">Nothing matches right now. Try another price or category.</p>
        )}
      </section>

      <section className="mt-4 px-4">
        <h2 className="mb-2 text-base font-bold">Cooks near you</h2>
        {visibleCooks.length ? (
          <div className="space-y-2">
            {visibleCooks.map((c) => (
              <CookCard key={c.id} cook={c} dropSpotId={dropSpotId} />
            ))}
          </div>
        ) : (
          <EmptyState emoji="🍽️" title="No cooks match">
            Try a different filter.
          </EmptyState>
        )}
      </section>

      <Link to="/cook/apply" className="mx-4 mt-5 block rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
        <p className="font-bold">👩🏾‍🍳 Can you cook? Earn from your kitchen.</p>
        <p className="mt-0.5 text-sm text-stone-700">Sell plates to students on {campus.shortName}. You set the menu, prices and hours.</p>
      </Link>

      <Sheet open={spotOpen} onClose={() => setSpotOpen(false)} title="Where should food come to?">
        <div className="space-y-1">
          {(['ON_CAMPUS', 'OFF_CAMPUS'] as const).map((kind) => (
            <div key={kind}>
              <p className="mt-2 mb-1 text-xs font-semibold uppercase text-stone-500">{kind === 'ON_CAMPUS' ? 'On campus' : 'Off campus'}</p>
              {spots
                .filter((s) => s.kind === kind)
                .map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setDrop(s.id)
                      setSpotOpen(false)
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-3 text-left ${s.id === dropSpotId ? 'bg-brand-50 font-semibold text-brand-700' : 'hover:bg-stone-50'}`}
                  >
                    {s.name}
                    {s.id === dropSpotId && <span>✓</span>}
                  </button>
                ))}
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  )
}
