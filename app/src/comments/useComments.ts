import { useCallback, useEffect, useState } from 'react'
import { DELETED_PLACEHOLDER, type Comment } from './schema'
import type { CommentsSource, NewComment } from './source'
import { mergeComment, mergeComments } from './thread'

export type LoadState = 'loading' | 'ready' | 'error'

type State = { comments: Comment[]; load: LoadState }

/**
 * The comments of one sighting: loaded when it opens, kept current with live events (merged by id, so a
 * comment never shows twice) and reloaded after a lost connection came back. Mount it once per sighting
 * (key it by the sighting id): it does not reset itself.
 */
export function useComments(source: CommentsSource, sightingId: string) {
  const [state, setState] = useState<State>({ comments: [], load: 'loading' })
  // Bumped by "Reintentar" to run the loading effect again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    let wasDown = false
    const load = () =>
      source.list(sightingId).then(
        // Merged, not replaced: a live event may have arrived while the list was on its way.
        (rows) => current && setState((s) => ({ comments: mergeComments(s.comments, rows), load: 'ready' })),
        () => current && setState((s) => ({ ...s, load: 'error' })),
      )
    const stop = source.subscribe(sightingId, {
      onChange: (comment) => current && setState((s) => ({ ...s, comments: mergeComment(s.comments, comment) })),
      onStatus: (status) => {
        if (status === 'disconnected') wasDown = true
        else if (status === 'connected' && wasDown) {
          wasDown = false
          void load()
        }
      },
    })
    void load()
    return () => {
      current = false
      stop()
    }
  }, [source, sightingId, attempt])

  const retry = useCallback(() => {
    setState((s) => ({ ...s, load: 'loading' }))
    setAttempt((n) => n + 1)
  }, [])

  /** Sends a comment (or a reply). Rejects when it fails; on success the stored row is already in the thread. */
  const add = useCallback(
    async (input: NewComment) => {
      const created = await source.add(input)
      setState((s) => ({ ...s, comments: mergeComment(s.comments, created) }))
      return created
    },
    [source],
  )

  /** Soft-deletes one of my comments. Rejects when it fails; on success the placeholder shows at once. */
  const remove = useCallback(
    async (comment: Comment) => {
      await source.softDelete(comment.id)
      const deleted = { ...comment, body: DELETED_PLACEHOLDER, deleted_at: new Date().toISOString() }
      setState((s) => ({ ...s, comments: mergeComment(s.comments, deleted) }))
    },
    [source],
  )

  return { comments: state.comments, load: state.load, retry, add, remove }
}
