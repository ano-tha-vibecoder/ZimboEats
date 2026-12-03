import { Link } from 'react-router'
import type { Cook } from '../data/types'
import { repo } from '../data/repo'
import { money } from '../lib/format'
import { FoodImage } from './FoodArt'
import { cookPhoto, dishPhoto } from '../lib/photos'
import { Icon } from './Icon'
import { Badge, Stars } from './ui'

/** Kitchen card: big cover, then name / rating / ETA / fee, like the store cards in Uber Eats or Mr D. */
export function CookCard({ cook, dropSpotId }: { cook: Cook; dropSpotId: string | null }) {
  const open = repo.isOpenNow(cook)
  const opt = dropSpotId ? cook.delivery.find((d) => d.dropSpotId === dropSpotId) : undefined
  const menu = repo.menuFor(cook.id).filter((m) => m.available)
  const cheapest = menu.length ? Math.min(...menu.map((m) => m.price)) : null
  const showcase = menu.length > 2 ? menu.slice(1, 3) : []

  return (
    <Link to={`/kitchen/${cook.id}`} className="group block animate-fade-up">
      <div className="relative overflow-hidden rounded-3xl">
        <div className={`grid aspect-[16/9] grid-cols-3 grid-rows-2 gap-0.5 bg-white transition duration-500 group-hover:scale-[1.03] ${open ? '' : 'grayscale-[60%]'}`}>
          <FoodImage photo={cookPhoto(cook)} alt={cook.displayName} rounded="" className={`row-span-2 h-full ${showcase.length ? 'col-span-2' : 'col-span-3'}`} />
          {showcase.map((m) => (
            <FoodImage key={m.id} photo={dishPhoto(m)} alt={m.name} tag={false} rounded="" className="h-full" />
          ))}
        </div>
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {cook.isVerified && (
            <Badge tone="white">
              <Icon name="ShieldDone" set="bold" size={13} className="text-brand-600" /> Verified
            </Badge>
          )}
          {cook.isStudent && (
            <Badge tone="white">
              <Icon name="People" set="bold" size={13} className="text-sky-600" /> Student cook
            </Badge>
          )}
        </div>
        {opt && open && (
          <div className="absolute right-3 bottom-3 rounded-2xl bg-white px-3 py-1.5 text-center shadow-lift">
            <span className="block text-sm leading-none font-extrabold">{opt.etaMinutes}</span>
            <span className="block text-[10px] font-semibold text-muted">min</span>
          </div>
        )}
        {!open && (
          <div className="absolute inset-0 grid place-items-center bg-ink/45 backdrop-blur-[1px]">
            <span className="rounded-full bg-white px-4 py-2 text-sm font-extrabold shadow-lift">
              {cook.acceptingOrders ? `Opens at ${cook.servesFrom}` : 'Not cooking right now'}
            </span>
          </div>
        )}
      </div>

      <div className="px-1 pt-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate text-base font-extrabold tracking-tight">{cook.displayName}</h3>
          <Stars value={repo.rating(cook)} count={cook.ratingCount || undefined} className="shrink-0 pt-0.5" />
        </div>
        <p className="truncate text-sm text-muted">{cook.tags.join(' · ')}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-stone-600">
          {opt ? (
            <>
              <span className="inline-flex items-center gap-1">
                <Icon name="Discovery" size={15} className="text-brand-600" />
                {opt.fee === 0 ? 'Free drop-off' : `${money(opt.fee)} drop-off`}
              </span>
              <span className="inline-flex items-center gap-1">
                <Icon name="TimeCircle" size={15} className="text-brand-600" />~{opt.etaMinutes} min
              </span>
            </>
          ) : dropSpotId ? (
            <span className="inline-flex items-center gap-1 text-amber-700">
              <Icon name="InfoCircle" size={15} />
              Collect only for your spot
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Icon name="Discovery" size={15} className="text-brand-600" />
              Delivers on campus
            </span>
          )}
          {cheapest !== null && (
            <span className="inline-flex items-center gap-1">
              <Icon name="Wallet" size={15} className="text-brand-600" />
              From {money(cheapest)}
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
