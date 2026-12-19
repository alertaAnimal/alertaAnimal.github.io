import type { Sighting, Species, Status } from './source'

export const HOUR = 3_600_000
/** Pins and rows older than this fade out. */
export const STALE_AFTER_MS = 72 * HOUR

export type AgeFilter = '24h' | '72h' | 'all'
export type Filters = { species: Species | 'all'; status: Status | 'all'; age: AgeFilter }

export const DEFAULT_FILTERS: Filters = { species: 'all', status: 'all', age: 'all' }

const AGE_LIMIT: Record<AgeFilter, number> = { '24h': 24 * HOUR, '72h': 72 * HOUR, all: Infinity }

const ageMs = (sighting: Sighting, now: number) => now - Date.parse(sighting.created_at)

/** Strictly older than 72 h. */
export function isStale(sighting: Sighting, now: number): boolean {
  return ageMs(sighting, now) > STALE_AFTER_MS
}

/** An age filter keeps sightings up to and including its limit. */
export function filterSightings(sightings: Sighting[], filters: Filters, now: number): Sighting[] {
  return sightings.filter(
    (s) =>
      (filters.species === 'all' || s.species === filters.species) &&
      (filters.status === 'all' || s.status === filters.status) &&
      ageMs(s, now) <= AGE_LIMIT[filters.age],
  )
}

/** How many filters differ from the default (the badge on the phone's "Filtros" button). */
export function countActiveFilters(filters: Filters): number {
  return (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).filter((key) => filters[key] !== DEFAULT_FILTERS[key]).length
}
