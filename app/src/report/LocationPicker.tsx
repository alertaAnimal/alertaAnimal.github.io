import { Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef } from 'react'
import { styleUrl } from '../map/layers'
import type { LatLng } from '../sightings/source'
import type { ResolvedTheme } from '../theme/theme'

type Props = {
  theme: ResolvedTheme
  /** Where the map starts. */
  initial: LatLng
  /** Each new object moves the map there (GPS fix, chosen address). */
  target: LatLng | null
  /** The user moved the map: this is the new center, i.e. the spot under the pin. */
  onMoveEnd: (center: LatLng) => void
}

const START_ZOOM = 16
const ADJUST_ZOOM = 17

/** Small map with the pin fixed in the middle: the user moves the map, not the pin. */
export function LocationPicker({ theme, initial, target, onMoveEnd }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const latest = useRef({ onMoveEnd })

  useEffect(() => {
    latest.current = { onMoveEnd }
  })

  useEffect(() => {
    const map = new MapLibreMap({
      container: container.current!,
      style: styleUrl(theme),
      center: [initial.lng, initial.lat],
      zoom: START_ZOOM,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    })
    mapRef.current = map
    // Only moves made by the user carry an originalEvent; our own jumps must not look like a new choice.
    map.on('moveend', (event: { originalEvent?: unknown } | undefined) => {
      if (!event?.originalEvent) return
      const center = map.getCenter()
      latest.current.onMoveEnd({ lat: center.lat, lng: center.lng })
    })
    return () => {
      map.remove()
      mapRef.current = null
    }
    // The map is created once; the theme and the start point are only read at that moment.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (map && target) map.jumpTo({ center: [target.lng, target.lat], zoom: Math.max(map.getZoom(), ADJUST_ZOOM) })
  }, [target])

  return (
    <div className="picker">
      <div ref={container} className="picker-map" role="region" aria-label="Mapa para ubicar el avistamiento" />
      <span className="picker-pin" data-testid="location-pin" aria-hidden="true" />
    </div>
  )
}
