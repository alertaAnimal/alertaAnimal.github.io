import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REQUEST_TIMEOUT_MS, type ActionsClientLike } from '../sightings/supabaseActions'
import { PHOTO_UPLOAD_TIMEOUT_MS, createReportActions } from './services'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** A Supabase client whose every call hangs until its timeout. */
function hangingClient() {
  const hang = () => {
    const builder: Record<string, unknown> = { then: () => {} }
    builder.abortSignal = () => builder
    return builder
  }
  return {
    rpc: hang,
    from: () => ({ insert: hang }),
    storage: { from: () => ({ upload: () => new Promise(() => {}), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
  } as unknown as ActionsClientLike
}

/** Settles a promise into 'pending' | 'rejected' | 'resolved' as of now. */
const track = (promise: Promise<unknown>) => {
  const state = { value: 'pending' as 'pending' | 'rejected' | 'resolved' }
  promise.then(
    () => (state.value = 'resolved'),
    () => (state.value = 'rejected'),
  )
  return state
}

describe('request timeouts (B13)', () => {
  const upload = { path: 'u1/s1/p1.webp', blob: new Blob(['x']), contentType: 'image/webp' }

  it('gives a photo upload 60 s, twice the time of any other request', async () => {
    expect(PHOTO_UPLOAD_TIMEOUT_MS).toBe(60_000)
    expect(REQUEST_TIMEOUT_MS).toBe(30_000)
    const actions = createReportActions(hangingClient())
    const photo = track(actions.uploadPhoto(upload))

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    expect(photo.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(PHOTO_UPLOAD_TIMEOUT_MS - REQUEST_TIMEOUT_MS - 1)
    expect(photo.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    expect(photo.value).toBe('rejected')
  })

  it('keeps 30 s for creating the sighting and recording the photo row', async () => {
    const actions = createReportActions(hangingClient())
    const create = track(actions.createSighting({ species: 'dog', status: 'lost', description: 'x', address: null, lat: -34.6, lng: -58.4 }))
    const row = track(actions.addPhotoRow({ sightingId: 's1', path: 'u1/s1/p1.webp', position: 0 }))

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1)
    expect([create.value, row.value]).toEqual(['pending', 'pending'])
    await vi.advanceTimersByTimeAsync(1)
    expect([create.value, row.value]).toEqual(['rejected', 'rejected'])
  })
})
