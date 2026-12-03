/**
 * Shrinks a phone camera photo (often 3–8 MB) to a ~1000 px WebP/JPEG of roughly 60–200 KB
 * before upload, so cooks and buyers don't burn data. Runs fully in the browser.
 */
export class PhotoError extends Error {}

const MAX_BYTES = 900 * 1024 // bucket limit is 1 MB

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // Older browsers: fall back to an <img> element.
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return img
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

export async function compressPhoto(file: File, maxSide = 1000): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new PhotoError('Choose a photo (JPG or PNG).')
  let img: ImageBitmap | HTMLImageElement
  try {
    img = await decode(file)
  } catch {
    throw new PhotoError("This photo format isn't supported here. On iPhone, set Camera → Formats → Most Compatible, or send a screenshot of it.")
  }
  const w = img.width
  const h = img.height
  if (w < 300 || h < 300) throw new PhotoError('That photo is too small. Use one at least 300 px wide.')
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new PhotoError("Couldn't process the photo on this phone.")
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  if ('close' in img) img.close()

  for (const q of [0.82, 0.7, 0.55]) {
    // Safari can't encode WebP and silently returns PNG, so check the type and fall back to JPEG.
    let blob = await toBlob(canvas, 'image/webp', q)
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', q)
    if (blob && blob.size <= MAX_BYTES) return blob
  }
  throw new PhotoError('That photo is too large even after shrinking. Try another one.')
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}
