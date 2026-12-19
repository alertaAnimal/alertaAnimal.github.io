import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import type { ConnectionStatus } from '../sightings/source'
import { REQUEST_TIMEOUT_MS, bounded } from '../sightings/supabaseActions'
import { getSupabaseClient } from '../supabaseClient'
import { UNKNOWN_AUTHOR, authorName, parseComment, parseCommentRow, parseComments, type Comment } from './schema'
import type { CommentHandlers, CommentsSource, NewComment } from './source'

export type CommentsClientLike = Pick<SupabaseClient, 'from' | 'channel' | 'removeChannel'>

// comments.author_id references profiles, so PostgREST can embed the display name in the same request.
const COLUMNS = 'id,sighting_id,author_id,parent_id,body,created_at,deleted_at,author:profiles(display_name)'

const CONNECTION: Record<string, ConnectionStatus> = {
  SUBSCRIBED: 'connected',
  TIMED_OUT: 'disconnected',
  CLOSED: 'disconnected',
  CHANNEL_ERROR: 'disconnected',
}

type Change = { new: unknown }
type ErrorLike = { message?: string } | null

const fail = (error: ErrorLike, fallback: string): never => {
  throw new Error(error?.message || fallback)
}

const profileSchema = z.object({ display_name: z.string().min(1) })

export function createSupabaseCommentsSource(
  client: CommentsClientLike,
  now: () => Date = () => new Date(),
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): CommentsSource {
  // Names of authors seen in live events. The promise is cached so events of one author keep their order.
  const names = new Map<string, Promise<string>>()

  const nameOf = (authorId: string): Promise<string> => {
    const known = names.get(authorId)
    if (known) return known
    const lookup = (async () => {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('profiles').select('display_name').eq('id', authorId).abortSignal(signal).maybeSingle(),
      )
      const profile = profileSchema.safeParse(data)
      if (error || !profile.success) throw new Error('profile not found')
      return authorName(profile.data.display_name)
    })()
    names.set(authorId, lookup)
    // A failed lookup is not remembered: the next event of that author tries again.
    lookup.catch(() => names.delete(authorId))
    return lookup
  }

  return {
    async list(sightingId: string): Promise<Comment[]> {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('comments').select(COLUMNS).eq('sighting_id', sightingId).order('created_at').order('id').abortSignal(signal),
      )
      if (error) fail(error, 'comment list failed')
      return parseComments(data)
    },

    async add({ sightingId, parentId, body }: NewComment): Promise<Comment> {
      // author_id is not sent: the database fills it with the signed-in user.
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('comments').insert({ sighting_id: sightingId, parent_id: parentId, body }).select(COLUMNS).abortSignal(signal).single(),
      )
      if (error) fail(error, 'comment failed')
      const comment = parseComment(data)
      if (!comment) throw new Error('comments insert returned an unexpected row')
      return comment
    },

    async softDelete(commentId: string): Promise<void> {
      const { data, error } = await bounded(timeoutMs, (signal) =>
        client.from('comments').update({ deleted_at: now().toISOString() }).eq('id', commentId).select('id').abortSignal(signal),
      )
      if (error) fail(error, 'delete failed')
      // RLS hides rows that are not yours, and a deleted comment is final: "nothing updated" means it was not deleted.
      if (!Array.isArray(data) || data.length === 0) throw new Error('nothing was deleted')
    },

    subscribe(sightingId: string, handlers: CommentHandlers) {
      let active = true
      const deliver = async (change: Change) => {
        const row = parseCommentRow(change.new)
        if (!row || row.sighting_id !== sightingId) return
        let author_name: string
        try {
          author_name = await nameOf(row.author_id)
        } catch {
          author_name = UNKNOWN_AUTHOR
        }
        if (active) handlers.onChange({ ...row, author_name })
      }
      const filter = `sighting_id=eq.${sightingId}`
      const channel = client
        .channel(`comments:${sightingId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comments', filter }, (change: Change) => void deliver(change))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'comments', filter }, (change: Change) => void deliver(change))
        .subscribe((status: string) => {
          const connection = CONNECTION[status]
          if (active && connection) handlers.onStatus(connection)
        })
      return () => {
        active = false
        void client.removeChannel(channel)
      }
    },
  }
}

/** A Supabase-backed source, or null when the project URL or anon key is missing. */
export function createCommentsSource(env: Record<string, string | undefined>): CommentsSource | null {
  const client = getSupabaseClient(env)
  return client ? createSupabaseCommentsSource(client) : null
}
