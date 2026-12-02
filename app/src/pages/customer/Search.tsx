import { useState } from 'react'
import { Link } from 'react-router'
import { repo, useDbVersion } from '../../data/repo'
import { useSession } from '../../store/session'
import { money } from '../../lib/format'
import { EmptyState, inputCls } from '../../components/ui'

const suggestions = ['sadza', 'rice', 'chips', 'chicken', 'muffin', 'magwinya']

export default function Search() {
  useDbVersion()
  const { campusId } = useSession()
  const [q, setQ] = useState('')
  const term = q.trim().toLowerCase()

  const cooks = campusId ? repo.cooksForCampus(campusId) : []
  const hits = term
    ? cooks
        .map((c) => ({
          cook: c,
          nameHit: c.displayName.toLowerCase().includes(term) || c.tags.some((t) => t.toLowerCase().includes(term)),
          items: repo.menuFor(c.id).filter((m) => `${m.name} ${m.description} ${m.category}`.toLowerCase().includes(term)),
        }))
        .filter((r) => r.nameHit || r.items.length)
    : []

  return (
    <div>
      <div className="sticky top-0 z-10 bg-white p-3 shadow-sm">
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search dishes or cooks…"
          className={inputCls}
          aria-label="Search dishes or cooks"
        />
        {!term && (
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} onClick={() => setQ(s)} className="rounded-full bg-stone-100 px-3 py-1 text-sm">
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {term && !hits.length && (
        <EmptyState emoji="🔎" title={`No results for “${q}”`}>
          Try a simpler word, like “rice” or “chips”.
        </EmptyState>
      )}

      <div className="space-y-3 p-3">
        {hits.map(({ cook, items }) => (
          <Link key={cook.id} to={`/kitchen/${cook.id}`} className="block rounded-2xl bg-white p-3 ring-1 ring-stone-200">
            <p className="font-semibold">
              {cook.emoji} {cook.displayName}
              {!repo.isOpenNow(cook) && <span className="ml-2 text-xs font-normal text-stone-500">Closed</span>}
            </p>
            {items.map((m) => (
              <p key={m.id} className="mt-1 flex justify-between text-sm text-stone-700">
                <span>
                  {m.emoji} {m.name}
                  {(!m.available || m.platesLeft === 0) && <span className="text-stone-400"> · sold out</span>}
                </span>
                <span className="font-semibold">{money(m.price)}</span>
              </p>
            ))}
          </Link>
        ))}
      </div>
    </div>
  )
}
