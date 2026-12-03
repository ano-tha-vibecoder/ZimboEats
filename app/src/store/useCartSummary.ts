import { repo } from '../data/repo'
import { cartCount, useCart } from './cart'

/** Item count, cook and live subtotal for the current cart. */
export function useCartSummary() {
  const { cookId, qty } = useCart()
  const count = cartCount(qty)
  const cook = cookId ? repo.cook(cookId) : undefined
  const subtotal = cookId ? repo.menuFor(cookId).reduce((s, m) => s + (qty[m.id] ?? 0) * m.price, 0) : 0
  return { count, cook, subtotal }
}
