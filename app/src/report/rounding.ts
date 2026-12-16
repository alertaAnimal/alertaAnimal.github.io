import type { LatLng } from '../sightings/source'

/**
 * The public grid of create_sighting() in supabase/migrations: 0.0005 degrees (~50 m).
 * The database rounds half away from zero; so do we.
 */
export const GRID_DEGREES = 0.0005

const CELLS_PER_DEGREE = 2000 // 1 / GRID_DEGREES, an exact integer so the multiplication stays clean

export function roundCoordinate(value: number): number {
  const cells = Math.sign(value) * Math.round(Math.abs(value) * CELLS_PER_DEGREE)
  // toFixed removes float noise such as -34.6035000000001 (4 decimals are enough for this grid).
  return Number((cells / CELLS_PER_DEGREE).toFixed(4)) + 0 // + 0 turns -0 into 0
}

export function roundPoint(point: LatLng): LatLng {
  return { lat: roundCoordinate(point.lat), lng: roundCoordinate(point.lng) }
}
