import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getSupabaseClient } from '../supabaseClient'
import { PHOTO_BUCKET, type NewPhotoRow, type NewSighting, type PhotoUpload, type SightingPhoto, type SightingsActions } from './actions'
import { parseSighting } from './schema'

export type ActionsClientLike = Pick<SupabaseClient, 'rpc' | 'from' | 'storage'>

/** Every call to Supabase ends within this time: a hung connection becomes an error (and the retry path). */
export const REQUEST_TIMEOUT_MS = 30_000

/**
 * Runs `run` with an abort signal and rejects when the time is up (aborting it). Storage uploads take no
 * signal, so the race is what ends them; the file may still arrive later, which a retry handles ("already exists").
 */
export async function bounded<T>(ms: number, run: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error('request timed out'))
    }, ms)
  })
  try {
    return await Promise.race([run(controller.signal), timeout])
  } finally {
    clearTimeout(timer)
  }
}

const UNIQUE_VIOLATION = '23505'
const ONE_YEAR_SECONDS = '31536000'

const photoRow = z.object({ id: z.string().min(1), storage_path: z.string().min(1), position: z.number().int().min(0) })

type ErrorLike = { message?: string; code?: string; statusCode?: string | number } | null

const fail = (error: ErrorLike, fallback: string): never => {
  throw new Error(error?.message || fallback)
}

export function createSupabaseActions(
  client: ActionsClientLike,
  now: () => Date = () => new Date(),
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): SightingsActions {
  const files = client.storage.from(PHOTO_BUCKET)

  return {
    async createSighting(input: NewSighting) {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client
          .rpc('create_sighting', {
            species: input.species,
            status: input.status,
            description: input.description,
            address: input.address,
            lat: input.lat,
            lng: input.lng,
          })
          .abortSignal(signal),
      )
      if (error) fail(error, 'create_sighting failed')
      const sighting = parseSighting(data)
      if (!sighting) throw new Error('create_sighting returned an unexpected row')
      return sighting
    },

    async uploadPhoto({ path, blob, contentType }: PhotoUpload) {
      const { error } = await bounded(timeoutMs, () => files.upload(path, blob, { contentType, upsert: false, cacheControl: ONE_YEAR_SECONDS }))
      if (!error) return
      // The path holds a random id made for this very photo: if it exists, an earlier try got through.
      const { statusCode, message } = error as ErrorLike & object
      if (String(statusCode) === '409' || /already exists/i.test(message ?? '')) return
      fail(error as ErrorLike, 'upload failed')
    },

    async addPhotoRow({ sightingId, path, position }: NewPhotoRow) {
      const { error } = await bounded(timeoutMs, (signal) =>
        client.from('sighting_photos').insert({ sighting_id: sightingId, storage_path: path, position }).abortSignal(signal),
      )
      if (error && error.code !== UNIQUE_VIOLATION) fail(error, 'photo row failed')
    },

    async listPhotos(sightingId: string): Promise<SightingPhoto[]> {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('sighting_photos').select('id,storage_path,position').eq('sighting_id', sightingId).order('position').abortSignal(signal),
      )
      if (error) fail(error, 'photo list failed')
      if (!Array.isArray(data)) return []
      return data.flatMap((raw) => {
        const row = photoRow.safeParse(raw)
        return row.success ? [{ id: row.data.id, position: row.data.position, url: files.getPublicUrl(row.data.storage_path).data.publicUrl }] : []
      })
    },

    async closeSighting(sightingId: string) {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client
          .from('sightings')
          .update({ status: 'rescued', closed_at: now().toISOString() })
          .eq('id', sightingId)
          .select('id')
          .abortSignal(signal),
      )
      if (error) fail(error, 'close failed')
      // RLS hides rows that are not yours: "nothing updated" means it was not closed.
      if (!Array.isArray(data) || data.length === 0) throw new Error('nothing was closed')
    },
  }
}

/** A Supabase-backed actions object, or null when the project URL or anon key is missing. */
export function createSightingsActions(env: Record<string, string | undefined>): SightingsActions | null {
  const client = getSupabaseClient(env)
  return client ? createSupabaseActions(client) : null
}
