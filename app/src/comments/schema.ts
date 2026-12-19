import { z } from 'zod'

// Shared contract with the database (public.comments, see supabase/migrations) and validation of
// what users write and of every row that comes from the network.

export const BODY_MAX = 1000
/** What the database leaves in `body` when a comment is soft-deleted (L11: no hard delete). */
export const DELETED_PLACEHOLDER = '[comentario eliminado]'
/** Shown when the author has no name to show (profile unreadable, or its display name empty). */
export const UNKNOWN_AUTHOR = 'Rescatista'

/** The name to show for a profile's display name: the custom name, or "Rescatista" when it is missing or blank. */
export function authorName(displayName: string | null | undefined): string {
  return displayName?.trim() || UNKNOWN_AUTHOR
}

export const EMPTY_MESSAGE = 'Escribí un comentario.'
export const TOO_LONG_MESSAGE = `El comentario puede tener hasta ${BODY_MAX} caracteres.`

export type Comment = {
  id: string
  sighting_id: string
  author_id: string
  /** profiles.display_name of the author. */
  author_name: string
  /** The top-level comment this one answers; null for a top-level comment (one level only). */
  parent_id: string | null
  body: string
  created_at: string
  /** Set when the author deleted it: the text is then the placeholder. */
  deleted_at: string | null
}

export type CommentRow = Omit<Comment, 'author_name'>

const timestamp = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'not a date')

const rowSchema = z.object({
  id: z.string().min(1),
  sighting_id: z.string().min(1),
  author_id: z.string().min(1),
  parent_id: z.string().min(1).nullable(),
  body: z.string().min(1).max(BODY_MAX),
  created_at: timestamp,
  deleted_at: timestamp.nullable(),
})

/** A comments row from the network (no author name), or null when it does not match the table. */
export function parseCommentRow(raw: unknown): CommentRow | null {
  const result = rowSchema.safeParse(raw)
  return result.success ? result.data : null
}

const withAuthorSchema = rowSchema.extend({ author: z.object({ display_name: z.string() }).nullish() })

/** A comments row with its embedded profile (`author:profiles(display_name)`), or null when invalid. */
export function parseComment(raw: unknown): Comment | null {
  const result = withAuthorSchema.safeParse(raw)
  if (!result.success) return null
  const { author, ...row } = result.data
  return { ...row, author_name: authorName(author?.display_name) }
}

/** Valid rows only; invalid ones are dropped. */
export function parseComments(raw: unknown): Comment[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((row) => parseComment(row) ?? [])
}

const bodySchema = z.string().trim().min(1, EMPTY_MESSAGE).max(BODY_MAX, TOO_LONG_MESSAGE)

export type BodyResult = { ok: true; body: string } | { ok: false; message: string }

/** What a user typed: trimmed, 1 to 1000 characters (the database enforces the same). */
export function validateBody(input: string): BodyResult {
  const result = bodySchema.safeParse(input)
  return result.success ? { ok: true, body: result.data } : { ok: false, message: result.error.issues[0].message }
}
