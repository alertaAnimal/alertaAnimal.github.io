// Test helpers shared by the comments, SightingDetail and App tests (no test runner imports).
import type { ConnectionStatus } from '../sightings/source'
import type { Comment } from './schema'
import type { CommentHandlers, CommentsSource, NewComment } from './source'

let counter = 0

export const SIGHTING_ID = '00000000-0000-4000-8000-0000000000aa'

export function makeComment(overrides: Partial<Comment> = {}): Comment {
  counter += 1
  return {
    id: `c0000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    sighting_id: SIGHTING_ID,
    author_id: 'author-1',
    author_name: 'Martín',
    parent_id: null,
    body: 'Lo vi recién en la plaza',
    created_at: '2026-05-10T13:50:00.000Z',
    deleted_at: null,
    ...overrides,
  }
}

/** In-memory CommentsSource: tests choose what a list returns, which calls fail, and push live events by hand. */
export class FakeCommentsSource implements CommentsSource {
  rows: Comment[] = []
  listCalls: string[] = []
  added: NewComment[] = []
  deleted: string[] = []
  listError: Error | null = null
  addError: Error | null = null
  deleteError: Error | null = null
  /** Holds the next add() until it resolves (tests of the "sending" state). */
  addGate: Promise<void> | null = null
  handlers: CommentHandlers | null = null
  subscribedTo: string | null = null
  unsubscribed = false

  private me: { id: string; name: string }

  constructor(me: { id: string; name: string } = { id: 'user-1', name: 'Luna' }) {
    this.me = me
  }

  list = async (sightingId: string): Promise<Comment[]> => {
    this.listCalls.push(sightingId)
    if (this.listError) throw this.listError
    return this.rows.filter((row) => row.sighting_id === sightingId)
  }

  add = async (input: NewComment): Promise<Comment> => {
    if (this.addGate) await this.addGate
    if (this.addError) throw this.addError
    this.added.push(input)
    const comment = makeComment({
      sighting_id: input.sightingId,
      parent_id: input.parentId,
      body: input.body,
      author_id: this.me.id,
      author_name: this.me.name,
      created_at: new Date().toISOString(),
    })
    this.rows.push(comment)
    return comment
  }

  softDelete = async (commentId: string): Promise<void> => {
    if (this.deleteError) throw this.deleteError
    this.deleted.push(commentId)
  }

  subscribe = (sightingId: string, handlers: CommentHandlers): (() => void) => {
    this.handlers = handlers
    this.subscribedTo = sightingId
    this.unsubscribed = false
    return () => {
      this.handlers = null
      this.unsubscribed = true
    }
  }

  emit(comment: Comment) {
    this.handlers?.onChange(comment)
  }
  setStatus(status: ConnectionStatus) {
    this.handlers?.onStatus(status)
  }
}
