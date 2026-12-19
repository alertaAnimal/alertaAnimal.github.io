import type { SupabaseClient } from '@supabase/supabase-js'
import { bounded } from '../sightings/supabaseActions'
import { parseSightings } from '../sightings/schema'
import { SIMILAR_LOOKUP_TIMEOUT_MS, type OwnSightingsLookup } from './similar'

export type SimilarClientLike = Pick<SupabaseClient, 'from'> & { auth: Pick<SupabaseClient['auth'], 'getSession'> }

const COLUMNS = 'id,author_id,species,status,description,address,lat,lng,created_at,updated_at,closed_at'
const METERS_PER_DEGREE = 111_320
const MAX_ROWS = 10

/** Reads the signed-in user's own open sightings (RLS lets everyone read sightings; the author filter is ours). */
export function createSupabaseSimilarLookup(client: SimilarClientLike): OwnSightingsLookup {
  return {
    async findOwnOpen({ species, lat, lng, radiusM, since }) {
      const { data: session } = await client.auth.getSession()
      const userId = session.session?.user.id
      if (!userId) return []

      // The box around the circle; the caller does the exact distance check.
      const dLat = radiusM / METERS_PER_DEGREE
      const dLng = radiusM / (METERS_PER_DEGREE * Math.max(Math.cos((lat * Math.PI) / 180), 0.01))
      const { data, error } = await bounded(SIMILAR_LOOKUP_TIMEOUT_MS, (signal) =>
        client
          .from('sightings')
          .select(COLUMNS)
          .eq('author_id', userId)
          .eq('species', species)
          .is('closed_at', null)
          .gte('created_at', since)
          .gte('lat', lat - dLat)
          .lte('lat', lat + dLat)
          .gte('lng', lng - dLng)
          .lte('lng', lng + dLng)
          .order('created_at', { ascending: false })
          .limit(MAX_ROWS)
          .abortSignal(signal),
      )
      if (error) throw new Error(error.message)
      return parseSightings(data)
    },
  }
}
