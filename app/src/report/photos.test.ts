import { describe, expect, it } from 'vitest'
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_SIDE,
  acceptFiles,
  fitWithin,
  reencodePhoto,
  type DecodedImage,
  type PhotoCodec,
} from './photos'

describe('fitWithin', () => {
  it('scales the longest side down to the limit, keeping the proportion', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 })
  })

  it('never enlarges', () => {
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(1600, 1600, 1600)).toEqual({ width: 1600, height: 1600 })
  })

  it('keeps at least one pixel on the short side', () => {
    expect(fitWithin(10000, 1, 1600)).toEqual({ width: 1600, height: 1 })
  })
})

describe('limits', () => {
  it('uses ~1600 px, the 5 MB bucket limit and a single photo cap', () => {
    expect(MAX_PHOTO_SIDE).toBe(1600)
    expect(MAX_PHOTO_BYTES).toBe(5 * 1024 * 1024)
    expect(MAX_PHOTOS).toBe(6)
  })
})

type Call = { width: number; height: number; mime: string; quality: number }

/** Fake codec: `produce` decides what each encode returns (a blob of a given type and size, or null). */
function fakeCodec(
  size: { width: number; height: number },
  produce: (call: Call) => { type: string; size: number } | null,
  opts: { failDecode?: boolean } = {},
) {
  const calls: Call[] = []
  let closed = false
  const codec: PhotoCodec = {
    open: async () => {
      if (opts.failDecode) throw new Error('cannot decode')
      const image: DecodedImage = {
        ...size,
        encode: async (width, height, mime, quality) => {
          const call = { width, height, mime, quality }
          calls.push(call)
          const made = produce(call)
          return made ? new Blob([new Uint8Array(made.size)], { type: made.type }) : null
        },
        close: () => {
          closed = true
        },
      }
      return image
    },
  }
  return { codec, calls, wasClosed: () => closed }
}

const photo = (type = 'image/jpeg') => new File(['x'], 'foto.jpg', { type })

describe('reencodePhoto', () => {
  it('re-encodes as WebP at the reduced size', async () => {
    const { codec, calls, wasClosed } = fakeCodec({ width: 4000, height: 3000 }, ({ mime }) => ({ type: mime, size: 300_000 }))
    const result = await reencodePhoto(photo(), codec)
    expect(result).toMatchObject({ ok: true, mime: 'image/webp', ext: 'webp', width: 1600, height: 1200 })
    expect(result.ok && result.blob.size).toBe(300_000)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ width: 1600, height: 1200, mime: 'image/webp' })
    expect(wasClosed()).toBe(true)
  })

  it('falls back to JPEG when the browser cannot encode WebP (it answers null)', async () => {
    const { codec, calls } = fakeCodec({ width: 800, height: 600 }, ({ mime }) => (mime === 'image/webp' ? null : { type: mime, size: 100_000 }))
    const result = await reencodePhoto(photo(), codec)
    expect(result).toMatchObject({ ok: true, mime: 'image/jpeg', ext: 'jpg', width: 800, height: 600 })
    expect(calls.map((c) => c.mime)).toEqual(['image/webp', 'image/jpeg'])
  })

  it('falls back to JPEG when the browser silently answers another type (Safari returns PNG)', async () => {
    const { codec } = fakeCodec({ width: 800, height: 600 }, ({ mime }) => ({ type: mime === 'image/webp' ? 'image/png' : mime, size: 100_000 }))
    expect(await reencodePhoto(photo(), codec)).toMatchObject({ ok: true, mime: 'image/jpeg', ext: 'jpg' })
  })

  it('lowers the quality until the photo fits in 5 MB', async () => {
    const { codec, calls } = fakeCodec({ width: 1600, height: 1200 }, ({ mime, quality }) => ({
      type: mime,
      size: quality > 0.75 ? MAX_PHOTO_BYTES + 1 : MAX_PHOTO_BYTES,
    }))
    const result = await reencodePhoto(photo(), codec)
    expect(result).toMatchObject({ ok: true, mime: 'image/webp' })
    expect(calls.length).toBeGreaterThan(1)
    expect(calls.every((c) => c.mime === 'image/webp')).toBe(true)
    expect(calls.map((c) => c.quality)).toEqual([...calls.map((c) => c.quality)].sort((a, b) => b - a))
  })

  it('gives up with too_large when even the lowest quality is over 5 MB', async () => {
    const { codec } = fakeCodec({ width: 1600, height: 1200 }, ({ mime }) => ({ type: mime, size: MAX_PHOTO_BYTES + 1 }))
    expect(await reencodePhoto(photo(), codec)).toEqual({ ok: false, reason: 'too_large' })
  })

  it('reports encode_failed when no format can be produced', async () => {
    const { codec, wasClosed } = fakeCodec({ width: 800, height: 600 }, () => null)
    expect(await reencodePhoto(photo(), codec)).toEqual({ ok: false, reason: 'encode_failed' })
    expect(wasClosed()).toBe(true)
  })

  it('reports not_an_image when the file cannot be decoded', async () => {
    const { codec } = fakeCodec({ width: 1, height: 1 }, () => null, { failDecode: true })
    expect(await reencodePhoto(photo(), codec)).toEqual({ ok: false, reason: 'not_an_image' })
  })

  it('rejects files that declare a non-image type without decoding them', async () => {
    const { codec, calls } = fakeCodec({ width: 1, height: 1 }, () => ({ type: 'image/webp', size: 1 }))
    expect(await reencodePhoto(new File(['x'], 'a.pdf', { type: 'application/pdf' }), codec)).toEqual({ ok: false, reason: 'not_an_image' })
    expect(calls).toHaveLength(0)
  })
})

describe('acceptFiles', () => {
  const files = (n: number) => Array.from({ length: n }, (_, i) => new File(['x'], `f${i}.jpg`, { type: 'image/jpeg' }))

  it('takes everything while under the cap', () => {
    expect(acceptFiles(2, files(3), 6)).toEqual({ accepted: files(3), dropped: 0 })
  })

  it('takes only what still fits and counts the rest as dropped', () => {
    const result = acceptFiles(4, files(5), 6)
    expect(result.accepted).toHaveLength(2)
    expect(result.dropped).toBe(3)
  })

  it('takes nothing when already full', () => {
    expect(acceptFiles(6, files(1), 6)).toEqual({ accepted: [], dropped: 1 })
  })
})
