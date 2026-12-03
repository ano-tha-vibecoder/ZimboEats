import { repo } from '../data/repo'
import { useSession } from '../store/session'
import { Icon } from './Icon'
import { Sheet } from './ui'
import { isHostel } from '../lib/location'

/** Where should food come to? Shared by the Home hero and the desktop top bar. */
export function DropSpotPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { campusId, dropSpotId, setDrop } = useSession()
  const spots = campusId ? repo.dropSpots(campusId) : []
  return (
    <Sheet open={open} onClose={onClose} title="Where should food come to?">
      <p className="-mt-2 mb-4 text-sm text-muted">Cooks drop straight at your hostel. At checkout you can also pin your exact live location.</p>
      <div className="space-y-4">
        {(
          [
            ['Hostels', spots.filter((s) => isHostel(s.name))],
            ['Other campus spots', spots.filter((s) => s.kind === 'ON_CAMPUS' && !isHostel(s.name))],
            ['Off campus', spots.filter((s) => s.kind === 'OFF_CAMPUS' && !isHostel(s.name))],
          ] as const
        ).filter(([, list]) => list.length).map(([group, list]) => (
          <div key={group}>
            <p className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wider text-muted uppercase">
              {group}
              {group === 'Hostels' && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] text-brand-700 normal-case">Most popular</span>}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {list
                .map((s) => {
                  const active = s.id === dropSpotId
                  return (
                    <button
                      key={s.id}
                      onClick={() => {
                        setDrop(s.id)
                        onClose()
                      }}
                      className={`flex items-center gap-3 rounded-2xl p-3 text-left text-sm font-bold transition ${
                        active ? 'bg-brand-50 text-brand-800 ring-2 ring-brand-500' : 'bg-stone-50 ring-1 ring-stone-100 hover:bg-stone-100'
                      }`}
                    >
                      <span className={`grid size-9 place-items-center rounded-xl ${active ? 'bg-brand-600 text-white' : 'bg-white text-stone-500'}`}>
                        <Icon name={isHostel(s.name) ? 'Home' : 'Location'} set={active ? 'bold' : 'light'} size={18} />
                      </span>
                      <span className="flex-1">{s.name}</span>
                      {active && <Icon name="TickSquare" set="bold" size={20} className="text-brand-600" />}
                    </button>
                  )
                })}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  )
}
