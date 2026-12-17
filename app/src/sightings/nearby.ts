import { distanceMeters, sortForList, type ListRow } from './geo'
import type { Bbox, LatLng, Sighting } from './source'

// "Cerca tuyo" depends only on where the user is (S12), never on the map view.

/** A sighting is "near" when it is at most this far from the user. */
export const NEARBY_RADIUS_M = 2000
/** The area is reloaded once the user is this far from where it was last loaded. */
export const NEARBY_REFRESH_M = 500
/** What is loaded: the radius plus the refresh distance, so the radius is covered until the next reload. */
export const NEARBY_LOAD_RADIUS_M = NEARBY_RADIUS_M + NEARBY_REFRESH_M

const METERS_PER_DEGREE = 111_195

/**
 * The area is requested around the user position rounded to this grid (degrees in both axes, ~556 m of latitude),
 * so the server never sees the exact position; distance filtering and sorting stay on the device (see nearbyRows).
 */
export const NEARBY_GRID_STEP_DEG = 0.005
/**
 * How far the rounded point can be from the real one: half a step in each axis, at most. The query area is
 * enlarged by this much so no sighting within NEARBY_RADIUS_M of the real position is left out.
 */
export const NEARBY_GRID_MARGIN_M = (NEARBY_GRID_STEP_DEG / 2) * Math.SQRT2 * METERS_PER_DEGREE

/** The smallest box that holds the circle of `radius` meters around `center`. */
export function bboxAround(center: LatLng, radius: number): Bbox {
  const dLat = radius / METERS_PER_DEGREE
  // A degree of longitude shrinks with latitude; stay away from the pole, where it vanishes.
  const dLng = radius / (METERS_PER_DEGREE * Math.max(Math.cos((center.lat * Math.PI) / 180), 0.01))
  return {
    minLng: Math.max(-180, center.lng - dLng),
    minLat: Math.max(-90, center.lat - dLat),
    maxLng: Math.min(180, center.lng + dLng),
    maxLat: Math.min(90, center.lat + dLat),
  }
}

/** The point rounded to the nearest NEARBY_GRID_STEP_DEG grid point. */
export function snapToGrid(point: LatLng): LatLng {
  const snap = (value: number) => Math.round(value / NEARBY_GRID_STEP_DEG) * NEARBY_GRID_STEP_DEG
  return { lat: snap(point.lat), lng: snap(point.lng) }
}

/**
 * The box asked of the server for a user at `position`: the load radius around the rounded position, plus the
 * rounding margin. Every position of one grid cell gives the same box.
 */
export function nearbyQueryBox(position: LatLng): Bbox {
  return bboxAround(snapToGrid(position), NEARBY_LOAD_RADIUS_M + NEARBY_GRID_MARGIN_M)
}

/** The sightings within `radius` of the user, nearest first. */
export function nearbyRows(sightings: Iterable<Sighting>, user: LatLng, radius: number = NEARBY_RADIUS_M): ListRow[] {
  return sortForList(
    [...sightings].filter((sighting) => distanceMeters(user, sighting) <= radius),
    user,
  )
}

/** True when there is no earlier position or the user is at least NEARBY_REFRESH_M away from it. */
export function movedMeaningfully(previous: LatLng | null, next: LatLng): boolean {
  return previous === null || distanceMeters(previous, next) >= NEARBY_REFRESH_M
}
