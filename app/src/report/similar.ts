import { distanceMeters } from '../sightings/geo'
import type { LatLng, Sighting, Species } from '../sightings/source'

/** Own open sightings of the same species this close (meters) and this recent look like the report being written (T12). */
export const SIMILAR_RADIUS_M = 300
export const SIMILAR_WINDOW_MS = 24 * 60 * 60 * 1000
/** The lookup never holds the publishing back for longer than this. */
export const SIMILAR_LOOKUP_TIMEOUT_MS = 5_000

export type SimilarQuery = { species: Species; lat: number; lng: number; radiusM: number; since: string }

export interface OwnSightingsLookup {
  /** Open sightings of the signed-in user, same species, created since `since`, within `radiusM` of the point. Rejects when it fails. */
  findOwnOpen(query: SimilarQuery): Promise<Sighting[]>
}

export type SimilarSighting = { sighting: Sighting; distance: number }

export type ReportPoint = LatLng & { species: Species }

/**
 * The user's own sightings that look like the report being written: open, same species, created in the last 24 h,
 * within 300 m of the point (the stored point is the public, rounded one). Nearest first. Never rejects: when the
 * lookup fails or takes longer than `timeoutMs` the answer is "none", so publishing is never held back.
 */
export async function findSimilarOwn(
  lookup: OwnSightingsLookup,
  report: ReportPoint,
  now: number = Date.now(),
  timeoutMs: number = SIMILAR_LOOKUP_TIMEOUT_MS,
): Promise<SimilarSighting[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs)
  })
  const query: SimilarQuery = { ...report, radiusM: SIMILAR_RADIUS_M, since: new Date(now - SIMILAR_WINDOW_MS).toISOString() }
  try {
    const found = await Promise.race([lookup.findOwnOpen(query), timeout])
    if (!found) return []
    return found
      .filter((sighting) => sighting.closed_at === null && sighting.species === report.species && Date.parse(sighting.created_at) >= now - SIMILAR_WINDOW_MS)
      .map((sighting) => ({ sighting, distance: distanceMeters(report, sighting) }))
      .filter(({ distance }) => distance <= SIMILAR_RADIUS_M)
      .sort((a, b) => a.distance - b.distance)
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}
