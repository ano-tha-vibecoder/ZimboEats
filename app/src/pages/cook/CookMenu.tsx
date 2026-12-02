import { repo, useDbVersion } from '../../data/repo'
import { useActiveCook } from './useActiveCook'
import { money } from '../../lib/format'
import { CookSwitcher } from './CookOrders'

/** "Today's menu": the cook's daily routine. Set how many plates you cooked and flip items on/off. */
export default function CookMenu() {
  useDbVersion()
  const { cook, gate } = useActiveCook()
  if (!cook) return <div className="flex-1">{gate}</div>
  const menu = repo.menuFor(cook.id)

  return (
    <div className="flex-1">
      <header className="flex items-center justify-between bg-stone-900 px-4 py-4 text-white">
        <div>
          <p className="text-xs text-stone-300">Today's menu</p>
          <p className="font-bold">{cook.displayName}</p>
        </div>
        <CookSwitcher />
      </header>
      <p className="px-4 pt-3 text-sm text-stone-600">
        Set how many plates you've cooked. When it hits 0, buyers see <b>Sold out</b>, so you never take orders you can't fill.
      </p>
      <ul className="space-y-2 p-3">
        {menu.map((m) => (
          <li key={m.id} className="rounded-2xl bg-white p-3 ring-1 ring-stone-200">
            <div className="flex items-center gap-3">
              <span className="text-3xl" aria-hidden>
                {m.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{m.name}</p>
                <p className="text-sm text-stone-600">{money(m.price)}</p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <span className={m.available ? 'text-brand-700' : 'text-stone-500'}>{m.available ? 'On' : 'Off'}</span>
                <input
                  type="checkbox"
                  className="size-6 accent-brand-600"
                  checked={m.available}
                  onChange={(e) => repo.updateMenuItem(m.id, { available: e.target.checked })}
                  aria-label={`${m.name} available`}
                />
              </label>
            </div>
            <div className="mt-2 flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2">
              <span className="text-sm">Plates left</span>
              {m.platesLeft === null ? (
                <button className="text-sm font-semibold text-brand-700" onClick={() => repo.updateMenuItem(m.id, { platesLeft: 10 })}>
                  Unlimited · set a limit
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button className="size-9 rounded-full bg-white text-lg ring-1 ring-stone-300" onClick={() => repo.updateMenuItem(m.id, { platesLeft: Math.max(0, m.platesLeft! - 1) })} aria-label="One less">
                    −
                  </button>
                  <span className="w-8 text-center font-bold">{m.platesLeft}</span>
                  <button className="size-9 rounded-full bg-white text-lg ring-1 ring-stone-300" onClick={() => repo.updateMenuItem(m.id, { platesLeft: m.platesLeft! + 1 })} aria-label="One more">
                    +
                  </button>
                  <button className="ml-1 text-xs text-stone-500" onClick={() => repo.updateMenuItem(m.id, { platesLeft: null })}>
                    ∞
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="px-4 pb-4 text-xs text-stone-500">Adding new dishes and photos comes with the real backend (next stage).</p>
    </div>
  )
}
