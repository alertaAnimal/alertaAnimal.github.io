import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakePermissions } from '../test/geolocation'
import { useGeolocation } from './useGeolocation'

type Ok = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void
type Fail = (e: { code: number }) => void

function stubGeolocation(permissions?: unknown) {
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
  vi.stubGlobal('navigator', permissions === undefined ? { geolocation } : { geolocation, permissions })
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

  describe('permission already decided in the browser', () => {
    const settle = () => act(async () => {})

    it('starts watching on load, without locate(), when the permission is granted', async () => {
      const perms = fakePermissions('granted')
      const geo = stubGeolocation(perms.permissions)
      const { result } = renderHook(() => useGeolocation())
      await settle()
      expect(perms.permissions.query).toHaveBeenCalledWith({ name: 'geolocation' })
      expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
      act(() => geo.fix(-34.6, -58.4, 30))
      expect(result.current.position).toEqual({ lat: -34.6, lng: -58.4, accuracy: 30 })
      expect(result.current.message).toBeNull()
    })

    it.each(['prompt', 'denied'] as const)('does not start, and says nothing, when the permission is %s', async (state) => {
      const geo = stubGeolocation(fakePermissions(state).permissions)
      const { result } = renderHook(() => useGeolocation())
      await settle()
      expect(geo.geolocation.watchPosition).not.toHaveBeenCalled()
      expect(result.current.message).toBeNull()
    })

    it('keeps the button flow when the Permissions API rejects, throws or is missing', async () => {
      const rejecting = { query: () => Promise.reject(new TypeError('unsupported')) }
      const throwing = {
        query: () => {
          throw new TypeError('unsupported')
        },
      }
      for (const permissions of [rejecting, throwing, undefined]) {
        const geo = stubGeolocation(permissions)
        const { result, unmount } = renderHook(() => useGeolocation())
        await settle()
        expect(geo.geolocation.watchPosition).not.toHaveBeenCalled()
        expect(result.current.message).toBeNull()
        act(() => result.current.locate())
        expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
        unmount()
      }
    })

    it('starts when the permission becomes granted later', async () => {
      const perms = fakePermissions('prompt')
      const geo = stubGeolocation(perms.permissions)
      renderHook(() => useGeolocation())
      await settle()
      perms.set('granted')
      expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
    })

    it('stops and shows the denied message when the permission becomes denied', async () => {
      const perms = fakePermissions('granted')
      const geo = stubGeolocation(perms.permissions)
      const { result } = renderHook(() => useGeolocation())
      await settle()
      perms.set('denied')
      expect(geo.geolocation.clearWatch).toHaveBeenCalledWith(1)
      expect(result.current.message).toMatch(/Activá el permiso de ubicación/)
    })

    it('stops listening to permission changes on unmount', async () => {
      const perms = fakePermissions('prompt')
      const geo = stubGeolocation(perms.permissions)
      const { unmount } = renderHook(() => useGeolocation())
      await settle()
      unmount()
      perms.set('granted')
      expect(geo.geolocation.watchPosition).not.toHaveBeenCalled()
    })

    it('never stores the permission or the position', async () => {
      const perms = fakePermissions('granted')
      const geo = stubGeolocation(perms.permissions)
      renderHook(() => useGeolocation())
      await settle()
      act(() => geo.fix(-34.6, -58.4))
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)
    })
  })
})
