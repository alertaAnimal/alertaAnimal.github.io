import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from '../supabaseClient'
import { parseSighting } from './schema'
import type { Sighting } from './source'
import { REQUEST_TIMEOUT_MS, bounded } from './supabaseActions'

// Deep link: `/?avistamiento=<id>` opens that sighting's detail and centers the map on it.

const PARAM = 'avistamiento'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Public columns only (the table has no others a visitor may read, and `geom` is derived).
const COLUMNS = 'id,author_id,species,status,description,address,lat,lng,created_at,updated_at,closed_at'

/** The link that opens a sighting in the app. */
export function sightingLink(origin: string, id: string): string {
  return `${origin}/?${PARAM}=${encodeURIComponent(id)}`
}

/** The sighting id asked for by the current URL's query string, or null when there is none. */
export function sightingIdFromSearch(search: string): string | null {
  return new URLSearchParams(search).get(PARAM)?.trim() || null
}

/** Reads one sighting by id (open or closed). Null when it does not exist; rejects when the lookup fails. */
export interface SightingLookup {
  find(id: string): Promise<Sighting | null>
}

export type LookupClientLike = Pick<SupabaseClient, 'from'>

export function createSupabaseLookup(client: LookupClientLike): SightingLookup {
  return {
    async find(id: string) {
      if (!UUID.test(id)) return null
      const { data, error } = await bounded(REQUEST_TIMEOUT_MS, (signal) =>
        client.from('sightings').select(COLUMNS).eq('id', id).abortSignal(signal).maybeSingle(),
      )
      if (error) throw new Error(error.message)
      return parseSighting(data)
    },
  }
}

/** A Supabase-backed lookup, or null when the project URL or anon key is missing. */
export function createSightingLookup(env: Record<string, string | undefined>): SightingLookup | null {
  const client = getSupabaseClient(env)
  return client ? createSupabaseLookup(client) : null
}
