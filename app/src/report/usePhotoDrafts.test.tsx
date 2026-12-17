import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_PHOTOS, type PhotoResult } from './photos'
import { okPhoto } from './testing'
import { usePhotoDrafts } from './usePhotoDrafts'

const file = (name = 'a.jpg') => new File(['x'], name, { type: 'image/jpeg' })

beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
  URL.revokeObjectURL = vi.fn()
})

describe('usePhotoDrafts', () => {
  it('prepares each chosen photo and exposes it ready to upload', async () => {
    const encode = vi.fn(async (): Promise<PhotoResult> => okPhoto())
    const { result } = renderHook(() => usePhotoDrafts(encode))
    await act(async () => result.current.add([file('a.jpg'), file('b.jpg')]))
    expect(result.current.items).toHaveLength(2)
    expect(result.current.items.every((item) => item.status === 'ready' && item.url?.startsWith('blob:'))).toBe(true)
    expect(result.current.busy).toBe(false)
    expect(result.current.ready).toHaveLength(2)
    expect(result.current.ready[0]).toMatchObject({ contentType: 'image/webp', ext: 'webp' })
    // each photo has its own random id (it becomes the file name)
    expect(new Set(result.current.ready.map((p) => p.id)).size).toBe(2)
  })

  it('shows a photo as processing until it is encoded', async () => {
    let finish: (r: PhotoResult) => void = () => {}
    const encode = vi.fn(() => new Promise<PhotoResult>((resolve) => (finish = resolve)))
    const { result } = renderHook(() => usePhotoDrafts(encode))
    act(() => void result.current.add([file()]))
    await waitFor(() => expect(result.current.items).toHaveLength(1))
    expect(result.current.items[0].status).toBe('processing')
    expect(result.current.busy).toBe(true)
    expect(result.current.ready).toHaveLength(0)
    await act(async () => finish(okPhoto()))
    expect(result.current.busy).toBe(false)
    expect(result.current.ready).toHaveLength(1)
  })

  it('does not keep photos that cannot be prepared and says why', async () => {
    const encode = vi.fn(async (f: Blob): Promise<PhotoResult> => ((f as File).name === 'mala.jpg' ? { ok: false, reason: 'not_an_image' } : okPhoto()))
    const { result } = renderHook(() => usePhotoDrafts(encode))
    await act(async () => result.current.add([file('mala.jpg'), file('buena.jpg')]))
    expect(result.current.items).toHaveLength(1)
    expect(result.current.messages).toEqual(['No pudimos leer "mala.jpg". Probá con otra foto.'])
  })

  it('explains a photo that stays over 5 MB', async () => {
    const { result } = renderHook(() => usePhotoDrafts(async () => ({ ok: false, reason: 'too_large' })))
    await act(async () => result.current.add([file('enorme.jpg')]))
    expect(result.current.messages).toEqual(['"enorme.jpg" pesa más de 5 MB incluso reducida.'])
  })

  it(`accepts at most ${MAX_PHOTOS} photos and tells the user`, async () => {
    const encode = vi.fn(async (): Promise<PhotoResult> => okPhoto())
    const { result } = renderHook(() => usePhotoDrafts(encode))
    await act(async () => result.current.add(Array.from({ length: MAX_PHOTOS + 2 }, (_, i) => file(`f${i}.jpg`))))
    expect(result.current.items).toHaveLength(MAX_PHOTOS)
    expect(encode).toHaveBeenCalledTimes(MAX_PHOTOS)
    expect(result.current.messages).toEqual([`Podés subir hasta ${MAX_PHOTOS} fotos por reporte.`])
  })

  it('removes a photo and frees its preview', async () => {
    const { result } = renderHook(() => usePhotoDrafts(async () => okPhoto()))
    await act(async () => result.current.add([file('a.jpg'), file('b.jpg')]))
    const [first, second] = result.current.items
    act(() => result.current.remove(first.id))
    expect(result.current.items.map((i) => i.id)).toEqual([second.id])
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(first.url)
  })

  it('frees the previews when it unmounts', async () => {
    const { result, unmount } = renderHook(() => usePhotoDrafts(async () => okPhoto()))
    await act(async () => result.current.add([file()]))
    const url = result.current.items[0].url
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url)
  })
})
