import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useGeolocation } from './useGeolocation'

type Ok = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void
type Fail = (e: { code: number }) => void

function stubGeolocation() {
  let ok: Ok = () => {}
  let fail: Fail = () => {}
  let nextId = 1
  const geolocation = {
    watchPosition: vi.fn((success: Ok, error: Fail) => {
      ok = success
      fail = error
      return nextId++
    }),
    clearWatch: vi.fn(),
  }
  vi.stubGlobal('navigator', { geolocation })
  return {
    geolocation,
    fix: (latitude: number, longitude: number, accuracy = 20) => ok({ coords: { latitude, longitude, accuracy } }),
    fail: (code: number) => fail({ code }),
  }
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useGeolocation', () => {
  beforeEach(() => setHidden(false))
  afterEach(() => {
    delete (document as { hidden?: boolean }).hidden
  })

  it('does not ask for the position until locate() is called', () => {
    const { geolocation } = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    expect(geolocation.watchPosition).not.toHaveBeenCalled()
    expect(result.current.position).toBeNull()
  })

  it('watches the position after locate() and exposes it', () => {
    const geo = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
    act(() => geo.fix(-34.6, -58.4, 30))
    expect(result.current.position).toEqual({ lat: -34.6, lng: -58.4, accuracy: 30 })
    expect(result.current.message).toBeNull()
  })

  it('does not start a second watch when locate() is pressed again', () => {
    const geo = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    act(() => result.current.locate())
    expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
  })

  it('stops watching while the document is hidden and resumes when visible', () => {
    const geo = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    act(() => setHidden(true))
    expect(geo.geolocation.clearWatch).toHaveBeenCalledWith(1)
    act(() => setHidden(false))
    expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(2)
  })

  it('does not start watching while hidden, but does once visible', () => {
    const geo = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    setHidden(true)
    act(() => result.current.locate())
    expect(geo.geolocation.watchPosition).not.toHaveBeenCalled()
    act(() => setHidden(false))
    expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
  })

  it('explains a denied permission and stops watching', () => {
    const geo = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    act(() => geo.fail(1))
    expect(result.current.message).toMatch(/Activá el permiso de ubicación/)
    expect(geo.geolocation.clearWatch).toHaveBeenCalled()
  })

  it('explains an unavailable position', () => {
    const geo = stubGeolocation()
    const { result } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    act(() => geo.fail(2))
    expect(result.current.message).toMatch(/No pudimos obtener tu ubicación/)
  })

  it('explains when the browser has no geolocation', () => {
    vi.stubGlobal('navigator', {})
    const { result } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    expect(result.current.message).toMatch(/no permite obtener la ubicación/)
  })

  it('clears the watch on unmount', () => {
    const geo = stubGeolocation()
    const { result, unmount } = renderHook(() => useGeolocation())
    act(() => result.current.locate())
    unmount()
    expect(geo.geolocation.clearWatch).toHaveBeenCalledWith(1)
  })
})
