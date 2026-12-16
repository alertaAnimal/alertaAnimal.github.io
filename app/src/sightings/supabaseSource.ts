import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { parseDeletedId, parseSighting, parseSightings } from './schema'
import type { Bbox, ConnectionStatus, Sighting, SightingsHandlers, SightingsSource } from './source'

export type SupabaseClientLike = Pick<SupabaseClient, 'rpc' | 'channel' | 'removeChannel'>

const CONNECTION: Record<string, ConnectionStatus> = {
  SUBSCRIBED: 'connected',
  TIMED_OUT: 'disconnected',
  CLOSED: 'disconnected',
  CHANNEL_ERROR: 'disconnected',
}

type Change = { eventType: string; new: unknown; old: unknown }

export function createSupabaseSource(client: SupabaseClientLike): SightingsSource {
  return {
    async fetchInBbox(bbox: Bbox, limit: number): Promise<Sighting[]> {
      const { data, error } = await client.rpc('sightings_in_bbox', {
        min_lng: bbox.minLng,
        min_lat: bbox.minLat,
        max_lng: bbox.maxLng,
        max_lat: bbox.maxLat,
        max_rows: limit,
      })
      if (error) throw new Error(error.message)
      return parseSightings(data)
    },

    subscribe(handlers: SightingsHandlers) {
      let active = true
      const channel = client
        .channel('sightings')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sightings' }, (change: Change) => {
          if (!active) return
          if (change.eventType === 'DELETE') {
            const id = parseDeletedId(change.old)
            if (id) handlers.onDelete(id)
            return
          }
          const sighting = parseSighting(change.new)
          if (!sighting) return
          if (change.eventType === 'INSERT') handlers.onInsert(sighting)
          else handlers.onUpdate(sighting)
        })
        .subscribe((status: string) => {
          const connection = CONNECTION[status]
          if (active && connection) handlers.onStatus(connection)
        })
      return () => {
        active = false
        void client.removeChannel(channel)
      }
    },
  }
}

/** A Supabase-backed source, or null when the project URL or anon key is missing. */
export function createSightingsSource(env: Record<string, string | undefined>): SightingsSource | null {
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return null
  return createSupabaseSource(createClient(url, key))
}
