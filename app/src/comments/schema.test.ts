import { describe, expect, it } from 'vitest'
import { BODY_MAX, DELETED_PLACEHOLDER, UNKNOWN_AUTHOR, parseComment, parseCommentRow, parseComments, validateBody } from './schema'
import { makeComment } from './testing'

const row = () => {
  const { author_name: _name, ...rest } = makeComment()
  return rest
}

describe('validateBody', () => {
  it('accepts 1 to 1000 characters and returns the trimmed text', () => {
    expect(validateBody('  Hola  ')).toEqual({ ok: true, body: 'Hola' })
    expect(validateBody('a')).toEqual({ ok: true, body: 'a' })
    expect(validateBody('a'.repeat(BODY_MAX))).toEqual({ ok: true, body: 'a'.repeat(BODY_MAX) })
  })

  it.each(['', '   ', '\n\t '])('rejects an empty comment (%j)', (input) => {
    expect(validateBody(input)).toEqual({ ok: false, message: 'Escribí un comentario.' })
  })

  it('rejects more than 1000 characters', () => {
    expect(validateBody('a'.repeat(BODY_MAX + 1))).toEqual({ ok: false, message: 'El comentario puede tener hasta 1000 caracteres.' })
  })

  it('counts the length after trimming, like the text that gets stored', () => {
    expect(validateBody(`  ${'a'.repeat(BODY_MAX)}  `).ok).toBe(true)
  })
})

describe('parseCommentRow', () => {
  it('accepts a row that matches the table', () => {
    const valid = row()
    expect(parseCommentRow(valid)).toEqual(valid)
  })

  it.each([
    ['no id', { ...row(), id: '' }],
    ['no sighting', { ...row(), sighting_id: undefined }],
    ['no author', { ...row(), author_id: '' }],
    ['empty body', { ...row(), body: '' }],
    ['body over 1000', { ...row(), body: 'a'.repeat(1001) }],
    ['bad date', { ...row(), created_at: 'ayer' }],
    ['bad deleted_at', { ...row(), deleted_at: 'ayer' }],
    ['parent of the wrong type', { ...row(), parent_id: 5 }],
    ['not an object', 'x'],
    ['null', null],
  ])('rejects %s', (_, raw) => {
    expect(parseCommentRow(raw)).toBeNull()
  })

  it('keeps the soft-delete timestamp', () => {
    const deleted = { ...row(), deleted_at: '2026-05-10T14:00:00.000Z', body: DELETED_PLACEHOLDER }
    expect(parseCommentRow(deleted)?.deleted_at).toBe('2026-05-10T14:00:00.000Z')
  })
})

describe('parseComment', () => {
  it('takes the author name from the embedded profile', () => {
    expect(parseComment({ ...row(), author: { display_name: 'Lucía' } })?.author_name).toBe('Lucía')
  })

  it.each([
    ['no profile', { ...row(), author: null }],
    ['profile missing', row()],
  ])('falls back to a neutral name with %s', (_, raw) => {
    expect(parseComment(raw)?.author_name).toBe(UNKNOWN_AUTHOR)
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
  ])('shows "Rescatista" when the profile name is %s, and when there is no profile', (_, display_name) => {
    expect(parseComment({ ...row(), author: { display_name } })?.author_name).toBe('Rescatista')
    expect(parseComment({ ...row(), author: null })?.author_name).toBe('Rescatista')
  })

  it('keeps a custom name as written, without surrounding spaces', () => {
    expect(parseComment({ ...row(), author: { display_name: '  Lucía ' } })?.author_name).toBe('Lucía')
  })

  it('drops the embedded object from the result', () => {
    expect(parseComment({ ...row(), author: { display_name: 'Lucía' } })).not.toHaveProperty('author')
  })

  it('rejects a bad row', () => {
    expect(parseComment({ ...row(), body: '' })).toBeNull()
  })
})

describe('parseComments', () => {
  it('returns the valid rows and drops invalid ones', () => {
    const good = { ...row(), author: { display_name: 'Ana' } }
    expect(parseComments([good, { id: 'broken' }, null]).map((c) => c.id)).toEqual([good.id])
  })

  it('returns nothing when the payload is not a list', () => {
    expect(parseComments(null)).toEqual([])
    expect(parseComments({})).toEqual([])
  })
})
