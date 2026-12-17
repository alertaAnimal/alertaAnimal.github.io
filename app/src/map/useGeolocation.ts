import { useCallback, useEffect, useState } from 'react'
import type { UserPosition } from './layers'

const DENIED = 'No pudimos acceder a tu ubicación. Activá el permiso de ubicación en tu navegador.'
const UNAVAILABLE = 'No pudimos obtener tu ubicación. Probá de nuevo en un lugar con mejor señal.'
const UNSUPPORTED = 'Tu navegador no permite obtener la ubicación.'
const PERMISSION_DENIED = 1

/**
 * User position, watched only after locate() — or on its own when the browser already granted the permission —
 * and only while the page is visible (saves battery). The permission is read from the browser each time and never stored.
 */
export function useGeolocation() {
  const [enabled, setEnabled] = useState(false)
  const [position, setPosition] = useState<UserPosition | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) return setMessage(UNSUPPORTED)
    setMessage(null)
    setEnabled(true)
  }, [])

  // A permission that is already granted starts the location without a tap; follow it if it changes. Where the
  // Permissions API is missing or fails (some Safari versions), nothing happens and the button keeps working.
  useEffect(() => {
    if (!('geolocation' in navigator) || !navigator.permissions) return
    let cancelled = false
    let status: PermissionStatus | null = null
    const apply = () => {
      if (!status) return
      if (status.state === 'granted') {
        setMessage(null)
        setEnabled(true)
      } else if (status.state === 'denied') {
        setEnabled(false)
        setMessage(DENIED)
      }
    }
    try {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((result) => {
          if (cancelled) return
          status = result
          status.addEventListener('change', apply)
          if (status.state === 'granted') apply()
        })
        .catch(() => {})
    } catch {
      // The query itself threw: same as not having the API.
    }
    return () => {
      cancelled = true
      status?.removeEventListener('change', apply)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    let watchId: number | null = null

    const start = () => {
      if (watchId !== null) return
      watchId = navigator.geolocation.watchPosition(
        ({ coords }) => {
          setPosition({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy })
          setMessage(null)
        },
        (error) => {
          setMessage(error.code === PERMISSION_DENIED ? DENIED : UNAVAILABLE)
          if (error.code === PERMISSION_DENIED) {
            stop()
            setEnabled(false)
          }
        },
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
      )
    }
    const stop = () => {
      if (watchId === null) return
      navigator.geolocation.clearWatch(watchId)
      watchId = null
    }
    const onVisibility = () => (document.hidden ? stop() : start())

    if (!document.hidden) start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [enabled])

  return { position, message, locate }
}
