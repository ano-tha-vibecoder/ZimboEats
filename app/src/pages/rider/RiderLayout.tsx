import { Link, NavLink, Outlet, ScrollRestoration } from 'react-router'
import { repo } from '../../data/repo'
import { Icon, type IconName } from '../../components/Icon'
import { MobileTabBar } from '../../components/Layout'
import { Badge, Logo, OfflineBanner } from '../../components/ui'

const riderTabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/rider', label: 'Jobs', icon: 'Discovery' },
  { to: '/rider/earnings', label: 'Earnings', icon: 'Wallet' },
]

/** Rider shell. Phones: bottom tabs. Laptops: left sidebar. */
export default function RiderLayout() {
  return (
    <div className="min-h-dvh lg:flex">
      <ScrollRestoration />
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-white/5 bg-ink p-5 text-white lg:flex">
        <Link to="/">
          <Logo light />
        </Link>
        <p className="mt-8 mb-2 px-3 text-[11px] font-bold tracking-wider text-white/40 uppercase">Rider</p>
        <nav className="space-y-1">
          {riderTabs.map((t) => (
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
      <MobileTabBar items={riderTabs} />
    </div>
  )
}
