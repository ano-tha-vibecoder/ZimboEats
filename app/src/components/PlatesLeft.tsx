export function PlatesLeft({ n, compact }: { n: number | null; compact?: boolean }) {
  if (n === null) return null
  if (n <= 0) return <span className="text-xs font-bold text-stone-400">Sold out</span>
  if (n <= 5)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">
        {compact ? `${n} left` : `Only ${n} plates left`}
      </span>
    )
  return compact ? null : <span className="text-xs font-medium text-muted">{n} plates left</span>
}
