import { z } from 'zod'

export const NAME_MESSAGE = 'Escribí un nombre de 2 a 40 caracteres.'
export const NAME_MIN = 2
export const NAME_MAX = 40

const nameSchema = z.string().trim().min(NAME_MIN).max(NAME_MAX)

export type NameResult = { ok: true; name: string } | { ok: false; message: string }

/** The display name a visitor typed: trimmed, 2 to 40 characters (the database enforces the same). */
export function parseDisplayName(input: string): NameResult {
  const result = nameSchema.safeParse(input)
  return result.success ? { ok: true, name: result.data } : { ok: false, message: NAME_MESSAGE }
}

/** Up to two uppercase initials for the avatar. */
export function initialsOf(name: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
  return initials || '?'
}
