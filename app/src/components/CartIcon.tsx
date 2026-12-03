import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

/**
 * The shopping-cart icon (Iconly "Buy"). Wiggles and pops its badge whenever the item count goes up,
 * and is the landing target for the fly-to-cart animation.
 */
export function CartIcon({ count, size = 22, className = '', badgeClass = 'bg-ember-500 text-white' }: { count: number; size?: number; className?: string; badgeClass?: string }) {
  const [bump, setBump] = useState(0)
  const prev = useRef(count)
  useEffect(() => {
    if (count > prev.current) {
      // let the flying photo land first, then react
      const t = setTimeout(() => setBump((b) => b + 1), 650)
      prev.current = count
      return () => clearTimeout(t)
    }
    prev.current = count
  }, [count])

  return (
    <span data-cart-target className={`relative inline-grid place-items-center ${className}`}>
      <span key={bump} className={bump ? 'animate-cart-bump' : ''}>
        <Icon name="Buy" set="bold" size={size} />
      </span>
      {count > 0 && (
        <span
          key={`b${bump}`}
          className={`absolute -top-2 -right-2 grid h-5 min-w-5 animate-pop place-items-center rounded-full px-1 text-[10px] font-extrabold tabular-nums ring-2 ring-white ${badgeClass}`}
        >
          {count}
        </span>
      )}
    </span>
  )
}
