import { useCallback, useEffect, useState } from 'react'
import type { Sighting } from '../sightings/source'
import { HISTORY_LIMIT, type OwnComment } from './history'
import type { HistorySource } from './historySource'

export type HistoryState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; sightings: Sighting[]; comments: OwnComment[] }

/** Reads the user's own sightings and comments when it mounts, and again on `retry`. */
export function useHistory(source: HistorySource | null, userId: string | null) {
  const [state, setState] = useState<HistoryState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!source || !userId) return
    let current = true
    Promise.all([source.listSightings(userId, HISTORY_LIMIT), source.listComments(userId, HISTORY_LIMIT)]).then(
      ([sightings, comments]) => current && setState({ status: 'ready', sightings, comments }),
      () => current && setState({ status: 'error' }),
    )
    return () => {
      current = false
    }
  }, [source, userId, attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])

  return { state, retry }
}
