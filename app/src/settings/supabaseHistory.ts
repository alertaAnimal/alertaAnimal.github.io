import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { parseSighting, parseSightings } from '../sightings/schema'
import { REQUEST_TIMEOUT_MS, bounded } from '../sightings/supabaseActions'
import { getSupabaseClient } from '../supabaseClient'
import type { OwnComment } from './history'
import type { HistorySource } from './historySource'

export type HistoryClientLike = Pick<SupabaseClient, 'from'>

// Explicit columns: `geom` (the PostGIS point) is not needed and heavy. Both tables have an author_id index.
const SIGHTING_COLUMNS = 'id,author_id,species,status,description,address,lat,lng,created_at,updated_at,closed_at'
// comments.sighting_id references sightings, so PostgREST embeds the sighting in the same request.
const COMMENT_COLUMNS = `id,sighting_id,body,created_at,deleted_at,sighting:sightings(${SIGHTING_COLUMNS})`

const timestamp = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'not a date')

const commentSchema = z.object({
  id: z.string().min(1),
  sighting_id: z.string().min(1),
  body: z.string().min(1),
  created_at: timestamp,
  deleted_at: timestamp.nullable(),
  sighting: z.unknown().nullish(),
})

/** Valid comments only; one whose sighting cannot be parsed is kept, without it. */
function parseOwnComments(raw: unknown): OwnComment[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((row) => {
    const parsed = commentSchema.safeParse(row)
    return parsed.success ? [{ ...parsed.data, sighting: parseSighting(parsed.data.sighting) }] : []
  })
}

type ErrorLike = { message?: string } | null

const fail = (error: ErrorLike, fallback: string): never => {
  throw new Error(error?.message || fallback)
}

export function createSupabaseHistory(client: HistoryClientLike, timeoutMs: number = REQUEST_TIMEOUT_MS): HistorySource {
  return {
    async listSightings(userId, limit) {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('sightings').select(SIGHTING_COLUMNS).eq('author_id', userId).order('created_at', { ascending: false }).limit(limit).abortSignal(signal),
      )
      if (error) fail(error, 'sightings history failed')
      return parseSightings(data)
    },

    async listComments(userId, limit) {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('comments').select(COMMENT_COLUMNS).eq('author_id', userId).order('created_at', { ascending: false }).limit(limit).abortSignal(signal),
      )
      if (error) fail(error, 'comments history failed')
      return parseOwnComments(data)
    },
  }
}

/** A Supabase-backed history source, or null when the project URL or anon key is missing. */
export function createHistorySource(env: Record<string, string | undefined>): HistorySource | null {
  const client = getSupabaseClient(env)
  return client ? createSupabaseHistory(client) : null
}
