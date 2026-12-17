import { describe, expect, it } from 'vitest'
import { DELETED_PLACEHOLDER } from './schema'
import { buildThread, countComments, displayBody, mergeComment, mergeComments } from './thread'
import { makeComment } from './testing'

const at = (minute: number) => `2026-05-10T13:${String(minute).padStart(2, '0')}:00.000Z`

describe('buildThread', () => {
  it('orders top-level comments chronologically, whatever the input order', () => {
    const a = makeComment({ created_at: at(10) })
    const b = makeComment({ created_at: at(20) })
    const c = makeComment({ created_at: at(30) })
    expect(buildThread([c, a, b]).map((node) => node.comment.id)).toEqual([a.id, b.id, c.id])
  })

  it('puts the replies under their parent, chronologically', () => {
    const parent = makeComment({ created_at: at(10) })
    const later = makeComment({ parent_id: parent.id, created_at: at(40) })
    const sooner = makeComment({ parent_id: parent.id, created_at: at(20) })
    const other = makeComment({ created_at: at(30) })
    const thread = buildThread([later, other, sooner, parent])
    expect(thread.map((node) => node.comment.id)).toEqual([parent.id, other.id])
    expect(thread[0].replies.map((reply) => reply.id)).toEqual([sooner.id, later.id])
    expect(thread[1].replies).toEqual([])
  })

  it('breaks ties by id so the order never flickers', () => {
    const one = makeComment({ id: 'b', created_at: at(10) })
    const two = makeComment({ id: 'a', created_at: at(10) })
    expect(buildThread([one, two]).map((node) => node.comment.id)).toEqual(['a', 'b'])
  })

  it('keeps the replies of a deleted comment', () => {
    const parent = makeComment({ deleted_at: at(15), body: DELETED_PLACEHOLDER })
    const reply = makeComment({ parent_id: parent.id, created_at: at(20) })
    const thread = buildThread([parent, reply])
    expect(thread).toHaveLength(1)
    expect(thread[0].replies.map((r) => r.id)).toEqual([reply.id])
  })

  it('shows a reply whose parent is not loaded as a top-level comment instead of losing it', () => {
    const orphan = makeComment({ parent_id: 'not-here' })
    expect(buildThread([orphan]).map((node) => node.comment.id)).toEqual([orphan.id])
  })

  it('returns an empty thread for no comments', () => {
    expect(buildThread([])).toEqual([])
  })
})

describe('displayBody', () => {
  it('shows the text of a live comment', () => {
    expect(displayBody(makeComment({ body: 'Hola' }))).toBe('Hola')
  })

  it('shows the placeholder for a deleted one, never its text', () => {
    expect(displayBody(makeComment({ body: 'texto viejo', deleted_at: at(5) }))).toBe('[comentario eliminado]')
  })
})

describe('mergeComment', () => {
  it('appends a new comment', () => {
    const a = makeComment()
    const b = makeComment()
    expect(mergeComment([a], b)).toEqual([a, b])
  })

  it('replaces a comment with the same id: no duplicates', () => {
    const a = makeComment({ body: 'viejo' })
    const updated = { ...a, body: 'nuevo' }
    expect(mergeComment([a], updated)).toEqual([updated])
    expect(mergeComment(mergeComment([a], a), a)).toHaveLength(1)
  })

  it('applies a soft delete arriving as an update', () => {
    const a = makeComment()
    const deleted = { ...a, body: DELETED_PLACEHOLDER, deleted_at: at(50) }
    expect(mergeComment([a], deleted)).toEqual([deleted])
  })

  it('never brings a deleted comment back from an older copy of it', () => {
    const deleted = makeComment({ deleted_at: at(50), body: DELETED_PLACEHOLDER })
    const stale = { ...deleted, deleted_at: null, body: 'texto' }
    expect(mergeComment([deleted], stale)).toEqual([deleted])
  })

  it('does not change the list it receives', () => {
    const list = [makeComment()]
    mergeComment(list, makeComment())
    expect(list).toHaveLength(1)
  })
})

describe('mergeComments', () => {
  it('merges a whole batch without duplicates', () => {
    const a = makeComment()
    const b = makeComment()
    const c = makeComment()
    expect(mergeComments([a, b], [b, c]).map((x) => x.id)).toEqual([a.id, b.id, c.id])
  })
})

describe('countComments', () => {
  it('counts the comments and replies that are not deleted', () => {
    const a = makeComment()
    const reply = makeComment({ parent_id: a.id })
    const gone = makeComment({ deleted_at: at(5) })
    expect(countComments([a, reply, gone])).toBe(2)
    expect(countComments([])).toBe(0)
  })
})
