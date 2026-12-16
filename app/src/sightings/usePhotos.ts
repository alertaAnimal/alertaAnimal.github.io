import { useEffect, useState } from 'react'
import type { SightingPhoto, SightingsActions } from './actions'

type State = { id: string; photos: SightingPhoto[]; error: boolean }

/** The photos of one sighting, loaded when it opens (and again if another one is opened). */
export function usePhotos(actions: SightingsActions | null, sightingId: string): { photos: SightingPhoto[]; error: boolean } {
  const [state, setState] = useState<State | null>(null)

  useEffect(() => {
    if (!actions) return
    let current = true
    actions.listPhotos(sightingId).then(
      (photos) => current && setState({ id: sightingId, photos, error: false }),
      () => current && setState({ id: sightingId, photos: [], error: true }),
    )
    return () => {
      current = false
    }
  }, [actions, sightingId])

  return state?.id === sightingId ? state : { photos: [], error: false }
}
