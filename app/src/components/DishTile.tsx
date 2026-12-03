import { Link } from 'react-router'
import type { MenuItem } from '../data/types'
import { repo } from '../data/repo'
import { money } from '../lib/format'
import { dishPhoto } from '../lib/photos'
import { useCart } from '../store/cart'
import { FoodImage } from './FoodArt'
import { Icon } from './Icon'
import { AddButton, Badge, Stepper } from './ui'

/** Dish card on Home/Search: dish first, cook second (people crave dishes, not kitchens). */
export function DishTile({ item, onAdd, className = 'w-44 sm:w-52' }: { item: MenuItem; onAdd?: (m: MenuItem, from?: HTMLElement) => void; className?: string }) {
  const cook = repo.cook(item.cookId)
  const { qty, cookId, setQty } = useCart()
  const inCart = cookId === item.cookId ? qty[item.id] ?? 0 : 0
  const maxed = item.platesLeft !== null && inCart >= item.platesLeft
  const low = item.platesLeft !== null && item.platesLeft > 0 && item.platesLeft <= 5

  return (
    <Link to={`/kitchen/${item.cookId}#${item.id}`} className={`group shrink-0 ${className}`}>
      <div className="relative">
        <FoodImage photo={dishPhoto(item)} alt={item.name} zoom className="aspect-[4/3] w-full shadow-soft" rounded="rounded-3xl" />
        {low && (
          <Badge tone="white" className="absolute top-2.5 left-2.5 text-red-600">
            <Icon name="TimeCircle" set="bold" size={13} /> {item.platesLeft} left
          </Badge>
        )}
        {onAdd && (
          <div className="absolute right-2.5 bottom-2.5" onClick={(e) => e.preventDefault()}>
            {inCart ? (
              <Stepper size="sm" tone="brand" value={inCart} label={item.name} onDec={() => setQty(item.id, inCart - 1)} onInc={() => onAdd(item)} incDisabled={maxed} />
            ) : (
              <AddButton onClick={(el) => onAdd(item, el)} label={`Add ${item.name}`} />
            )}
          </div>
        )}
      </div>
      <div className="px-1 pt-2.5">
        <p className="line-clamp-1 text-[15px] font-extrabold tracking-tight">{item.name}</p>
        <p className="truncate text-xs text-muted">{cook?.displayName}</p>
        <p className="mt-1 text-[15px] font-extrabold text-brand-700 tabular-nums">{money(item.price)}</p>
      </div>
    </Link>
  )
}
