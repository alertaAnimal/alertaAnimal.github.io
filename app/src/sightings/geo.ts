import type { Bbox, LatLng, Sighting } from './source'

const EARTH_RADIUS_M = 6_371_008.8
const rad = (deg: number) => (deg * Math.PI) / 180

/** Great-circle distance in meters (haversine). */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`
}

export function formatAge(createdAt: string, now: number): string {
  const minutes = Math.floor(Math.max(0, now - Date.parse(createdAt)) / 60_000)
  if (minutes < 1) return 'hace un momento'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  return `hace ${Math.floor(hours / 24)} d`
}

/** Grows the box by `margin` (a fraction of its size) on every side, so small pans need no reload. */
export function expandBbox(bbox: Bbox, margin: number): Bbox {
  const dLng = (bbox.maxLng - bbox.minLng) * margin
  const dLat = (bbox.maxLat - bbox.minLat) * margin
  return {
    minLng: Math.max(-180, bbox.minLng - dLng),
    minLat: Math.max(-90, bbox.minLat - dLat),
    maxLng: Math.min(180, bbox.maxLng + dLng),
    maxLat: Math.min(90, bbox.maxLat + dLat),
  }
}

export function inBbox(point: LatLng, bbox: Bbox): boolean {
  return point.lat >= bbox.minLat && point.lat <= bbox.maxLat && point.lng >= bbox.minLng && point.lng <= bbox.maxLng
}

export type ListRow = { sighting: Sighting; distance: number | null }

/** Nearest first when the user position is known, otherwise newest first. */
export function sortForList(sightings: Sighting[], user: LatLng | null): ListRow[] {
  const rows = sightings.map((sighting) => ({ sighting, distance: user ? distanceMeters(user, sighting) : null }))
  return rows.sort((a, b) =>
    a.distance !== null && b.distance !== null
      ? a.distance - b.distance
      : Date.parse(b.sighting.created_at) - Date.parse(a.sighting.created_at),
  )
}
