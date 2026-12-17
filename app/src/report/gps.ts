export type GpsFix = { lat: number; lng: number; accuracy: number }
export type GpsResult = { ok: true; fix: GpsFix } | { ok: false; reason: 'denied' | 'unavailable' | 'unsupported' }

/** Fixes worse than this (meters) must be confirmed by the user before they become the location. */
export const ACCURACY_CONFIRM_M = 50
const PERMISSION_DENIED = 1

export const needsConfirmation = (accuracy: number) => accuracy > ACCURACY_CONFIRM_M

/** One GPS reading (not a watch): the report form only needs where the user is right now. */
export function getCurrentFix(): Promise<GpsResult> {
  if (!('geolocation' in navigator)) return Promise.resolve({ ok: false, reason: 'unsupported' })
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ ok: true, fix: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy } }),
      (error) => resolve({ ok: false, reason: error.code === PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    )
  })
}
