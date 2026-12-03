import { useState } from 'react'
import { Link } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { categoryPhoto, cookPhoto } from '../../lib/photos'
import { DishTile } from '../../components/DishTile'
import { FoodImage } from '../../components/FoodArt'
import { useAddToCart } from '../../components/AddToCart'
import { Icon } from '../../components/Icon'
import { EmptyState, SectionTitle, Stars } from '../../components/ui'

const suggestions = ['sadza', 'rice', 'chips', 'chicken', 'muffin', 'magwinya']
const browse = ['Meals', 'Fast food', 'Snacks', 'Baked', 'Drinks'] as const

export default function Search() {
  useDbVersion()
  const { campusId } = useSession()
  const [q, setQ] = useState('')
  const { addItem, sheet } = useAddToCart()
  const term = q.trim().toLowerCase()

  const cooks = campusId ? repo.cooksForCampus(campusId) : []
  const cookHits = term ? cooks.filter((c) => c.displayName.toLowerCase().includes(term) || c.tags.some((t) => t.toLowerCase().includes(term))) : []
  const dishHits = term
    ? cooks.flatMap((c) => repo.menuFor(c.id)).filter((m) => `${m.name} ${m.description} ${m.category}`.toLowerCase().includes(term))
    : []

  return (
    <div>
      <div className="sticky top-0 z-20 bg-canvas/90 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-xl lg:static lg:bg-transparent lg:pt-8">
        <div className="container-app">
          <h1 className="mb-3 hidden text-3xl font-extrabold tracking-tight lg:block">Search</h1>
          <label className="flex h-14 items-center gap-3 rounded-2xl bg-white px-4 shadow-soft ring-1 ring-black/5 focus-within:ring-2 focus-within:ring-brand-500">
            <Icon name="Search" size={22} className="text-brand-600" />
            <input
              autoFocus
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search dishes or cooks…"
              className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-stone-400"
              aria-label="Search dishes or cooks"
            />
            {q && (
              <button onClick={() => setQ('')} aria-label="Clear search" className="text-stone-400 hover:text-ink">
                <Icon name="CloseSquare" size={20} />
              </button>
            )}
          </label>
          {!term && (
            <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
              {suggestions.map((s) => (
                <button key={s} onClick={() => setQ(s)} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 ring-1 ring-stone-200 hover:ring-stone-300">
                  <Icon name="TimeCircle" size={14} className="text-stone-400" />
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="container-app">
        {!term && (
          <section className="mt-4">
            <SectionTitle title="Browse by category" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {browse.map((c) => (
                <button key={c} onClick={() => setQ(c.toLowerCase())} className="group relative h-28 overflow-hidden rounded-3xl text-left sm:h-36">
                  <img src={categoryPhoto[c]} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                  <span className="absolute bottom-3 left-4 text-base font-extrabold text-white">{c}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {term && !cookHits.length && !dishHits.length && (
          <EmptyState icon="Search" title={`No results for “${q}”`}>
            Try a simpler word, like “rice” or “chips”.
          </EmptyState>
        )}

        {cookHits.length > 0 && (
          <section className="mt-4">
            <SectionTitle title="Kitchens" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cookHits.map((c) => (
                <Link key={c.id} to={`/kitchen/${c.id}`} className="flex items-center gap-3 card p-3 transition hover:shadow-lift">
                  <FoodImage photo={cookPhoto(c)} alt="" tag={false} className="size-16 shrink-0" rounded="rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold">{c.displayName}</p>
                    <p className="truncate text-xs text-muted">{c.tags.join(' · ')}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Stars value={repo.rating(c)} />
                      {!repo.isOpenNow(c) && <span className="text-xs font-bold text-red-600">Closed</span>}
                    </div>
                  </div>
                  <Icon name="ChevronRight" size={20} className="text-stone-300" />
                </Link>
              ))}
            </div>
          </section>
        )}

        {dishHits.length > 0 && (
          <section className="mt-6">
            <SectionTitle title="Dishes" subtitle={`${dishHits.length} found`} />
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
              {dishHits.map((m) => {
                const orderable = m.available && m.platesLeft !== 0 && repo.isOpenNow(repo.cook(m.cookId)!)
                return <DishTile key={m.id} item={m} onAdd={orderable ? addItem : undefined} className={`w-auto ${orderable ? '' : 'opacity-50'}`} />
              })}
            </div>
          </section>
        )}
      </div>
      {sheet}
    </div>
  )
}
