// Test helper: a fake navigator.geolocation.watchPosition shared by the App tests (no test runner imports).
import { act, screen } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

type Ok = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void
type Fail = (e: { code: number }) => void

/** A fake Permissions API: query() resolves to a PermissionStatus-like target; set() changes the state and fires 'change'. */
export function fakePermissions(state: PermissionState) {
  const status = Object.assign(new EventTarget(), { state })
  const permissions = { query: vi.fn(() => Promise.resolve(status)) }
  return {
    permissions,
    status,
    set: (next: PermissionState) =>
      act(() => {
        status.state = next
        status.dispatchEvent(new Event('change'))
      }),
  }
}

/** `permissions` is what navigator.permissions is (left out: the browser has no Permissions API). */
export function stubGeolocation(permissions?: unknown) {
  let ok: Ok = () => {}
  let fail: Fail = () => {}
  const geolocation = {
    watchPosition: vi.fn((success: Ok, error: Fail) => {
      ok = success
      fail = error
      return 1
    }),
    clearWatch: vi.fn(),
  }
  vi.stubGlobal('navigator', permissions === undefined ? { geolocation } : { geolocation, permissions })
  return {
    geolocation,
    fix: (latitude: number, longitude: number) => act(() => ok({ coords: { latitude, longitude, accuracy: 20 } })),
    deny: () => act(() => fail({ code: 1 })),
  }
}

/** The map's starting point (Buenos Aires), where the test sightings are. */
export const START = { lat: -34.6037, lng: -58.3816 }

/** Presses "Mi ubicación" (a screen is rendered) and delivers a GPS fix; returns the stub. */
export async function locateAt(user: ReturnType<typeof userEvent.setup>, lat = START.lat, lng = START.lng) {
  const geo = stubGeolocation()
  await user.click(screen.getByRole('button', { name: 'Mi ubicación' }))
  geo.fix(lat, lng)
  return geo
}
