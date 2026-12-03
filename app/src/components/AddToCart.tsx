import { useState } from 'react'
import type { MenuItem } from '../data/types'
import { repo } from '../data/repo'
import { useCart } from '../store/cart'
import { cookPhoto, dishPhoto } from '../lib/photos'
import { flyToCart } from '../lib/flyToCart'
import { FoodImage } from './FoodArt'
import { Icon } from './Icon'
import { Button, Sheet } from './ui'

/** Add-to-cart with the "one cook per order" rule (PRD C-07). Render `sheet` once in the page. */
export function useAddToCart() {
  const { add, replaceWith, cookId } = useCart()
  const [pending, setPending] = useState<{ item: MenuItem; from?: HTMLElement } | null>(null)

  const addItem = (item: MenuItem, from?: HTMLElement) => {
    if (add(item.cookId, item.id) === 'conflict') setPending({ item, from })
    else {
      flyToCart(from, dishPhoto(item).src)
      navigator.vibrate?.(15)
    }
  }

  const current = cookId ? repo.cook(cookId) : undefined
  const next = pending ? repo.cook(pending.item.cookId) : undefined
  const sheet = (
    <Sheet open={!!pending} onClose={() => setPending(null)} title="Start a new cart?">
      {current && next && (
        <div className="mb-4 flex items-center gap-3">
          <FoodImage photo={cookPhoto(current)} alt={current.displayName} tag={false} className="size-14" />
          <Icon name="ArrowRight" size={20} className="text-stone-300" />
          <FoodImage photo={cookPhoto(next)} alt={next.displayName} tag={false} className="size-14" />
        </div>
      )}
      <p className="text-[15px] text-stone-600">
        Your cart has food from <b className="text-ink">{current?.displayName}</b>. Each order comes from one cook, so they can cook and deliver it together.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button tone="secondary" onClick={() => setPending(null)}>
          Keep my cart
        </Button>
        <Button
          onClick={() => {
            if (pending) {
              replaceWith(pending.item.cookId, pending.item.id)
              flyToCart(pending.from, dishPhoto(pending.item).src)
            }
            setPending(null)
          }}
        >
          Start new cart
        </Button>
      </div>
    </Sheet>
  )
  return { addItem, sheet }
}
