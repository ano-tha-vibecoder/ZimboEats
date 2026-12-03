import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import type { MenuItem } from '../../data/types'
import { useSession } from '../../store/session'
import { CookCard } from '../../components/CookCard'
import { DishTile } from '../../components/DishTile'
import { DropSpotPicker } from '../../components/DropSpotPicker'
import { useAddToCart } from '../../components/AddToCart'
import { Icon, type IconName } from '../../components/Icon'
import { Badge, EmptyState, SectionTitle } from '../../components/ui'
import { categoryPhoto, scenePhoto } from '../../lib/photos'

const budgets = [
  { label: 'Any price', max: Infinity },
  { label: 'Under $1', max: 1 },
  { label: 'Under $2.50', max: 2.5 },
  { label: 'Under $3.50', max: 3.5 },
]
const categories: (MenuItem['category'] | 'All')[] = ['All', 'Meals', 'Fast food', 'Snacks', 'Baked', 'Drinks']

function greeting() {
  const h = new Date().getHours()
  if (h < 11) return 'Breakfast before lectures?'
  if (h < 15) return "What's for lunch today?"
  if (h < 21) return 'Supper, sorted.'
  return 'Late-night study fuel'
}

const promos: { title: string; body: string; icon: IconName; img: string; to?: string }[] = [
  { title: 'No service fees. Ever.', body: 'You pay the cook for food + drop-off. That’s it.', icon: 'Discount', img: scenePhoto.spread },
  { title: 'Collect it yourself, free', body: 'Skip the drop-off fee. Pick up near your hostel.', icon: 'Bag2', img: scenePhoto.rice },
  { title: 'Can you cook?', body: 'Sell plates to students. Your menu, your prices.', icon: 'Work', img: scenePhoto.cookPot, to: '/cook/apply' },
]

export default function Home() {
  useDbVersion()
  const { campusId, dropSpotId } = useSession()
  const [budget, setBudget] = useState(0)
  const [cat, setCat] = useState<MenuItem['category'] | 'All'>('All')
  const [spotOpen, setSpotOpen] = useState(false)
  const { addItem, sheet } = useAddToCart()

  const campus = repo.campuses().find((c) => c.id === campusId)
  const spot = campusId ? repo.dropSpots(campusId).find((s) => s.id === dropSpotId) : undefined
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
  const g = greeting()

  return (
    <div>
      {/* ───── Hero (phones) ───── */}
      <header className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 pb-16 text-white lg:hidden">
        <div className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute top-24 -left-10 size-32 rounded-full bg-ember-500/25 blur-2xl" />
        <div className="container-app relative pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <button onClick={() => setSpotOpen(true)} className="flex min-w-0 items-center gap-2.5 text-left">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur">
                <Icon name="Location" set="bold" size={20} />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[11px] font-semibold text-white/70">Drop-off at · {campus.shortName}</span>
                <span className="flex items-center gap-1 truncate text-[15px] font-extrabold">
                  {spot ? spot.name : 'Choose your spot'}
                  <Icon name="ChevronDown" size={16} stroke="bold" />
                </span>
              </span>
            </button>
            <div className="flex items-center gap-2">
              {repo.mode === 'demo' && <Badge tone="amber">Demo</Badge>}
              <Link to="/welcome" aria-label="Change campus" className="grid size-10 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur">
                <Icon name="Swap" size={20} />
              </Link>
            </div>
          </div>

          <h1 className="mt-6 text-[28px] leading-[1.1] font-extrabold tracking-tight">
            {g}
          </h1>
          <p className="mt-1 text-sm text-white/75">Home-cooked plates from cooks on {campus.shortName}.</p>
        </div>
      </header>

      {/* Search pill overlapping the hero */}
      <div className="container-app relative z-10 -mt-7 lg:hidden">
        <Link to="/search" className="flex h-14 items-center gap-3 rounded-2xl bg-white px-4 text-[15px] text-stone-400 shadow-lift">
          <Icon name="Search" size={22} className="text-brand-600" />
          <span className="flex-1">Search sadza, rice, muffins…</span>
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Icon name="Filter" size={18} />
          </span>
        </Link>
      </div>

      {/* ───── Hero (laptops) ───── */}
      <div className="container-app hidden pt-8 lg:block">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm font-bold text-brand-700">{campus.name}</p>
            <h1 className="mt-1 text-4xl font-extrabold tracking-tight">
              {g}
            </h1>
          </div>
          <Link to="/welcome" className="flex items-center gap-2 text-sm font-bold text-stone-600 hover:text-ink">
            <Icon name="Swap" size={18} />
            Change campus
          </Link>
        </div>
      </div>

      {/* Promo banners */}
      <div className="no-scrollbar mt-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 sm:px-6 lg:container-app lg:mt-6 lg:grid lg:grid-cols-3 lg:overflow-visible">
        {promos.map((p) => {
          const inner = (
            <div className="group relative h-40 w-[82vw] max-w-sm shrink-0 snap-start overflow-hidden rounded-3xl p-5 text-white lg:w-auto lg:max-w-none">
              <img src={p.img} alt="" loading="lazy" className="absolute inset-0 -z-0 size-full object-cover transition duration-700 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/50 to-black/0" />
              <div className="relative">
                <span className="grid size-9 place-items-center rounded-xl bg-white/20 backdrop-blur">
                  <Icon name={p.icon} set="bold" size={18} />
                </span>
                <p className="mt-3 max-w-[70%] text-lg leading-tight font-extrabold">{p.title}</p>
                <p className="mt-1 max-w-[65%] text-xs text-white/80">{p.body}</p>
              </div>
            </div>
          )
          return p.to ? (
            <Link key={p.title} to={p.to} className="shrink-0 lg:shrink">
              {inner}
            </Link>
          ) : (
            <div key={p.title} className="shrink-0 lg:shrink">
              {inner}
            </div>
          )
        })}
      </div>

      {/* Categories */}
      <section className="mt-7 container-app">
        <SectionTitle title="What are you craving?" />
        <div className="grid grid-cols-3 gap-3 sm:gap-4 md:grid-cols-6">
          {categories.map((c) => {
            const active = c === cat
            return (
              <button
                key={c}
                onClick={() => setCat(c)}
                aria-pressed={active}
                className={`group relative aspect-square overflow-hidden rounded-3xl text-left transition duration-300 ${
                  active ? 'shadow-lift ring-[3px] ring-brand-600 ring-offset-2 ring-offset-canvas' : 'shadow-soft hover:-translate-y-0.5 hover:shadow-lift'
                }`}
              >
                <img src={categoryPhoto[c]} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105" />
                <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 to-transparent" />
                {active && (
                  <span className="absolute top-2 right-2 grid size-6 animate-pop place-items-center rounded-full bg-brand-600 text-white shadow-lift">
                    <Icon name="TickSquare" set="bold" size={14} />
                  </span>
                )}
                <span className="absolute bottom-2.5 left-3 text-sm font-extrabold text-white drop-shadow sm:bottom-3 sm:text-base">{c}</span>
              </button>
            )
          })}
        </div>

        <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <span className="flex shrink-0 items-center gap-1.5 pr-1 text-xs font-bold text-muted">
            <Icon name="Wallet" size={16} /> Budget
          </span>
          {budgets.map((b, i) => (
            <button
              key={b.label}
              onClick={() => setBudget(i)}
              aria-pressed={i === budget}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${
                i === budget ? 'bg-ink text-white shadow-soft' : 'bg-white text-stone-700 ring-1 ring-stone-200 hover:ring-stone-300'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </section>

      {/* Dishes */}
      <section className="mt-8 container-app">
        <SectionTitle title="Cooking right now" subtitle="Plates are limited. When they're gone, they're gone." />
        {dishes.length ? (
          <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
            {dishes.slice(0, 10).map((m) => (
              <DishTile key={m.id} item={m} onAdd={addItem} className="w-44 sm:w-52 lg:w-auto" />
            ))}
          </div>
        ) : (
          <div className="card flex items-center gap-3 p-4 text-sm text-muted">
            <Icon name="InfoCircle" size={20} className="text-stone-400" />
            Nothing matches right now. Try another price or category.
          </div>
        )}
      </section>

      {/* Cooks */}
      <section className="mt-9 container-app">
        <SectionTitle title="Kitchens near you" subtitle={`${visibleCooks.filter(repo.isOpenNow).length} open now on ${campus.shortName}`} />
        {visibleCooks.length ? (
          <div className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
            {visibleCooks.map((c) => (
              <CookCard key={c.id} cook={c} dropSpotId={dropSpotId} />
            ))}
          </div>
        ) : (
          <EmptyState icon="Search" title="No cooks match">
            Try a different filter.
          </EmptyState>
        )}
      </section>

      {/* Cook CTA */}
      <section className="mt-10 container-app">
        <Link to="/cook/apply" className="group relative block overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-10">
          <img src={scenePhoto.cookFire} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-90 transition duration-700 group-hover:scale-105" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/60 to-black/10" />
          <div className="relative">
            <p className="text-xs font-extrabold tracking-wider text-ember-400 uppercase">For cooks</p>
            <p className="mt-1 max-w-md text-2xl leading-tight font-extrabold sm:text-3xl">Earn from your kitchen</p>
            <p className="mt-2 max-w-sm text-sm text-white/80">Sell plates to students on {campus.shortName}. You set the menu, prices and hours.</p>
            <span className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-ink transition group-hover:bg-ember-400">
              Apply now <Icon name="ArrowRight" size={16} />
            </span>
          </div>
        </Link>
      </section>

      <DropSpotPicker open={spotOpen} onClose={() => setSpotOpen(false)} />
      {sheet}
    </div>
  )
}
