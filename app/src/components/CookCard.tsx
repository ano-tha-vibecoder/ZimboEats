import { Link } from 'react-router'
import type { Cook } from '../data/types'
import { repo } from '../data/repo'
import { money } from '../lib/format'
import { Badge, Stars } from './ui'

export function CookCard({ cook, dropSpotId }: { cook: Cook; dropSpotId: string | null }) {
  const open = repo.isOpenNow(cook)
  const opt = dropSpotId ? cook.delivery.find((d) => d.dropSpotId === dropSpotId) : undefined
  const menu = repo.menuFor(cook.id).filter((m) => m.available)
  const cheapest = menu.length ? Math.min(...menu.map((m) => m.price)) : null

  return (
    <Link
      to={`/kitchen/${cook.id}`}
      className={`flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-stone-200 transition hover:ring-brand-500 ${open ? '' : 'opacity-60'}`}
    >
      <div className="grid size-20 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-50 to-brand-50 text-4xl" aria-hidden>
        {cook.emoji}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate font-semibold">{cook.displayName}</h3>
          <Stars value={repo.rating(cook)} />
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {cook.isVerified && <Badge tone="green">✓ Verified</Badge>}
          {cook.isStudent && <Badge tone="blue">🎓 Student cook</Badge>}
          {!open && <Badge tone="stone">Closed · opens {cook.servesFrom}</Badge>}
        </div>
        <p className="mt-1 truncate text-xs text-stone-600">{cook.tags.join(' · ')}</p>
        <p className="mt-0.5 text-xs text-stone-700">
          {cheapest !== null && <>From <b>{money(cheapest)}</b> · </>}
          {opt ? (
            <>
              {opt.fee === 0 ? 'Free drop-off' : `${money(opt.fee)} drop-off`} · ~{opt.etaMinutes} min
            </>
          ) : dropSpotId ? (
            <span className="text-amber-700">Pickup only to your spot</span>
          ) : (
            'Delivers on campus'
          )}
        </p>
      </div>
    </Link>
  )
}
