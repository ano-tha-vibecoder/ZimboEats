import { Link } from 'react-router'
import type { MenuItem } from '../data/types'
import { repo } from '../data/repo'
import { money } from '../lib/format'
import { PlatesLeft } from './PlatesLeft'

/** Horizontal-scroll dish card on Home: dish first, cook second (people crave dishes, not kitchens). */
export function DishTile({ item }: { item: MenuItem }) {
  const cook = repo.cook(item.cookId)
  return (
    <Link to={`/kitchen/${item.cookId}#${item.id}`} className="w-36 shrink-0 rounded-2xl bg-white p-2 ring-1 ring-stone-200">
      <div className="grid h-24 place-items-center rounded-xl bg-gradient-to-br from-amber-50 to-brand-50 text-5xl" aria-hidden>
        {item.emoji}
      </div>
      <p className="mt-2 line-clamp-2 text-sm leading-tight font-semibold">{item.name}</p>
      <p className="truncate text-xs text-stone-500">{cook?.displayName}</p>
      <div className="mt-1 flex items-center justify-between">
        <span className="text-sm font-bold">{money(item.price)}</span>
        <PlatesLeft n={item.platesLeft} compact />
      </div>
    </Link>
  )
}
