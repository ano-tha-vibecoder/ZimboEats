import { Link } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { prettyPhone, normaliseZwPhone } from '../../lib/format'
import { Badge, PageHeader } from '../../components/ui'

export default function Me() {
  useDbVersion()
  const s = useSession()
  const campus = repo.campuses().find((c) => c.id === s.campusId)
  const phone = normaliseZwPhone(s.buyerPhone)
  const auth = repo.auth()
  const myCook = repo.myCook()

  const rows = [
    { to: '/welcome', label: 'Campus', value: campus?.shortName ?? 'Choose' },
    { to: '/orders', label: 'My orders', value: '' },
    myCook
      ? { to: '/cook', label: `🔔 My kitchen: ${myCook.displayName}`, value: myCook.status === 'APPROVED' ? '' : 'pending' }
      : { to: '/cook/apply', label: '👩🏾‍🍳 Sell food on Zimbo Eats', value: '' },
    ...(repo.mode === 'demo' ? [{ to: '/cook', label: '🔔 Cook dashboard (demo)', value: '' }] : []),
    ...(auth.isAdmin ? [{ to: '/admin', label: '🛡️ Admin', value: '' }] : []),
  ]

  return (
    <div>
      <PageHeader title="Me" />
      <section className="bg-white p-4">
        <p className="text-lg font-bold">{s.buyerName || 'Hi there 👋🏾'}</p>
        <p className="text-sm text-stone-600">{phone ? prettyPhone(phone) : 'Your details are saved when you place your first order.'}</p>
        {repo.mode === 'live' && (
          <p className="mt-2 text-xs text-stone-500">
            {auth.isAnonymous ? (
              <>Ordering as a guest on this phone. Your orders stay on this device.</>
            ) : (
              <>
                Signed in as {auth.email} {auth.isAdmin && <Badge tone="blue">Admin</Badge>}
              </>
            )}
          </p>
        )}
      </section>
      <ul className="mt-3 divide-y divide-stone-100 bg-white">
        {rows.map((r) => (
          <li key={r.label}>
            <Link to={r.to} className="flex items-center justify-between px-4 py-3.5">
              <span>{r.label}</span>
              <span className="text-sm text-stone-500">{r.value} ›</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6 px-4 text-center text-xs text-stone-500">
        {repo.mode === 'demo' ? (
          <>
            <p>Prototype running on demo data in this browser.</p>
            <button
              className="mt-2 font-semibold text-red-700"
              onClick={() => {
                repo.resetDemo?.()
                localStorage.removeItem('ze.cart.v1')
                location.reload()
              }}
            >
              Reset demo data
            </button>
          </>
        ) : (
          !auth.isAnonymous && (
            <button className="font-semibold text-red-700" onClick={() => repo.signOut()}>
              Sign out
            </button>
          )
        )}
        {auth.error && <p className="mt-3 text-red-700">{auth.error}</p>}
      </div>
    </div>
  )
}
