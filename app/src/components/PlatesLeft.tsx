export function PlatesLeft({ n, compact }: { n: number | null; compact?: boolean }) {
  if (n === null) return null
  if (n <= 0) return <span className="text-xs font-semibold text-stone-500">Sold out</span>
  if (n <= 5) return <span className="text-xs font-semibold text-red-600">{compact ? `${n} left` : `Only ${n} plates left`}</span>
  return compact ? null : <span className="text-xs text-stone-500">{n} plates left</span>
}
