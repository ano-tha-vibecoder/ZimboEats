import { repo, useDbVersion } from '../../data/repo'
import { useActiveCook } from './useActiveCook'
import { money } from '../../lib/format'
import { CookSwitcher } from './CookOrders'
import { PhotoPicker } from '../../components/PhotoPicker'
import { Icon } from '../../components/Icon'
import { cookPhoto, dishPhoto } from '../../lib/photos'

/** "Today's menu": the cook's daily routine. Set how many plates you cooked and flip items on/off. */
export default function CookMenu() {
  useDbVersion()
  const { cook, gate } = useActiveCook()
  if (!cook) return <div className="flex-1">{gate}</div>
  const menu = repo.menuFor(cook.id)

  return (
    <div className="flex-1">
      <header className="flex items-center justify-between bg-ink px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5 text-white sm:px-6 lg:rounded-b-[2rem] lg:px-8 lg:pt-8">
        <div>
          <p className="text-xs text-stone-300">Today's menu</p>
          <p className="text-xl font-extrabold tracking-tight">{cook.displayName}</p>
        </div>
        <CookSwitcher />
      </header>
      <section className="mx-3 mt-3 flex items-center gap-4 rounded-3xl bg-white p-4 shadow-soft ring-1 ring-black/5 sm:mx-6 lg:mx-8">
        <PhotoPicker
          photo={cookPhoto(cook)}
          label="kitchen cover"
          hasOwn={!!cook.coverUrl}
          isOwnPhoto={!!cook.coverUrl || menu.some((m) => m.photoUrl)}
          className="h-24 w-32 sm:h-28 sm:w-40"
          onSave={(blob) => repo.setCoverPhoto(cook.id, blob)}
        />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-extrabold">Your photos sell your food</p>
          <ul className="mt-1 space-y-0.5 text-xs text-stone-600">
            <li className="flex gap-1.5"><Icon name="TickSquare" size={14} className="mt-0.5 shrink-0 text-brand-600" /> Use daylight near a window, no flash</li>
            <li className="flex gap-1.5"><Icon name="TickSquare" size={14} className="mt-0.5 shrink-0 text-brand-600" /> Shoot a real plate you sell, from above</li>
            <li className="flex gap-1.5"><Icon name="TickSquare" size={14} className="mt-0.5 shrink-0 text-brand-600" /> Only your own food. No photos from the internet</li>
          </ul>
          <p className="mt-1 text-[11px] text-muted">This one is your kitchen cover. Add a photo to each dish below too.</p>
        </div>
      </section>
      <p className="px-4 pt-4 text-sm text-stone-600 sm:px-6 lg:px-8">
        Set how many plates you've cooked. When it hits 0, buyers see <b>Sold out</b>, so you never take orders you can't fill.
      </p>
      <ul className="grid gap-3 p-3 sm:p-6 lg:grid-cols-2 lg:p-8">
        {menu.map((m) => (
          <li key={m.id} className="min-w-0 rounded-3xl bg-white p-4 shadow-soft ring-1 ring-black/5">
            <div className="flex items-start gap-3">
              <PhotoPicker photo={dishPhoto(m)} label={m.name} hasOwn={!!m.photoUrl} className="size-20" rounded="rounded-2xl" onSave={(blob) => repo.setDishPhoto(m.id, blob)} />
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
      <p className="px-4 pb-4 text-xs text-stone-500 sm:px-6 lg:px-8">Adding new dishes comes next. Photos are shrunk on your phone before upload to save data.</p>
    </div>
  )
}
