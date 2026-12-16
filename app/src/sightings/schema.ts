import { z } from 'zod'
import type { Sighting } from './source'

const timestamp = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'not a date')

const sightingSchema = z.object({
  id: z.string().min(1),
  author_id: z.string().min(1),
  species: z.enum(['dog', 'cat', 'other']),
  status: z.enum(['lost', 'injured', 'with_me', 'rescued']),
  description: z.string(),
  address: z.string().nullable(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  created_at: timestamp,
  updated_at: timestamp,
  closed_at: timestamp.nullable(),
})

/** A row from the network, or null when it does not match the contract. */
export function parseSighting(raw: unknown): Sighting | null {
  const result = sightingSchema.safeParse(raw)
  return result.success ? result.data : null
}

/** Valid rows only; invalid ones are dropped. */
export function parseSightings(raw: unknown): Sighting[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((row) => parseSighting(row) ?? [])
}

/** Realtime DELETE events carry only the primary key. */
export function parseDeletedId(raw: unknown): string | null {
  const result = z.object({ id: z.string().min(1) }).safeParse(raw)
  return result.success ? result.data.id : null
}
