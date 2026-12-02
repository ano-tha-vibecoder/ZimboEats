import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** One cart = one cook (PRD C-07: no cross-cook carts). Prices are NOT stored; they're re-read live and re-validated at checkout. */
interface CartState {
  cookId: string | null
  qty: Record<string, number> // menuItemId -> qty
  add: (cookId: string, itemId: string) => 'added' | 'conflict'
  replaceWith: (cookId: string, itemId: string) => void
  setQty: (itemId: string, qty: number) => void
  clear: () => void
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      cookId: null,
      qty: {},
      add: (cookId, itemId) => {
        const s = get()
        if (s.cookId && s.cookId !== cookId && Object.keys(s.qty).length) return 'conflict'
        set({ cookId, qty: { ...s.qty, [itemId]: (s.qty[itemId] ?? 0) + 1 } })
        return 'added'
      },
      replaceWith: (cookId, itemId) => set({ cookId, qty: { [itemId]: 1 } }),
      setQty: (itemId, qty) => {
        const next = { ...get().qty }
        if (qty <= 0) delete next[itemId]
        else next[itemId] = qty
        set({ qty: next, cookId: Object.keys(next).length ? get().cookId : null })
      },
      clear: () => set({ cookId: null, qty: {} }),
    }),
    { name: 'ze.cart.v1' },
  ),
)

export const cartCount = (qty: Record<string, number>) => Object.values(qty).reduce((a, b) => a + b, 0)
