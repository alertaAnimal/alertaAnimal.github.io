import { useCallback, useEffect, useRef, useState } from 'react'
import { expandBbox } from './geo'
import { NEARBY_LOAD_RADIUS_M, bboxAround, movedMeaningfully } from './nearby'
import type { Bbox, ConnectionStatus, LatLng, Sighting, SightingsSource } from './source'
import { applyDelete, applyLoad, applyUpsert, type SightingsState } from './store'

export const MAX_ROWS = 500
export const DEBOUNCE_MS = 300
/** Extra area loaded around the viewport, as a fraction of its size. */
const MARGIN = 0.25

/** The two areas that are loaded: what the map shows, and what is around the user (S12). */
type Kind = 'viewport' | 'nearby'

/** Per area: the box to load, the request in flight (older answers are ignored) and the ids live events touched meanwhile. */
type Loader = { area: Bbox | null; request: number; touched: Set<string> }
const newLoader = (): Loader => ({ area: null, request: 0, touched: new Set() })

/**
 * The single sightings store: loads of the visible area and of the area around the user, plus live events,
 * merged by id. `position` is where the user is (null when unknown); the nearby area follows it, never the map.
 */
export function useSightings(source: SightingsSource | null, position: LatLng | null = null) {
  const [sightings, setSightings] = useState<SightingsState>(() => new Map())
  const [status, setStatus] = useState<ConnectionStatus>('connecting')
  const [errors, setErrors] = useState<Record<Kind, boolean>>({ viewport: false, nearby: false })
  const loaders = useRef<Record<Kind, Loader>>({ viewport: newLoader(), nearby: newLoader() })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Where the nearby area was last loaded (and for which source), to ignore GPS jitter.
  const anchor = useRef<{ point: LatLng; source: SightingsSource | null } | null>(null)

  const load = useCallback(
    async (kind: Kind) => {
      const loader = loaders.current[kind]
      if (!source || !loader.area) return
      const bbox = loader.area
      const id = ++loader.request
      const keep = (loader.touched = new Set())
      try {
        const rows = await source.fetchInBbox(bbox, MAX_ROWS)
        if (id !== loader.request) return
        setSightings((state) => applyLoad(state, rows, { bbox, limit: MAX_ROWS, keep }))
        setErrors((previous) => ({ ...previous, [kind]: false }))
      } catch {
        if (id === loader.request) setErrors((previous) => ({ ...previous, [kind]: true }))
      }
    },
    [source],
  )

  /** A live event spoke about this id: an answer that was already in flight must not overwrite it. */
  const touch = useCallback((id: string) => {
    loaders.current.viewport.touched.add(id)
    loaders.current.nearby.touched.add(id)
  }, [])

  useEffect(() => {
    if (!source) return
    let previous: ConnectionStatus = 'connecting'
    const unsubscribe = source.subscribe({
      onInsert: (sighting) => {
        touch(sighting.id)
        setSightings((state) => applyUpsert(state, sighting))
      },
      onUpdate: (sighting) => {
        touch(sighting.id)
        setSightings((state) => applyUpsert(state, sighting))
      },
      onDelete: (id) => {
        touch(id)
        setSightings((state) => applyDelete(state, id))
      },
      onStatus: (next) => {
        setStatus(next)
        // Events may have been missed while not connected: reload both areas.
        if (next === 'connected' && previous !== 'connected') {
          void load('viewport')
          void load('nearby')
        }
        previous = next
      },
    })
    return () => {
      unsubscribe()
      clearTimeout(timer.current)
    }
  }, [source, load, touch])

  // The area around the user: loaded with the first position and again after moving meaningfully.
  const lat = position?.lat
  const lng = position?.lng
  useEffect(() => {
    if (lat === undefined || lng === undefined) {
      anchor.current = null
      loaders.current.nearby.area = null
      return
    }
    const point = { lat, lng }
    const last = anchor.current
    if (last && last.source === source && !movedMeaningfully(last.point, point)) return
    anchor.current = { point, source }
    loaders.current.nearby.area = bboxAround(point, NEARBY_LOAD_RADIUS_M)
    void load('nearby')
  }, [lat, lng, source, load])

  /** A change the user just made (a new sighting, a closure): it does not wait for Realtime or the next load. */
  const upsertLocal = useCallback(
    (sighting: Sighting) => {
      touch(sighting.id)
      setSightings((state) => applyUpsert(state, sighting))
    },
    [touch],
  )

  /** Call with the visible area whenever the map stops moving; loads it (plus a margin) after a pause. */
  const requestArea = useCallback(
    (viewport: Bbox) => {
      loaders.current.viewport.area = expandBbox(viewport, MARGIN)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void load('viewport'), DEBOUNCE_MS)
    },
    [load],
  )

  return { sightings, status, loadError: errors.viewport || errors.nearby, requestArea, upsertLocal }
}
