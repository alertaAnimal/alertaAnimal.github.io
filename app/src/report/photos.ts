// Photo preparation: every photo is re-encoded in the browser before upload. Drawing the image
// on a canvas and exporting it again drops all metadata (EXIF, including GPS), and the size
// limits of the storage bucket (5 MB, WebP or JPEG only) are met before anything is sent.

export const MAX_PHOTOS = 6 // photos per report (product decision, see the T4 report)
export const MAX_PHOTO_SIDE = 1600
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
/** Tried in order until the result fits in MAX_PHOTO_BYTES. */
export const QUALITY_STEPS = [0.82, 0.7, 0.55]

export type PhotoMime = 'image/webp' | 'image/jpeg'
export type PhotoExt = 'webp' | 'jpg'
const FORMATS: { mime: PhotoMime; ext: PhotoExt }[] = [
  { mime: 'image/webp', ext: 'webp' },
  { mime: 'image/jpeg', ext: 'jpg' },
]

/** An opened image. `encode` returns null when the browser cannot produce that format. */
export type DecodedImage = {
  width: number
  height: number
  encode(width: number, height: number, mime: PhotoMime, quality: number): Promise<Blob | null>
  close(): void
}
export interface PhotoCodec {
  /** Rejects when the file is not an image the browser can read. */
  open(file: Blob): Promise<DecodedImage>
}

export type PhotoResult =
  | { ok: true; blob: Blob; mime: PhotoMime; ext: PhotoExt; width: number; height: number }
  | { ok: false; reason: 'not_an_image' | 'too_large' | 'encode_failed' }

/** Scales down so the longest side is at most `max`, keeping the proportion. Never enlarges. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export async function reencodePhoto(file: Blob, codec: PhotoCodec): Promise<PhotoResult> {
  if (file.type && !file.type.startsWith('image/')) return { ok: false, reason: 'not_an_image' }

  let image: DecodedImage
  try {
    image = await codec.open(file)
  } catch {
    return { ok: false, reason: 'not_an_image' }
  }

  try {
    const { width, height } = fitWithin(image.width, image.height, MAX_PHOTO_SIDE)
    let tooLarge = false
    for (const { mime, ext } of FORMATS) {
      for (const quality of QUALITY_STEPS) {
        const blob = await image.encode(width, height, mime, quality)
        // Browsers that cannot encode a format answer null or silently another type (PNG): use the next format.
        if (!blob || blob.type !== mime) break
        if (blob.size <= MAX_PHOTO_BYTES) return { ok: true, blob, mime, ext, width, height }
        tooLarge = true
      }
      if (tooLarge) break // the format works but the photo is still too heavy: another format will not help
    }
    return { ok: false, reason: tooLarge ? 'too_large' : 'encode_failed' }
  } catch {
    return { ok: false, reason: 'encode_failed' }
  } finally {
    image.close()
  }
}

/** How many of `files` still fit under the cap, and how many were left out. */
export function acceptFiles(current: number, files: File[], max: number): { accepted: File[]; dropped: number } {
  const room = Math.max(0, max - current)
  return { accepted: files.slice(0, room), dropped: Math.max(0, files.length - room) }
}

/** The real codec: createImageBitmap + canvas. Only runs in a browser (jsdom has no canvas). */
export const browserCodec: PhotoCodec = {
  async open(file) {
    // createImageBitmap applies the EXIF orientation by default, so the photo is not saved sideways.
    const bitmap = await createImageBitmap(file)
    return {
      width: bitmap.width,
      height: bitmap.height,
      encode(width, height, mime, quality) {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')
        if (!context) return Promise.resolve(null)
        if (mime === 'image/jpeg') {
          // JPEG has no transparency: paint white first so transparent PNGs do not turn black.
          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, width, height)
        }
        context.drawImage(bitmap, 0, 0, width, height)
        return new Promise((resolve) => canvas.toBlob(resolve, mime, quality))
      },
      close: () => bitmap.close(),
    }
  },
}
