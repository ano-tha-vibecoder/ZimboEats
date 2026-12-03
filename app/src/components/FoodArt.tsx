import { useState } from 'react'
import type { Photo } from '../lib/photos'

/** Food photo with a shimmer while loading, a soft fade-in, and a neutral fallback if the image fails. */
export function FoodImage({
  photo,
  alt,
  className = '',
  rounded = 'rounded-2xl',
  tag = true,
  zoom,
}: {
  photo: Photo
  alt: string
  className?: string
  rounded?: string
  /** show the "Sample photo" label when the picture isn't the cook's own */
  tag?: boolean
  /** subtle zoom on hover (wrap the card in a `group`) */
  zoom?: boolean
}) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <div className={`relative isolate overflow-hidden bg-stone-200 ${rounded} ${className}`}>
      {!loaded && !failed && <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-stone-200 via-stone-100 to-stone-200" />}
      {failed ? (
        <div className="absolute inset-0 bg-gradient-to-br from-amber-100 via-orange-50 to-brand-50" />
      ) : (
        <img
          src={photo.src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 size-full object-cover transition duration-500 ${loaded ? 'opacity-100' : 'opacity-0'} ${zoom ? 'group-hover:scale-105' : ''}`}
        />
      )}
      {tag && photo.sample && (
        <span className="absolute top-2 left-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-white/90 uppercase backdrop-blur">
          Sample photo
        </span>
      )}
    </div>
  )
}
