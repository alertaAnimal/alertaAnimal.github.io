import { useCallback, useEffect, useState } from 'react'
import type { UserPosition } from './layers'

const DENIED = 'No pudimos acceder a tu ubicación. Activá el permiso de ubicación en tu navegador.'
const UNAVAILABLE = 'No pudimos obtener tu ubicación. Probá de nuevo en un lugar con mejor señal.'
const UNSUPPORTED = 'Tu navegador no permite obtener la ubicación.'
const PERMISSION_DENIED = 1

/** User position, watched only after locate() and only while the page is visible (saves battery). */
export function useGeolocation() {
  const [enabled, setEnabled] = useState(false)
  const [position, setPosition] = useState<UserPosition | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) return setMessage(UNSUPPORTED)
    setMessage(null)
    setEnabled(true)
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
