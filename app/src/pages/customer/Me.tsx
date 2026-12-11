import { useState } from 'react'
import { Link } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { photoCredits } from '../../data/photoCredits'
import { useSession } from '../../store/session'
import { prettyPhone, normaliseZwPhone } from '../../lib/format'
import { Icon, type IconName } from '../../components/Icon'
import { Badge, PageHeader, Sheet } from '../../components/ui'
import { EmailSignIn } from '../../components/EmailSignIn'
import { PushPrompt } from '../../components/PushPrompt'

export default function Me() {
  useDbVersion()
  const s = useSession()
  const [credits, setCredits] = useState(false)
  const campus = repo.campuses().find((c) => c.id === s.campusId)
  const phone = normaliseZwPhone(s.buyerPhone || repo.profile()?.phone || '')
  const auth = repo.auth()
  const myCook = repo.myCook()
  const myRider = repo.mode === 'live' ? repo.myRider() : undefined
  const profile = repo.profile()
  const displayName = s.buyerName || profile?.fullName || ''
  const orderCount = repo.mode === 'live' ? repo.myOrders([]).length : s.myOrderIds.length
  const initials = (displayName || 'Guest').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()

  const rows: { to: string; label: string; value?: string; icon: IconName; tint: string }[] = [
    { to: '/orders', label: 'My orders', value: orderCount ? String(orderCount) : '', icon: 'Paper', tint: 'bg-brand-50 text-brand-700' },
    { to: '/welcome', label: 'Campus', value: campus?.shortName ?? 'Choose', icon: 'Location', tint: 'bg-ember-50 text-ember-600' },
    myCook
      ? { to: '/cook', label: `My kitchen: ${myCook.displayName}`, value: myCook.status === 'APPROVED' ? '' : 'pending', icon: 'Work', tint: 'bg-sky-50 text-sky-700' }
      : { to: '/cook/apply', label: 'Sell food on Zimbo Eats', icon: 'Work', tint: 'bg-sky-50 text-sky-700' },
    myRider
      ? { to: '/rider', label: 'Rider app', value: myRider.status === 'APPROVED' ? (myRider.isOnline ? 'online' : '') : 'pending', icon: 'Discovery', tint: 'bg-stone-100 text-ink' }
      : { to: '/rider/apply', label: 'Deliver with Zimbo Eats', icon: 'Discovery', tint: 'bg-stone-100 text-ink' },
    ...(repo.mode === 'demo' ? [{ to: '/rider', label: 'Rider app (demo)', icon: 'Discovery' as IconName, tint: 'bg-violet-50 text-violet-700' }] : []),
    ...(repo.mode === 'demo' ? [{ to: '/cook', label: 'Cook dashboard (demo)', icon: 'Notification' as IconName, tint: 'bg-violet-50 text-violet-700' }] : []),
    ...(auth.isAdmin ? [{ to: '/admin', label: 'Admin', icon: 'ShieldDone' as IconName, tint: 'bg-stone-100 text-stone-700' }] : []),
  ]

  return (
    <div>
      <PageHeader title="Profile" />
      <div className="container-app mt-2 max-w-2xl lg:mx-0">
        <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 to-brand-900 p-6 text-white">
          <div className="absolute -top-12 -right-12 size-44 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-4">
            <span className="grid size-16 place-items-center rounded-2xl bg-white text-xl font-extrabold text-brand-700 shadow-lift">{initials}</span>
            <div className="min-w-0">
              <p className="truncate text-xl font-extrabold">{displayName || 'Hi there'}</p>
              <p className="text-sm text-white/75">{phone ? prettyPhone(phone) : 'Your details are saved when you place your first order.'}</p>
              {repo.mode === 'live' && (
                <p className="mt-1 text-xs text-white/70">
                  {auth.isAnonymous ? (
                    <>Not signed in.</>
                  ) : (
                    <>
                      Signed in as {auth.email} {auth.isAdmin && <Badge tone="white">Admin</Badge>}
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        </section>

        {repo.mode === 'live' && auth.isAnonymous && (
          <div className="mt-4">
            <EmailSignIn intro="Sign in with your email to order, see your orders on any phone, and get alerts." />
          </div>
        )}
        {repo.mode === 'live' && !auth.isAnonymous && (
          <div className="mt-4">
            <PushPrompt title="Get order alerts" body="Know the moment your food is accepted, on the way, or delivered, even with the app closed." />
          </div>
        )}

        <ul className="mt-4 overflow-hidden card">
          {rows.map((r, i) => (
            <li key={r.label} className={i ? 'border-t border-stone-100' : ''}>
              <Link to={r.to} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-stone-50">
                <span className={`grid size-10 place-items-center rounded-xl ${r.tint}`}>
                  <Icon name={r.icon} set="bold" size={20} />
                </span>
                <span className="flex-1 font-bold">{r.label}</span>
                {r.value && <span className="text-sm font-semibold text-muted">{r.value}</span>}
                <Icon name="ChevronRight" size={18} className="text-stone-300" />
              </Link>
            </li>
          ))}
          <li className="border-t border-stone-100">
            <button onClick={() => setCredits(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-stone-50">
              <span className="grid size-10 place-items-center rounded-xl bg-stone-100 text-stone-600">
                <Icon name="InfoCircle" set="bold" size={20} />
              </span>
              <span className="flex-1 font-bold">Photo credits</span>
              <Icon name="ChevronRight" size={18} className="text-stone-300" />
            </button>
          </li>
        </ul>

        <div className="mt-6 text-center text-xs text-muted">
          {repo.mode === 'demo' ? (
            <>
              <p>Prototype running on demo data in this browser.</p>
              <button
                className="mt-2 inline-flex items-center gap-1.5 font-bold text-red-600"
                onClick={() => {
                  repo.resetDemo?.()
                  localStorage.removeItem('ze.cart.v1')
                  location.reload()
                }}
              >
                <Icon name="Delete" size={16} /> Reset demo data
              </button>
            </>
          ) : (
            !auth.isAnonymous && (
              <button className="inline-flex items-center gap-1.5 font-bold text-red-600" onClick={() => repo.signOut()}>
                <Icon name="Logout" size={16} /> Sign out
              </button>
            )
          )}
          {auth.error && <p className="mt-3 text-red-700">{auth.error}</p>}
        </div>
      </div>

      <Sheet open={credits} onClose={() => setCredits(false)} title="Photo credits">
        <p className="mb-3 text-sm text-muted">Sample food photos from Wikimedia Commons, used under their licences. Cooks' own photos will replace them.</p>
        <ul className="space-y-2 text-xs">
          {photoCredits.map((c) => (
            <li key={c.file} className="flex items-center gap-3">
              <img src={c.file} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0">
                <a href={c.source} target="_blank" rel="noreferrer" className="block truncate font-bold text-brand-700 hover:underline">
                  {c.title}
                </a>
                <span className="block truncate text-muted">
                  {c.author} · {c.license}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  )
}
