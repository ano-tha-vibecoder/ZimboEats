import { useId, useRef, useState } from 'react'
import { RepoError } from '../data/repo'
import { compressPhoto, PhotoError } from '../lib/imageCompress'
import type { Photo } from '../lib/photos'
import { FoodImage } from './FoodArt'
import { Icon } from './Icon'

/**
 * Tap a photo to take/choose a new one. Shrinks it on the phone, then hands the small file to `onSave`.
 * Shows a "Sample photo" hint until the cook has uploaded their own.
 */
export function PhotoPicker({
  photo,
  label,
  onSave,
  className = 'size-24',
  rounded = 'rounded-2xl',
  hasOwn,
  isOwnPhoto = hasOwn,
}: {
  photo: Photo
  label: string
  onSave: (blob: Blob | null) => Promise<void>
  className?: string
  rounded?: string
  /** true when this slot holds an upload of its own (enables "Change"/"Remove") */
  hasOwn: boolean
  /** true when what's shown is the cook's own picture (e.g. a cover borrowed from one of their dishes). Hides the "Sample" tag. */
  isOwnPhoto?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const run = async (kind: 'upload' | 'remove', fn: () => Promise<void>) => {
    setBusy(kind)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(e instanceof PhotoError || e instanceof RepoError ? e.message : 'Upload failed. Check your connection and try again.')
    } finally {
      setBusy(null)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={!!busy}
        aria-label={`${hasOwn ? 'Change' : 'Add'} photo: ${label}`}
        aria-describedby={err ? `${id}-err` : undefined}
        className={`group relative shrink-0 ${className}`}
      >
        <FoodImage photo={photo} alt="" tag={false} className="size-full" rounded={rounded} />
        <span className={`absolute inset-0 ${rounded} ${isOwnPhoto ? 'bg-black/0 group-hover:bg-black/25' : 'bg-black/35'} transition`} />
        {!isOwnPhoto && !busy && (
          <span className="absolute inset-x-1 top-1 rounded-md bg-black/55 py-0.5 text-center text-[9px] font-bold tracking-wide text-white uppercase">Sample</span>
        )}
        <span className="absolute right-1 bottom-1 grid size-8 place-items-center rounded-xl bg-white text-ink shadow-lift">
          {busy === 'upload' ? <span className="size-4 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" /> : <Icon name="Plus" set="bold" size={16} />}
        </span>
      </button>
      <span className="text-[11px] font-bold text-brand-700">{busy === 'upload' ? 'Uploading…' : hasOwn ? 'Change photo' : 'Add your photo'}</span>
      {hasOwn && (
        <button type="button" disabled={!!busy} onClick={() => run('remove', () => onSave(null))} className="text-[11px] font-semibold text-stone-500 hover:text-red-700">
          {busy === 'remove' ? 'Removing…' : 'Remove'}
        </button>
      )}
      {err && (
        <p id={`${id}-err`} role="alert" className="max-w-40 text-center text-[11px] leading-tight text-red-700">
          {err}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) run('upload', async () => onSave(await compressPhoto(file)))
        }}
      />
    </div>
  )
}
