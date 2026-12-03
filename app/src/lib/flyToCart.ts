/**
 * "Fly to cart": a small round copy of the dish photo arcs from the tapped button into the visible cart icon
 * (any element with [data-cart-target]). Purely decorative; skipped when the user prefers reduced motion.
 */
export function flyToCart(from: Element | null | undefined, imgSrc: string) {
  if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const target = [...document.querySelectorAll<HTMLElement>('[data-cart-target]')].find((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  })
  if (!target) return

  const a = from.getBoundingClientRect()
  const b = target.getBoundingClientRect()
  const size = 56
  const img = document.createElement('img')
  img.src = imgSrc
  img.alt = ''
  Object.assign(img.style, {
    position: 'fixed',
    left: `${a.left + a.width / 2 - size / 2}px`,
    top: `${a.top + a.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '9999px',
    objectFit: 'cover',
    zIndex: '9999',
    pointerEvents: 'none',
    boxShadow: '0 10px 25px -5px rgb(0 0 0 / 0.35), 0 0 0 3px white',
  })
  document.body.appendChild(img)

  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const lift = Math.min(-80, dy * 0.4 - 80) // arc upwards first
  const anim = img.animate(
    [
      { transform: 'translate(0,0) scale(0.6)', opacity: 0.4 },
      { transform: 'translate(0,0) scale(1.1)', opacity: 1, offset: 0.12 },
      { transform: `translate(${dx * 0.5}px, ${lift}px) scale(0.8)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.2)`, opacity: 0.6 },
    ],
    { duration: 750, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' },
  )
  anim.onfinish = () => {
    img.remove()
    target.dispatchEvent(new CustomEvent('cart:landed', { bubbles: true }))
  }
}
