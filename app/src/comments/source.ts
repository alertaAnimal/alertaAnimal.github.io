import type { ConnectionStatus } from '../sightings/source'
import type { Comment } from './schema'

// App-owned boundary through which the UI reads, writes and follows comments. The Supabase
// implementation is in supabaseSource.ts, the in-memory one for tests in testing.ts.

export type NewComment = { sightingId: string; parentId: string | null; body: string }

export type CommentHandlers = {
  /** A comment of the sighting was inserted or updated (for example soft-deleted), author name included. */
  onChange: (comment: Comment) => void
  onStatus: (status: ConnectionStatus) => void
}

export interface CommentsSource {
  /** Every comment of the sighting, oldest first. Rows are already validated. Rejects with an Error on failure. */
  list(sightingId: string): Promise<Comment[]>
  /** The signed-in user comments (or replies, with `parentId`). Resolves with the stored row; rejects with an Error on failure. */
  add(input: NewComment): Promise<Comment>
  /** The author hides their own comment. Rejects with an Error if nothing was updated. */
  softDelete(commentId: string): Promise<void>
  /** Live INSERT and UPDATE of the sighting's comments. Returns the function that stops listening. */
  subscribe(sightingId: string, handlers: CommentHandlers): () => void
}
