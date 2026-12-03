import { useState } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router'
import { useCartSummary } from '../store/useCartSummary'
import { useSession } from '../store/session'
import { repo, useDbVersion } from '../data/repo'
import { money } from '../lib/format'
import { Icon, type IconName } from './Icon'
import { DropSpotPicker } from './DropSpotPicker'
import { CartIcon } from './CartIcon'
import { Badge, Logo, OfflineBanner } from './ui'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Home', icon: 'Home' },
  { to: '/search', label: 'Search', icon: 'Search' },
  { to: '/orders', label: 'Orders', icon: 'Paper' },
  { to: '/me', label: 'Profile', icon: 'User' },
]

/** Buyer shell. Phones: content + floating cart bar + bottom tabs. Laptops: left sidebar nav + slim top bar. */
export function BuyerLayout() {
  useDbVersion()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const { count, cook, subtotal } = useCartSummary()
  const hideCartBar = ['/cart', '/checkout'].includes(pathname) || pathname.startsWith('/order/') || pathname.startsWith('/kitchen/')
  const showCartBar = count > 0 && !!cook && !hideCartBar

  return (
    <div className="min-h-dvh lg:flex">
      <ScrollRestoration />
      <BuyerSidebar />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <DesktopTopBar />
        <main className={`flex-1 ${showCartBar ? 'pb-44' : 'pb-28'} lg:pb-16`}>
          <Outlet />
        </main>
      </div>

      {showCartBar && (
        <button
          onClick={() => nav('/cart')}
          className="fixed inset-x-3 bottom-[5.25rem] z-30 flex animate-fade-up items-center gap-3 rounded-2xl bg-ink px-3 py-3 text-white shadow-lift transition active:scale-[0.99] sm:inset-x-auto sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 lg:hidden"
        >
          <span className="grid size-10 place-items-center rounded-xl bg-brand-600">
            <CartIcon count={count} size={20} badgeClass="bg-ember-500 text-white ring-ink" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="block text-sm font-extrabold">View cart</span>
            <span className="block truncate text-xs text-white/60">{cook.displayName}</span>
          </span>
          <span className="text-base font-extrabold tabular-nums">{money(subtotal)}</span>
        </button>
      )}

      <MobileTabBar items={mobileTabs} />
    </div>
  )
}

const mobileTabs: { to: string; label: string; icon: IconName | 'cart' }[] = [
  tabs[0],
  tabs[1],
  { to: '/cart', label: 'Cart', icon: 'cart' },
  tabs[2],
  tabs[3],
]

export function MobileTabBar({ items }: { items: { to: string; label: string; icon: IconName | 'cart' }[] }) {
  const { count } = useCartSummary()
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-black/5 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      aria-label="Main"
    >
      <div className="mx-auto grid max-w-xl" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/' || t.to === '/cook' || t.to === '/rider'}
            className={({ isActive }) => `group flex flex-col items-center gap-1 pt-2.5 pb-2 text-[11px] font-bold transition ${isActive ? 'text-brand-700' : 'text-stone-400'}`}
          >
            {({ isActive }) => (
              <>
                <span className={`grid h-8 w-14 place-items-center rounded-full transition ${isActive ? 'bg-brand-50' : 'group-active:bg-stone-100'}`}>
                  {t.icon === 'cart' ? (
                    <CartIcon count={count} size={22} />
                  ) : (
                    <Icon name={t.icon} set={isActive ? 'bold' : 'light'} size={22} />
                  )}
                </span>
                {t.label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

function BuyerSidebar() {
  const { count, subtotal } = useCartSummary()
  const items: { to: string; label: string; icon: IconName | 'cart' }[] = [tabs[0], tabs[1], { to: '/cart', label: 'Cart', icon: 'cart' }, tabs[2], tabs[3]]
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-black/5 bg-white p-5 lg:flex xl:w-72">
      <Link to="/" aria-label="Zimbo Eats home" className="px-2">
        <Logo />
      </Link>
      <p className="mt-8 mb-2 px-3 text-[11px] font-bold tracking-wider text-stone-400 uppercase">Menu</p>
      <nav className="space-y-1" aria-label="Main">
        {items.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-bold transition ${isActive ? 'bg-brand-600 text-white shadow-brand' : 'text-stone-600 hover:bg-stone-100 hover:text-ink'}`
            }
          >
            {({ isActive }) => (
              <>
                {t.icon === 'cart' ? (
                  <CartIcon count={count} size={20} badgeClass={isActive ? 'bg-white text-brand-700 ring-brand-600' : 'bg-ember-500 text-white'} />
                ) : (
                  <Icon name={t.icon} set={isActive ? 'bold' : 'light'} size={20} />
                )}
                <span className="flex-1">{t.label}</span>
                {t.icon === 'cart' && count > 0 && <span className={`text-xs tabular-nums ${isActive ? 'text-white/80' : 'text-muted'}`}>{money(subtotal)}</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <Link to="/cook/apply" className="group relative mt-auto block overflow-hidden rounded-3xl p-4 text-white">
        <img src="/food/cook-pot.jpg" alt="" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-105" />
        <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/10" />
        <span className="relative block pt-10">
          <span className="block text-sm font-extrabold">Can you cook?</span>
          <span className="mt-0.5 block text-xs text-white/75">Sell plates to students on campus.</span>
          <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink">
            Apply <Icon name="ArrowRight" size={14} />
          </span>
        </span>
      </Link>
      <Link to="/rider/apply" className="mt-2 flex items-center gap-3 rounded-2xl bg-stone-50 px-3 py-2.5 text-sm font-bold ring-1 ring-stone-100 transition hover:bg-stone-100">
        <span className="grid size-8 place-items-center rounded-xl bg-ink text-white">
          <Icon name="Discovery" set="bold" size={16} />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          Deliver with us
          <span className="block text-[11px] font-semibold text-muted">Earn the drop-off fee</span>
        </span>
        <Icon name="ChevronRight" size={16} className="text-muted" />
      </Link>
      {repo.mode === 'demo' && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">Prototype: demo cooks and dishes, not real kitchens.</p>
      )}
    </aside>
  )
}

/** Laptop top bar: where food goes, search, and the cart. */
function DesktopTopBar() {
  const { campusId, dropSpotId } = useSession()
  const [spotOpen, setSpotOpen] = useState(false)
  const { count, subtotal } = useCartSummary()
  const campus = repo.campuses().find((c) => c.id === campusId)
  const spot = campusId ? repo.dropSpots(campusId).find((s) => s.id === dropSpotId) : undefined

  return (
    <header className="sticky top-0 z-30 hidden border-b border-black/5 bg-canvas/85 backdrop-blur-xl lg:block">
      <div className="container-app flex h-18 items-center gap-4">
        {campus && (
          <button onClick={() => setSpotOpen(true)} className="flex items-center gap-2 rounded-2xl bg-white py-2 pr-3 pl-2 text-left shadow-soft ring-1 ring-black/5 transition hover:shadow-lift">
            <span className="grid size-8 place-items-center rounded-xl bg-brand-50 text-brand-600">
              <Icon name="Location" set="bold" size={18} />
            </span>
            <span className="leading-tight">
              <span className="block text-[11px] font-semibold text-muted">{campus.shortName} · Drop-off at</span>
              <span className="block text-sm font-extrabold">{spot?.name ?? 'Choose your spot'}</span>
            </span>
            <Icon name="ChevronDown" size={16} className="text-muted" />
          </button>
        )}
        <Link to="/search" className="flex h-12 flex-1 items-center gap-3 rounded-2xl bg-white px-4 text-sm text-stone-400 shadow-soft ring-1 ring-black/5 transition hover:shadow-lift">
          <Icon name="Search" size={20} className="text-brand-600" />
          Search sadza, rice bowls, muffins, cooks…
        </Link>
        <Link to="/cart" className="flex h-12 items-center gap-3 rounded-2xl bg-ink pr-4 pl-3 text-sm font-bold text-white shadow-soft transition hover:bg-black">
          <CartIcon count={count} size={20} badgeClass="bg-ember-500 text-white ring-ink" />
          {count > 0 ? money(subtotal) : 'Cart'}
        </Link>
      </div>
      <DropSpotPicker open={spotOpen} onClose={() => setSpotOpen(false)} />
    </header>
  )
}

const cookTabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/cook', label: 'Orders', icon: 'Notification' },
  { to: '/cook/menu', label: "Today's menu", icon: 'Document' },
  { to: '/cook/earnings', label: 'Earnings', icon: 'Wallet' },
]

/** Cook shell. Phones: bottom tabs. Laptops: left sidebar. */
export function CookLayout() {
  return (
    <div className="min-h-dvh lg:flex">
      <ScrollRestoration />
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-white/5 bg-ink p-5 text-white lg:flex">
        <Link to="/">
          <Logo light />
        </Link>
        <p className="mt-8 mb-2 px-3 text-[11px] font-bold tracking-wider text-white/40 uppercase">Kitchen</p>
        <nav className="space-y-1">
          {cookTabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-bold transition ${isActive ? 'bg-brand-600 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'}`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon name={t.icon} set={isActive ? 'bold' : 'light'} size={20} />
                  {t.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <Link to="/" className="mt-auto flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-bold text-white/60 hover:bg-white/5 hover:text-white">
          <Icon name="ArrowLeft" size={20} />
          Back to ordering
        </Link>
        {repo.mode === 'demo' && (
          <Badge tone="amber" className="mt-3 self-start">
            Demo data
          </Badge>
        )}
      </aside>
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col pb-24 lg:pb-0">
        <OfflineBanner />
        <Outlet />
      </div>
      <MobileTabBar items={cookTabs} />
    </div>
  )
}
