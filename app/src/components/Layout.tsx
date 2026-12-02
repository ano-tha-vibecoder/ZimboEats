import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { cartCount, useCart } from '../store/cart'
import { repo, useDbVersion } from '../data/repo'
import { money } from '../lib/format'
import { OfflineBanner } from './ui'

const tabs = [
  { to: '/', label: 'Home', icon: '🏠' },
  { to: '/search', label: 'Search', icon: '🔎' },
  { to: '/orders', label: 'Orders', icon: '🧾' },
  { to: '/me', label: 'Me', icon: '👤' },
]

/** Buyer shell: content, floating cart bar, bottom tab bar. Max width keeps it phone-shaped on desktop. */
export function BuyerLayout() {
  useDbVersion()
  const { cookId, qty } = useCart()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const count = cartCount(qty)
  const cook = cookId ? repo.cook(cookId) : undefined
  const subtotal = cookId
    ? repo.menuFor(cookId).reduce((s, m) => s + (qty[m.id] ?? 0) * m.price, 0)
    : 0
  const hideCartBar = ['/cart', '/checkout'].includes(pathname) || pathname.startsWith('/order/')

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-stone-50 shadow-sm">
      <OfflineBanner />
      <main className="flex-1 pb-36">
        <Outlet />
      </main>

      {count > 0 && cook && !hideCartBar && (
        <button
          onClick={() => nav('/cart')}
          className="fixed bottom-[4.25rem] left-1/2 z-30 flex w-[calc(100%-1.5rem)] max-w-[26rem] -translate-x-1/2 items-center justify-between rounded-2xl bg-brand-600 px-4 py-3 text-white shadow-lg"
        >
          <span className="grid size-7 place-items-center rounded-full bg-white/20 text-sm font-bold">{count}</span>
          <span className="text-sm font-semibold">View cart · {cook.displayName}</span>
          <span className="text-sm font-bold">{money(subtotal)}</span>
        </button>
      )}

      <nav className="fixed bottom-0 left-1/2 z-30 grid w-full max-w-md -translate-x-1/2 grid-cols-4 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center py-2 text-[11px] font-medium ${isActive ? 'text-brand-700' : 'text-stone-500'}`
            }
          >
            <span className="text-lg" aria-hidden>
              {t.icon}
            </span>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export function CookLayout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-stone-50 shadow-sm">
      <OfflineBanner />
      <Outlet />
      <nav className="sticky bottom-0 z-30 grid grid-cols-3 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)]">
        {[
          { to: '/cook', label: 'Orders', icon: '🔔' },
          { to: '/cook/menu', label: "Today's menu", icon: '📋' },
          { to: '/cook/earnings', label: 'Earnings', icon: '💵' },
        ].map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end
            className={({ isActive }) =>
              `flex flex-col items-center py-2 text-[11px] font-medium ${isActive ? 'text-brand-700' : 'text-stone-500'}`
            }
          >
            <span className="text-lg" aria-hidden>
              {t.icon}
            </span>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
