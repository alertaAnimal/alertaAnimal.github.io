import { SPECIES_LABEL } from '../sightings/labels'
import type { Sighting } from '../sightings/source'

// "Historial": the user's own sightings and comments, read from the tables that already exist (L21/C: no activity
// tracking, so no new storage). Pure mapping from rows to what the list shows.

/** How many of each are read: the latest ones (the list says so when it is capped). */
export const HISTORY_LIMIT = 50
export const COMMENT_SNIPPET_MAX = 80
export const DELETED_LABEL = 'Comentario eliminado'
const NO_SIGHTING_LABEL = 'Avistamiento no disponible'

/** One of the user's comments, with the sighting it belongs to (null when that cannot be read). */
export type OwnComment = {
  id: string
  sighting_id: string
  body: string
  created_at: string
  deleted_at: string | null
  sighting: Sighting | null
}

export type SightingEntry = {
  sighting: Sighting
  closed: boolean
  date: string
  /** The address, or the start of the description when there is none. */
  place: string
}

export type CommentEntry = {
  id: string
  /** The start of the comment, or "Comentario eliminado". */
  text: string
  deleted: boolean
  date: string
  /** "Perro · Av. Mitre 1200". */
  sightingLabel: string
  /** The sighting to open when tapped; null when it is closed or unreadable (nothing to open on the map). */
  openable: Sighting | null
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Collapses whitespace and cuts at `max` characters with an ellipsis. */
export function snippet(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

const newestFirst = <T extends { created_at: string }>(rows: T[]) => [...rows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))

const placeOf = (sighting: Sighting) => sighting.address ?? snippet(sighting.description, COMMENT_SNIPPET_MAX)

export function sightingEntries(sightings: Sighting[]): SightingEntry[] {
  return newestFirst(sightings).map((sighting) => ({
    sighting,
    closed: sighting.closed_at !== null,
    date: formatDate(sighting.created_at),
    place: placeOf(sighting),
  }))
}

export function commentEntries(comments: OwnComment[]): CommentEntry[] {
  return newestFirst(comments).map((comment) => {
    const deleted = comment.deleted_at !== null
    const { sighting } = comment
    return {
      id: comment.id,
      text: deleted ? DELETED_LABEL : snippet(comment.body, COMMENT_SNIPPET_MAX),
      deleted,
      date: formatDate(comment.created_at),
      sightingLabel: sighting ? `${SPECIES_LABEL[sighting.species]} · ${placeOf(sighting)}` : NO_SIGHTING_LABEL,
      openable: sighting && !sighting.closed_at ? sighting : null,
    }
  })
}
