import { z } from 'zod'
import type { Species, Status } from '../sightings/source'

export const DESCRIPTION_MAX = 1000

export type ReportForm = {
  species: Species | null
  status: Status | null
  description: string
  location: { lat: number; lng: number } | null
}

/** What the database receives (the exact location; the database rounds the public one). */
export type ReportData = { species: Species; status: Status; description: string; lat: number; lng: number }

export type ReportField = 'species' | 'status' | 'description' | 'location'
export type ReportErrors = Partial<Record<ReportField, string>>

export type ReportValidation = { ok: true; data: ReportData } | { ok: false; errors: ReportErrors }

const schema = z.object({
  species: z.enum(['dog', 'cat', 'other'], { error: 'Elegí qué animal viste.' }),
  status: z.enum(['lost', 'injured', 'with_me', 'rescued'], { error: 'Elegí el estado del animal.' }),
  description: z
    .string()
    .trim()
    .min(1, 'Escribí una descripción.')
    .max(DESCRIPTION_MAX, `La descripción puede tener hasta ${DESCRIPTION_MAX} caracteres.`),
  location: z.object(
    { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) },
    { error: 'Marcá en el mapa dónde lo viste.' },
  ),
})

export function validateReport(form: ReportForm): ReportValidation {
  const result = schema.safeParse(form)
  if (result.success) {
    const { species, status, description, location } = result.data
    return { ok: true, data: { species, status, description, lat: location.lat, lng: location.lng } }
  }
  const errors: ReportErrors = {}
  for (const issue of result.error.issues) {
    const field = issue.path[0] as ReportField
    errors[field] ??= field === 'location' ? 'Marcá en el mapa dónde lo viste.' : issue.message
  }
  return { ok: false, errors }
}
