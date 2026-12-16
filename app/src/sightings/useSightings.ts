import { useCallback, useEffect, useRef, useState } from 'react'
import { expandBbox } from './geo'
import type { Bbox, ConnectionStatus, Sighting, SightingsSource } from './source'
import { applyDelete, applyLoad, applyUpsert, type SightingsState } from './store'

export const MAX_ROWS = 500
export const DEBOUNCE_MS = 300
/** Extra area loaded around the viewport, as a fraction of its size. */
const MARGIN = 0.25

/** The single sightings store: bbox loads and live events merged by id. */
export function useSightings(source: SightingsSource | null) {
  const [sightings, setSightings] = useState<SightingsState>(() => new Map())
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [loadError, setLoadError] = useState(false)
  const area = useRef<Bbox | null>(null)
  const request = useRef(0)
  const touched = useRef(new Set<string>())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const load = useCallback(async () => {
    if (!source || !area.current) return
    const bbox = area.current
    const id = ++request.current
    const keep = (touched.current = new Set())
    try {
      const rows = await source.fetchInBbox(bbox, MAX_ROWS)
      if (id !== request.current) return
      setSightings((state) => applyLoad(state, rows, { bbox, limit: MAX_ROWS, keep }))
      setLoadError(false)
    } catch {
      if (id === request.current) setLoadError(true)
    }
  }, [source])

  useEffect(() => {
    if (!source) return
    let previous: ConnectionStatus = 'connecting'
    const unsubscribe = source.subscribe({
      onInsert: (sighting) => {
        touched.current.add(sighting.id)
        setSightings((state) => applyUpsert(state, sighting))
      },
      onUpdate: (sighting) => {
        touched.current.add(sighting.id)
        setSightings((state) => applyUpsert(state, sighting))
      },
      onDelete: (id) => {
        touched.current.add(id)
        setSightings((state) => applyDelete(state, id))
      },
      onStatus: (next) => {
        setStatus(next)
        // Events may have been missed while not connected: reload the visible area.
        if (next === 'connected' && previous !== 'connected') void load()
        previous = next
      },
    })
    return () => {
      unsubscribe()
      clearTimeout(timer.current)
    }
  }, [source, load])

  /** A change the user just made (a new sighting, a closure): it does not wait for Realtime or the next load. */
  const upsertLocal = useCallback((sighting: Sighting) => {
    touched.current.add(sighting.id)
    setSightings((state) => applyUpsert(state, sighting))
  }, [])

  /** Call with the visible area whenever the map stops moving; loads it (plus a margin) after a pause. */
  const requestArea = useCallback(
    (viewport: Bbox) => {
      area.current = expandBbox(viewport, MARGIN)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void load(), DEBOUNCE_MS)
    },
    [load],
  )

  return { sightings, status, loadError, requestArea, upsertLocal }
}
