import { useNavigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { Badge } from '../../components/ui'

/** First run: pick your campus. Campuses that aren't live yet collect waitlist demand (useful for choosing campus #2). */
export default function Welcome() {
  useDbVersion()
  const campuses = repo.campuses()
  const { setCampus, joinWaitlist, waitlist } = useSession()
  const nav = useNavigate()

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-gradient-to-b from-brand-600 to-brand-700 px-5 pt-12 pb-8 text-white">
      <div className="text-5xl" aria-hidden>
        🍲
      </div>
      <h1 className="mt-3 text-3xl font-extrabold leading-tight">
        Zimbo Eats
        <span className="block text-lg font-medium text-brand-100">Home-cooked food from students & cooks near your campus.</span>
      </h1>
      <ul className="mt-5 space-y-1 text-sm text-brand-50">
        <li>🎓 Cheap, student-sized prices</li>
        <li>🚪 Dropped at your hostel, library or gate, or collect it yourself</li>
        <li>💵 Pay cash, EcoCash or InnBucks</li>
      </ul>

      <h2 className="mt-8 mb-2 text-sm font-semibold uppercase tracking-wide text-brand-100">Choose your campus</h2>
      <div className="space-y-2">
        {campuses.map((c) => {
          const waiting = waitlist.includes(c.id)
          return (
            <button
              key={c.id}
              onClick={() => {
                if (c.isLive) {
                  setCampus(c.id)
                  nav('/', { replace: true })
                } else {
                  joinWaitlist(c.id)
                  void repo.joinWaitlist(c.id).catch(() => {})
                }
              }}
              className="flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-left text-stone-900"
            >
              <span>
                <span className="block font-bold">{c.shortName}</span>
                <span className="block text-xs text-stone-600">
                  {c.name} · {c.town}
                </span>
              </span>
              {c.isLive ? (
                <Badge tone="green">Live</Badge>
              ) : waiting ? (
                <Badge tone="amber">✓ We'll tell you</Badge>
              ) : (
                <Badge>Notify me</Badge>
              )}
            </button>
          )
        })}
      </div>
      <p className="mt-6 text-center text-xs text-brand-100">Want to sell food on your campus? You can apply from the Me tab.</p>
    </div>
  )
}
