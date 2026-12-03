import { useNavigate } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { scenePhoto } from '../../lib/photos'
import { Icon, type IconName } from '../../components/Icon'
import { Badge, Logo } from '../../components/ui'

const perks: { icon: IconName; text: string }[] = [
  { icon: 'Wallet', text: 'Cheap, student-sized prices' },
  { icon: 'Location', text: 'Dropped at your hostel, library or gate, or collect it yourself' },
  { icon: 'Discount', text: 'Pay cash, EcoCash or InnBucks. No service fees' },
]

/** First run: pick your campus. Campuses that aren't live yet collect waitlist demand. */
export default function Welcome() {
  useDbVersion()
  const campuses = repo.campuses()
  const { setCampus, joinWaitlist, waitlist } = useSession()
  const nav = useNavigate()

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-2">
      {/* Photo hero */}
      <div className="relative isolate overflow-hidden px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-24 text-white lg:flex lg:min-h-dvh lg:flex-col lg:justify-end lg:p-14">
        <img src={scenePhoto.spread} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/30 via-black/55 to-brand-900/95" />
        <Logo light className="lg:absolute lg:top-12 lg:left-14" />
        <h1 className="mt-16 max-w-md text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-5xl lg:mt-0">Home-cooked food, near your campus.</h1>
        <p className="mt-3 max-w-md text-white/80">Order plates from student and local cooks. Fresh, cheap and close by.</p>
        <ul className="mt-6 space-y-3">
          {perks.map((p) => (
            <li key={p.text} className="flex items-center gap-3 text-sm">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 backdrop-blur">
                <Icon name={p.icon} set="bold" size={18} />
              </span>
              {p.text}
            </li>
          ))}
        </ul>
      </div>

      {/* Campus picker */}
      <div className="relative -mt-12 rounded-t-[2rem] bg-canvas px-5 pt-7 pb-10 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:rounded-none lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <h2 className="text-2xl font-extrabold tracking-tight">Choose your campus</h2>
          <p className="mt-1 text-sm text-muted">We're live at CUT. Tap another campus to get told when we launch there.</p>
          <div className="mt-5 space-y-2">
            {campuses.map((c, i) => {
              const waiting = waitlist.includes(c.id)
              return (
                <button
                  key={c.id}
                  style={{ animationDelay: `${i * 40}ms` }}
                  onClick={() => {
                    if (c.isLive) {
                      setCampus(c.id)
                      nav('/', { replace: true })
                    } else {
                      joinWaitlist(c.id)
                      void repo.joinWaitlist(c.id).catch(() => {})
                    }
                  }}
                  className={`flex w-full animate-fade-up items-center gap-3 rounded-2xl p-3 text-left transition ${
                    c.isLive ? 'bg-white shadow-soft ring-2 ring-brand-500 hover:shadow-lift' : 'bg-white ring-1 ring-stone-200 hover:ring-stone-300'
                  }`}
                >
                  <span className={`grid size-12 shrink-0 place-items-center rounded-xl text-xs font-extrabold ${c.isLive ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-600'}`}>
                    {c.shortName}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-extrabold">{c.name}</span>
                    <span className="block text-xs text-muted">{c.town}</span>
                  </span>
                  {c.isLive ? (
                    <span className="flex items-center gap-1 text-sm font-bold text-brand-700">
                      Order <Icon name="ArrowRight" size={16} />
                    </span>
                  ) : waiting ? (
                    <Badge tone="amber">We'll tell you</Badge>
                  ) : (
                    <Badge>
                      <Icon name="Notification" size={12} /> Notify me
                    </Badge>
                  )}
                </button>
              )
            })}
          </div>
          <p className="mt-6 text-center text-xs text-muted">Want to sell food on your campus? You can apply from the Profile tab.</p>
        </div>
      </div>
    </div>
  )
}
