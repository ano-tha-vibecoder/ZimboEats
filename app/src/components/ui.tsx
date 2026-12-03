import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Icon, type IconName } from './Icon'

type Tone = 'primary' | 'secondary' | 'danger' | 'ghost' | 'dark'
const tones: Record<Tone, string> = {
  primary: 'bg-brand-600 text-white shadow-brand hover:bg-brand-700 disabled:bg-stone-300 disabled:shadow-none',
  secondary: 'bg-white text-ink ring-1 ring-stone-200 hover:bg-stone-50 disabled:text-stone-400',
  danger: 'bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100',
  ghost: 'text-brand-700 hover:bg-brand-50',
  dark: 'bg-ink text-white hover:bg-black disabled:bg-stone-300',
}

export function Button({
  tone = 'primary',
  block,
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; block?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const sz = { sm: 'min-h-9 px-3 text-sm rounded-xl', md: 'min-h-12 px-5 text-[15px] rounded-2xl', lg: 'min-h-14 px-6 text-base rounded-2xl' }[size]
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 font-bold transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed ${sz} ${tones[tone]} ${block ? 'w-full' : ''} ${className}`}
    />
  )
}

export function Badge({
  children,
  tone = 'stone',
  className = '',
}: {
  children: ReactNode
  tone?: 'stone' | 'green' | 'amber' | 'red' | 'blue' | 'dark' | 'white'
  className?: string
}) {
  const map = {
    stone: 'bg-stone-100 text-stone-700',
    green: 'bg-brand-50 text-brand-700 ring-1 ring-brand-100',
    amber: 'bg-amber-50 text-amber-800 ring-1 ring-amber-100',
    red: 'bg-red-50 text-red-700 ring-1 ring-red-100',
    blue: 'bg-sky-50 text-sky-800 ring-1 ring-sky-100',
    dark: 'bg-ink/80 text-white backdrop-blur',
    white: 'bg-white/95 text-ink shadow-soft backdrop-blur',
  }
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] leading-none font-bold whitespace-nowrap ${map[tone]} ${className}`}>{children}</span>
}

export function Stars({ value, count, className = '' }: { value: number | null; count?: number; className?: string }) {
  if (value === null)
    return <span className={`inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-700 ${className}`}>New</span>
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold text-ink ${className}`} aria-label={`Rated ${value.toFixed(1)} out of 5`}>
      <Icon name="Star" set="bold" size={14} className="text-amber-400" />
      {value.toFixed(1)}
      {count !== undefined && <span className="font-medium text-muted">({count})</span>}
    </span>
  )
}

export function IconButton({
  icon,
  label,
  onClick,
  className = '',
  set,
}: {
  icon: IconName
  label: string
  onClick?: () => void
  className?: string
  set?: 'light' | 'bold'
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className={`grid size-11 place-items-center rounded-2xl bg-white text-ink shadow-soft ring-1 ring-black/5 transition hover:bg-stone-50 active:scale-95 ${className}`}
    >
      <Icon name={icon} set={set} size={22} />
    </button>
  )
}

export function PageHeader({ title, subtitle, back, right }: { title: string; subtitle?: string; back?: boolean; right?: ReactNode }) {
  const nav = useNavigate()
  return (
    <header className="sticky top-0 z-20 border-b border-black/5 bg-canvas/85 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:backdrop-blur-none">
      <div className="container-app flex items-center gap-3 py-3 lg:pt-8 lg:pb-2">
        {back && (
          <button
            onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}
            className="grid size-10 place-items-center rounded-2xl bg-white shadow-soft ring-1 ring-black/5 transition hover:bg-stone-50 active:scale-95"
            aria-label="Back"
          >
            <Icon name="ArrowLeft" size={20} />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-extrabold tracking-tight lg:text-3xl">{title}</h1>
          {subtitle && <p className="truncate text-xs text-muted lg:text-sm">{subtitle}</p>}
        </div>
        {right}
      </div>
    </header>
  )
}

export function SectionTitle({ title, subtitle, action }: { title: ReactNode; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight lg:text-xl">{title}</h2>
        {subtitle && <p className="text-xs text-muted lg:text-sm">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ icon = 'Bag', emoji, title, children }: { icon?: IconName; emoji?: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-col items-center px-6 py-16 text-center">
      <div className="relative mb-5 grid size-24 place-items-center rounded-full bg-gradient-to-br from-brand-50 to-ember-50">
        <div className="absolute inset-2 rounded-full bg-white shadow-soft" />
        {emoji ? (
          <span className="relative text-4xl" aria-hidden>
            {emoji}
          </span>
        ) : (
          <Icon name={icon} set="bulk" size={40} className="relative text-brand-600" />
        )}
      </div>
      <p className="text-lg font-extrabold">{title}</p>
      <div className="mt-1 max-w-xs text-sm text-muted">{children}</div>
    </div>
  )
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[88vh] w-full max-w-lg animate-sheet-up overflow-y-auto rounded-t-[2rem] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift sm:animate-fade-up sm:rounded-[2rem] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-stone-200 sm:hidden" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200">
            <Icon name="CloseSquare" size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold">{label}</span>
      {children}
      {error ? (
        <span className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600">
          <Icon name="Danger" size={14} />
          {error}
        </span>
      ) : (
        hint && <span className="mt-1.5 block text-xs text-muted">{hint}</span>
      )}
    </label>
  )
}

export const inputCls =
  'w-full rounded-2xl border-0 bg-stone-100/80 px-4 py-3.5 text-base text-ink ring-1 ring-transparent outline-none transition placeholder:text-stone-400 focus:bg-white focus:ring-2 focus:ring-brand-500'

/** − qty + pill used in cart, kitchen and dish cards. */
export function Stepper({
  value,
  onDec,
  onInc,
  incDisabled,
  label,
  size = 'md',
  tone = 'light',
}: {
  value: number
  onDec: () => void
  onInc: () => void
  incDisabled?: boolean
  label: string
  size?: 'sm' | 'md'
  tone?: 'light' | 'brand'
}) {
  const s = size === 'sm' ? 'size-8 text-base' : 'size-10 text-lg'
  const wrap = tone === 'brand' ? 'bg-brand-600 text-white shadow-brand' : 'bg-white text-ink ring-1 ring-stone-200'
  return (
    <div className={`inline-flex animate-pop items-center rounded-full ${wrap}`}>
      <button className={`${s} grid place-items-center rounded-full font-bold`} onClick={onDec} aria-label={`Remove one ${label}`}>
        −
      </button>
      <span className="min-w-6 text-center text-sm font-extrabold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button className={`${s} grid place-items-center rounded-full font-bold disabled:opacity-40`} disabled={incDisabled} onClick={onInc} aria-label={`Add one ${label}`}>
        +
      </button>
    </div>
  )
}

/** Round "+" add button that becomes a stepper once something is in the cart. */
export function AddButton({ onClick, disabled, label }: { onClick: (from: HTMLElement) => void; disabled?: boolean; label: string }) {
  return (
    <button
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClick(e.currentTarget)
      }}
      disabled={disabled}
      aria-label={label}
      className="grid size-10 place-items-center rounded-full bg-white text-brand-700 shadow-lift ring-1 ring-black/5 transition hover:bg-brand-600 hover:text-white active:scale-90 disabled:opacity-40"
    >
      <Icon name="Plus" set="bold" size={20} />
    </button>
  )
}

export function Divider({ className = '' }: { className?: string }) {
  return <div className={`h-px bg-stone-100 ${className}`} />
}

export function Row({ label, value, strong, muted }: { label: ReactNode; value: ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-1 ${strong ? 'text-base font-extrabold' : 'text-sm'} ${muted ? 'text-muted' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

export function OfflineBanner() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  if (online) return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-ink px-3 py-2 text-center text-xs font-medium text-white">
      <Icon name="InfoCircle" size={16} />
      You're offline. You can still browse and your cart is saved. Placing an order needs a connection.
    </div>
  )
}

export function Logo({ className = '', light }: { className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span className={`grid size-9 place-items-center rounded-xl ${light ? 'bg-white text-brand-700' : 'bg-brand-600 text-white'} shadow-soft`}>
        <Icon name="Bag" set="bold" size={20} />
      </span>
      <span className={`text-lg font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>
        Zimbo<span className={light ? 'text-ember-400' : 'text-ember-500'}>Eats</span>
      </span>
    </span>
  )
}
