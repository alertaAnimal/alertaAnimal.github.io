import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACCURACY_CONFIRM_M, getCurrentFix, needsConfirmation } from './gps'

afterEach(() => vi.unstubAllGlobals())

describe('needsConfirmation', () => {
  it('asks to confirm only when the accuracy is worse than ~50 m', () => {
    expect(ACCURACY_CONFIRM_M).toBe(50)
    expect(needsConfirmation(15)).toBe(false)
    expect(needsConfirmation(50)).toBe(false)
    expect(needsConfirmation(50.1)).toBe(true)
    expect(needsConfirmation(900)).toBe(true)
  })
})

describe('getCurrentFix', () => {
  it('resolves with the position and its accuracy (one-shot, high accuracy)', async () => {
    const getCurrentPosition = vi.fn((ok: (p: unknown) => void, _fail?: unknown, _options?: unknown) => ok({ coords: { latitude: -34.6, longitude: -58.4, accuracy: 18 } }))
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
    expect(await getCurrentFix()).toEqual({ ok: true, fix: { lat: -34.6, lng: -58.4, accuracy: 18 } })
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true })
  })

  it('says "denied" when the permission is refused', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (_: unknown, fail: (e: unknown) => void) => fail({ code: 1 }) } })
    expect(await getCurrentFix()).toEqual({ ok: false, reason: 'denied' })
  })

  it('says "unavailable" for any other failure', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (_: unknown, fail: (e: unknown) => void) => fail({ code: 2 }) } })
    expect(await getCurrentFix()).toEqual({ ok: false, reason: 'unavailable' })
  })

  it('says "unsupported" when the browser has no geolocation', async () => {
    vi.stubGlobal('navigator', {})
    expect(await getCurrentFix()).toEqual({ ok: false, reason: 'unsupported' })
  })
})
