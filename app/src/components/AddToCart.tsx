import { useState } from 'react'
import type { MenuItem } from '../data/types'
import { repo } from '../data/repo'
import { useCart } from '../store/cart'
import { Button, Sheet } from './ui'

/** Add-to-cart with the "one cook per order" rule (PRD C-07). Render `sheet` once in the page. */
export function useAddToCart() {
  const { add, replaceWith, cookId } = useCart()
  const [pending, setPending] = useState<MenuItem | null>(null)

  const addItem = (item: MenuItem) => {
    if (add(item.cookId, item.id) === 'conflict') setPending(item)
    else navigator.vibrate?.(15)
  }

  const current = cookId ? repo.cook(cookId) : undefined
  const sheet = (
    <Sheet open={!!pending} onClose={() => setPending(null)} title="Start a new cart?">
      <p className="text-sm text-stone-700">
        Your cart has food from <b>{current?.displayName}</b>. Each order comes from one cook, so they can cook and deliver it
        together.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button tone="secondary" onClick={() => setPending(null)}>
          Keep my cart
        </Button>
        <Button
          onClick={() => {
            if (pending) replaceWith(pending.cookId, pending.id)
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
