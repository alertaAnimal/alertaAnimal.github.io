// Test helper: a fake navigator.geolocation.watchPosition shared by the App tests (no test runner imports).
import { act, screen } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

type Ok = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void
type Fail = (e: { code: number }) => void

export function stubGeolocation() {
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
  vi.stubGlobal('navigator', { geolocation })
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
