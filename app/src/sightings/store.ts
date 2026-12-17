import { inBbox } from './geo'
import type { Bbox, Sighting } from './source'

/** Every sighting the app knows about, keyed by id. Treated as immutable. */
export type SightingsState = ReadonlyMap<string, Sighting>

/** Live insert/update. A row that carries `closed_at` leaves the store. */
export function applyUpsert(state: SightingsState, sighting: Sighting): SightingsState {
  const next = new Map(state)
  if (sighting.closed_at) next.delete(sighting.id)
  else next.set(sighting.id, sighting)
  return next
}

export function applyDelete(state: SightingsState, id: string): SightingsState {
  if (!state.has(id)) return state
  const next = new Map(state)
  next.delete(id)
  return next
}

export type LoadInfo = {
  /** Area that was requested (with its margin). */
  bbox: Bbox
  /** Row cap used for the request. */
  limit: number
  /** Ids touched by live events while the request was in flight; the live version wins. */
  keep: ReadonlySet<string>
}

/**
 * Merges a bbox load. Rows inside the area that the server no longer returns were closed or
 * deleted while we were not listening, so they go too — unless the result hit the cap
 * (the area has more rows than returned) or a live event already spoke about them.
 */
export function applyLoad(state: SightingsState, rows: Sighting[], { bbox, limit, keep }: LoadInfo): SightingsState {
  const next = new Map(state)
  if (rows.length < limit) {
    const returned = new Set(rows.map((row) => row.id))
    for (const [id, sighting] of state) {
      if (inBbox(sighting, bbox) && !returned.has(id) && !keep.has(id)) next.delete(id)
    }
  }
  for (const row of rows) {
    if (keep.has(row.id)) continue
    if (row.closed_at) next.delete(row.id)
    else next.set(row.id, row)
  }
  return next
}
