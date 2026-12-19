import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'
import { isStale } from '../sightings/filters'
import type { LatLng, Sighting, Species, Status } from '../sightings/source'
import type { ResolvedTheme } from '../theme/theme'
import { addSpeciesImages } from './speciesIcons'

export const DEFAULT_VIEW = { lat: -34.6037, lng: -58.3816, zoom: 13 }

const STYLE_BASE = 'https://tiles.openfreemap.org/styles'
export const styleUrl = (theme: ResolvedTheme) => `${STYLE_BASE}/${theme === 'dark' ? 'dark' : 'liberty'}`

export const STATUS_COLOR: Record<Status, string> = {
  lost: '#fab005',
  injured: '#c92a2a',
  with_me: '#1864ab',
  rescued: '#268038',
}

export const SIGHTINGS_SOURCE = 'sightings'
export const USER_SOURCE = 'user'
export const CLUSTER_LAYER = 'clusters'
export const PIN_LAYER = 'sightings-pins'
export const ICON_LAYER = 'sightings-icons'

export type UserPosition = LatLng & { accuracy: number }

type Point = { type: 'Point'; coordinates: [number, number] }
type Collection<P> = { type: 'FeatureCollection'; features: { type: 'Feature'; geometry: Point; properties: P }[] }

export function toFeatureCollection(sightings: Sighting[], now: number): Collection<{ id: string; status: Status; species: Species; stale: boolean }> {
  return {
    type: 'FeatureCollection',
    features: sightings.map((s) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
      properties: { id: s.id, status: s.status, species: s.species, stale: isStale(s, now) },
    })),
  }
}

export function userFeatureCollection(user: UserPosition | null): Collection<{ accuracy: number }> {
  return {
    type: 'FeatureCollection',
    features: user
      ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [user.lng, user.lat] }, properties: { accuracy: user.accuracy } }]
      : [],
  }
}

/** Circle radius in pixels for `accuracy` meters: it doubles with every zoom level (512 px tiles). */
export function accuracyRadius(accuracy: number, lat: number): ExpressionSpecification {
  const atZoom0 = accuracy / (78271.517 * Math.cos((lat * Math.PI) / 180))
  return ['interpolate', ['exponential', 2], ['zoom'], 0, atZoom0, 22, atZoom0 * 2 ** 22]
}

type Data = { setData: (data: never) => void }

export function setSightingsData(map: MapLibreMap, data: Collection<unknown>) {
  ;(map.getSource(SIGHTINGS_SOURCE) as Data | undefined)?.setData(data as never)
}

export function setUserData(map: MapLibreMap, user: UserPosition | null) {
  // Before the style loads (or while a theme switch rebuilds it) maplibre throws on paint
  // changes; the next style.load reinstalls the layers with the latest position.
  if (!map.isStyleLoaded()) return
  ;(map.getSource(USER_SOURCE) as Data | undefined)?.setData(userFeatureCollection(user) as never)
  if (user) map.setPaintProperty('user-accuracy', 'circle-radius', accuracyRadius(user.accuracy, user.lat))
}

const statusColor: ExpressionSpecification = [
  'match',
  ['get', 'status'],
  'lost', STATUS_COLOR.lost,
  'injured', STATUS_COLOR.injured,
  'with_me', STATUS_COLOR.with_me,
  'rescued', STATUS_COLOR.rescued,
  '#868e96',
]

/** Yellow disappears on the light map with a white outline, so lost pins get a dark one. */
const LOST_STROKE = '#4a3500'
const pinStroke: ExpressionSpecification = ['match', ['get', 'status'], 'lost', LOST_STROKE, '#ffffff']

/** Adds our sources and layers. Runs after every style load: switching theme drops them. */
export function installLayers(map: MapLibreMap, sightings: Collection<unknown>, user: UserPosition | null) {
  map.addSource(SIGHTINGS_SOURCE, { type: 'geojson', data: sightings as never, cluster: true, clusterRadius: 50, clusterMaxZoom: 16 })
  map.addLayer({
    id: CLUSTER_LAYER,
    type: 'circle',
    source: SIGHTINGS_SOURCE,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': '#364152',
      'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 24],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  })
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: SIGHTINGS_SOURCE,
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Regular'], 'text-size': 13 },
    paint: { 'text-color': '#ffffff' },
  })
  map.addLayer({
    id: PIN_LAYER,
    type: 'circle',
    source: SIGHTINGS_SOURCE,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': statusColor,
      'circle-radius': 12,
      'circle-opacity': ['case', ['get', 'stale'], 0.4, 1],
      'circle-stroke-color': pinStroke,
      'circle-stroke-width': 2,
      'circle-stroke-opacity': ['case', ['get', 'stale'], 0.4, 1],
    },
  })
  // The species glyph sits inside the pin (the dark one on yellow, white on the other colors).
  addSpeciesImages(map)
  map.addLayer({
    id: ICON_LAYER,
    type: 'symbol',
    source: SIGHTINGS_SOURCE,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['concat', 'species-', ['get', 'species'], ['match', ['get', 'status'], 'lost', '-dark', '-light']],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
    paint: { 'icon-opacity': ['case', ['get', 'stale'], 0.4, 1] },
  })

  map.addSource(USER_SOURCE, { type: 'geojson', data: userFeatureCollection(user) as never })
  map.addLayer({
    id: 'user-accuracy',
    type: 'circle',
    source: USER_SOURCE,
    paint: { 'circle-color': '#1c7ed6', 'circle-opacity': 0.15, 'circle-radius': 0, 'circle-stroke-color': '#1c7ed6', 'circle-stroke-width': 1, 'circle-stroke-opacity': 0.4 },
  })
  map.addLayer({
    id: 'user-dot',
    type: 'circle',
    source: USER_SOURCE,
    paint: { 'circle-color': '#1c7ed6', 'circle-radius': 8, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 },
  })
  if (user) map.setPaintProperty('user-accuracy', 'circle-radius', accuracyRadius(user.accuracy, user.lat))
}
