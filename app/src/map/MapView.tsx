import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Legend } from '../sightings/Legend'
import type { Bbox, LatLng, Sighting } from '../sightings/source'
import type { ResolvedTheme } from '../theme/theme'
import {
  CLUSTER_LAYER,
  DEFAULT_VIEW,
  PIN_LAYER,
  SIGHTINGS_SOURCE,
  installLayers,
  setSightingsData,
  setUserData,
  styleUrl,
  toFeatureCollection,
  type UserPosition,
} from './layers'
import { MapAttribution } from './MapAttribution'

type Props = {
  theme: ResolvedTheme
  /** Sightings to draw (already filtered). */
  sightings: Sighting[]
  now: number
  user: UserPosition | null
  /** Each new object asks the map to fly there. */
  flyTarget: LatLng | null
  onViewportChange: (bbox: Bbox) => void
  onSelect: (id: string) => void
}

/** MapLibre map: OpenFreeMap style per theme, clustered pins, user dot. Draws what it is given; owns no data. */
// maplibre-gl resolves its worker relative to its own module, which breaks once Vite
// pre-bundles it (dev) and never emits the file (build). The ?url import ships the file.
setWorkerUrl(workerUrl)

export function MapView({ theme, sightings, now, user, flyTarget, onViewportChange, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [interacted, setInteracted] = useState(false)
  const appliedStyle = useRef(styleUrl(theme))
  const sightingData = useMemo(() => toFeatureCollection(sightings, now), [sightings, now])
  const latest = useRef({ sightingData, user, theme, onViewportChange, onSelect })

  useEffect(() => {
    latest.current = { sightingData, user, theme, onViewportChange, onSelect }
  })

  useEffect(() => {
    const map = new MapLibreMap({
      container: container.current!,
      style: styleUrl(latest.current.theme),
      // Our own compact credit (MapAttribution) replaces the built-in one that stays open (S10).
      attributionControl: false,
      center: [DEFAULT_VIEW.lng, DEFAULT_VIEW.lat],
      zoom: DEFAULT_VIEW.zoom,
    })
    mapRef.current = map
    appliedStyle.current = styleUrl(latest.current.theme)

    const reportViewport = () => {
      const b = map.getBounds()
      latest.current.onViewportChange({ minLng: b.getWest(), minLat: b.getSouth(), maxLng: b.getEast(), maxLat: b.getNorth() })
    }
    map.on('style.load', () => installLayers(map, latest.current.sightingData, latest.current.user))
    map.once('load', reportViewport)
    map.on('moveend', reportViewport)
    // The user's first touch on the map folds the credit. Moves the app makes itself (flyTo) have no originalEvent.
    map.on('movestart', (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) setInteracted(true)
    })
    map.on('click', () => setInteracted(true))

    map.on('click', PIN_LAYER, (event) => {
      const id = event.features?.[0]?.properties?.id
      if (typeof id === 'string') latest.current.onSelect(id)
    })
    map.on('click', CLUSTER_LAYER, async (event) => {
      const cluster = event.features?.[0]
      if (!cluster) return
      const source = map.getSource(SIGHTINGS_SOURCE) as GeoJSONSource
      const zoom = await source.getClusterExpansionZoom(cluster.properties.cluster_id as number)
      map.easeTo({ center: (cluster.geometry as { coordinates: [number, number] }).coordinates, zoom })
    })
    for (const layer of [PIN_LAYER, CLUSTER_LAYER]) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
    }

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    if (mapRef.current) setSightingsData(mapRef.current, sightingData)
  }, [sightingData])

  useEffect(() => {
    if (mapRef.current) setUserData(mapRef.current, user)
  }, [user])

  useEffect(() => {
    const map = mapRef.current
    const url = styleUrl(theme)
    if (!map || url === appliedStyle.current) return
    appliedStyle.current = url
    map.setStyle(url) // our layers come back on the next style.load
  }, [theme])

  useEffect(() => {
    const map = mapRef.current
    if (map && flyTarget) map.flyTo({ center: [flyTarget.lng, flyTarget.lat], zoom: Math.max(map.getZoom(), 16) })
  }, [flyTarget])

  return (
    <>
      <div ref={container} className="map-canvas" />
      <MapAttribution interacted={interacted} />
      <Legend />
    </>
  )
}
