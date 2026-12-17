import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { inBbox } from './geo'
import { NEARBY_GRID_MARGIN_M, NEARBY_GRID_STEP_DEG, NEARBY_LOAD_RADIUS_M, nearbyQueryBox } from './nearby'
import type { LatLng } from './source'
import { DEBOUNCE_MS, MAX_ROWS, useSightings } from './useSightings'
import { FakeSightingsSource, makeSighting } from './testing'

const VIEW = { minLng: -58.4, minLat: -34.62, maxLng: -58.36, maxLat: -34.58 }

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
  })
}

describe('useSightings', () => {
  let source: FakeSightingsSource
  beforeEach(() => {
    vi.useFakeTimers()
    source = new FakeSightingsSource()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('subscribes once and unsubscribes on unmount', () => {
    const { unmount } = renderHook(() => useSightings(source))
    expect(source.handlers).not.toBeNull()
    unmount()
    expect(source.unsubscribed).toBe(true)
  })

  it('does nothing without a source', () => {
    const { result } = renderHook(() => useSightings(null))
    act(() => result.current.requestArea(VIEW))
    expect(result.current.sightings.size).toBe(0)
  })

  it('debounces area requests: one fetch with the last area, plus a margin, capped at 500', async () => {
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea({ ...VIEW, minLng: -58.9 }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1)
    })
    expect(source.fetches).toHaveLength(0)
    act(() => result.current.requestArea(VIEW))
    await flush()
    expect(source.fetches).toHaveLength(1)
    const { bbox, limit } = source.fetches[0]
    expect(limit).toBe(MAX_ROWS)
    expect(MAX_ROWS).toBe(500)
    expect(bbox.minLng).toBeLessThan(VIEW.minLng)
    expect(bbox.maxLat).toBeGreaterThan(VIEW.maxLat)
  })

  it('puts the loaded rows in the store', async () => {
    const row = makeSighting()
    source.rows = [row]
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea(VIEW))
    await flush()
    expect(result.current.sightings.get(row.id)).toEqual(row)
    expect(result.current.loadError).toBe(false)
  })

  it('merges live insert/update/delete into the same store without duplicates', async () => {
    const row = makeSighting()
    source.rows = [row]
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea(VIEW))
    await flush()

    act(() => source.insert(row))
    expect(result.current.sightings.size).toBe(1)

    act(() => source.update({ ...row, status: 'injured' }))
    expect(result.current.sightings.get(row.id)?.status).toBe('injured')

    const other = makeSighting()
    act(() => source.insert(other))
    expect(result.current.sightings.size).toBe(2)

    act(() => source.update({ ...other, closed_at: '2026-05-10T13:00:00.000Z' }))
    expect(result.current.sightings.has(other.id)).toBe(false)

    act(() => source.remove(row.id))
    expect(result.current.sightings.size).toBe(0)
  })

  it('does not bring back a row deleted while its fetch was in flight', async () => {
    const row = makeSighting()
    let finish: (rows: typeof source.rows) => void = () => {}
    source.fetchInBbox = () => new Promise((resolve) => (finish = resolve))
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea(VIEW))
    await flush() // the fetch is now in flight
    act(() => source.insert(row))
    act(() => source.remove(row.id))
    await act(async () => finish([row])) // a snapshot taken before the delete
    expect(result.current.sightings.has(row.id)).toBe(false)
  })

  it('tracks the connection status', () => {
    const { result } = renderHook(() => useSightings(source))
    act(() => source.setStatus('connected'))
    expect(result.current.status).toBe('connected')
    act(() => source.setStatus('disconnected'))
    expect(result.current.status).toBe('disconnected')
  })

  it('reloads the visible area after reconnecting, and drops what closed meanwhile', async () => {
    const closedMeanwhile = makeSighting({ lat: -34.6, lng: -58.38 })
    source.rows = [closedMeanwhile]
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea(VIEW))
    await flush()
    act(() => source.setStatus('connected'))
    await act(async () => {})
    const fetchesBefore = source.fetches.length

    act(() => source.setStatus('disconnected'))
    expect(source.fetches).toHaveLength(fetchesBefore)
    source.rows = []
    act(() => source.setStatus('connected'))
    await act(async () => {})

    expect(source.fetches).toHaveLength(fetchesBefore + 1)
    expect(source.fetches.at(-1)!.bbox.minLng).toBeLessThan(VIEW.minLng)
    expect(result.current.sightings.has(closedMeanwhile.id)).toBe(false)
  })

  it('does not fetch on connect when no area is known yet', async () => {
    renderHook(() => useSightings(source))
    act(() => source.setStatus('connected'))
    await act(async () => {})
    expect(source.fetches).toHaveLength(0)
  })

  it('flags a failed load and clears the flag on the next good one', async () => {
    source.error = new Error('network')
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea(VIEW))
    await flush()
    expect(result.current.loadError).toBe(true)

    source.error = null
    act(() => result.current.requestArea(VIEW))
    await flush()
    expect(result.current.loadError).toBe(false)
  })

  it('upsertLocal adds a sighting the user just made, and a closed one leaves (no wait for Realtime)', () => {
    const { result } = renderHook(() => useSightings(source))
    const mine = makeSighting({ description: 'Mío' })
    act(() => result.current.upsertLocal(mine))
    expect(result.current.sightings.get(mine.id)).toEqual(mine)
    act(() => result.current.upsertLocal({ ...mine, status: 'rescued', closed_at: '2026-05-10T13:00:00.000Z' }))
    expect(result.current.sightings.has(mine.id)).toBe(false)
  })

  it('upsertLocal wins over a load that was already in flight', async () => {
    const stale = makeSighting({ description: 'Viejo' })
    let release: () => void = () => {}
    source.fetchInBbox = () => new Promise((resolve) => (release = () => resolve([stale])))
    const { result } = renderHook(() => useSightings(source))
    act(() => result.current.requestArea(VIEW))
    await flush() // the fetch has started and is waiting
    act(() => result.current.upsertLocal({ ...stale, closed_at: '2026-05-10T13:00:00.000Z' }))
    await act(async () => release())
    expect(result.current.sightings.has(stale.id)).toBe(false)
  })

  describe('nearby area (S12): loaded around the user, never around the map', () => {
    const USER = { lat: -34.6037, lng: -58.3816 }
    const M = 1 / 111_195
    const north = (meters: number): LatLng => ({ lat: USER.lat + meters * M, lng: USER.lng })

    it('does not fetch anything without a position, and a pan fetches only the visible area', async () => {
      const { result } = renderHook(() => useSightings(source, null))
      await act(async () => {})
      expect(source.fetches).toHaveLength(0)
      act(() => result.current.requestArea(VIEW))
      await flush()
      expect(source.fetches).toHaveLength(1)
    })

    it('fetches the box around the user (radius plus the refresh margin, capped at 500) as soon as there is a position', async () => {
      renderHook(() => useSightings(source, USER))
      await act(async () => {})
      expect(source.fetches).toHaveLength(1)
      const { bbox, limit } = source.fetches[0]
      expect(limit).toBe(MAX_ROWS)
      expect(inBbox(USER, bbox)).toBe(true)
      expect(inBbox(north(NEARBY_LOAD_RADIUS_M - 20), bbox)).toBe(true)
      expect(inBbox(north(NEARBY_LOAD_RADIUS_M + NEARBY_GRID_MARGIN_M + 200), bbox)).toBe(false)
    })

    it('sends a box centered on the ~500 m grid, not on the exact position, and still holds everything within 2 km of the user', async () => {
      const user = { lat: -34.6049, lng: -58.3801 } // at the edge of its grid cell
      renderHook(() => useSightings(source, user))
      await act(async () => {})
      const { bbox } = source.fetches[0]
      const centerLat = (bbox.minLat + bbox.maxLat) / 2
      const centerLng = (bbox.minLng + bbox.maxLng) / 2
      expect(centerLat / NEARBY_GRID_STEP_DEG).toBeCloseTo(Math.round(centerLat / NEARBY_GRID_STEP_DEG), 6)
      expect(centerLng / NEARBY_GRID_STEP_DEG).toBeCloseTo(Math.round(centerLng / NEARBY_GRID_STEP_DEG), 6)
      expect(Math.abs(centerLat - user.lat)).toBeGreaterThan(1e-5)
      const lngPerM = M / Math.cos((user.lat * Math.PI) / 180)
      for (const meters of [2000, -2000]) {
        expect(inBbox({ lat: user.lat + meters * M, lng: user.lng }, bbox)).toBe(true)
        expect(inBbox({ lat: user.lat, lng: user.lng + meters * lngPerM }, bbox)).toBe(true)
      }
    })

    it('sends the same box for any position of the same cell', async () => {
      const first = { lat: -34.6049, lng: -58.3801 }
      const second = { lat: -34.6051, lng: -58.3799 } // ~25 m away, same cell
      renderHook(() => useSightings(source, first))
      await act(async () => {})
      expect(source.fetches[0].bbox).toEqual(nearbyQueryBox(second))
    })

    it('puts what it loads in the same store, next to the visible-area rows', async () => {
      const near = makeSighting({ ...north(500), description: 'Cerca' })
      const farView = { minLng: -64.2, minLat: -31.44, maxLng: -64.16, maxLat: -31.4 }
      const inView = makeSighting({ description: 'En el mapa', lat: -31.42, lng: -64.18 })
      const calls: ((rows: typeof source.rows) => void)[] = []
      source.fetchInBbox = () => new Promise((resolve) => calls.push((rows) => resolve(rows)))
      const { result } = renderHook(() => useSightings(source, USER))
      act(() => result.current.requestArea(farView))
      await flush() // both requests are now in flight
      expect(calls).toHaveLength(2)
      await act(async () => calls[0]([near]))
      await act(async () => calls[1]([inView]))
      // Neither load cancelled the other.
      expect(result.current.sightings.has(near.id)).toBe(true)
      expect(result.current.sightings.has(inView.id)).toBe(true)
    })

    it('does not refetch for GPS jitter, and refetches once the user moved 500 m', async () => {
      const { rerender } = renderHook(({ position }: { position: LatLng }) => useSightings(source, position), { initialProps: { position: USER } })
      await act(async () => {})
      expect(source.fetches).toHaveLength(1)

      rerender({ position: north(300) })
      await act(async () => {})
      expect(source.fetches).toHaveLength(1)

      rerender({ position: north(600) })
      await act(async () => {})
      expect(source.fetches).toHaveLength(2)
      expect(inBbox(north(600), source.fetches[1].bbox)).toBe(true)
    })

    it('measures the move from the last loaded position, not from the last fix', async () => {
      const { rerender } = renderHook(({ position }: { position: LatLng }) => useSightings(source, position), { initialProps: { position: USER } })
      await act(async () => {})
      for (const meters of [200, 400, 450]) {
        rerender({ position: north(meters) })
        await act(async () => {})
      }
      expect(source.fetches).toHaveLength(1)
      rerender({ position: north(520) })
      await act(async () => {})
      expect(source.fetches).toHaveLength(2)
    })

    it('reloads the nearby area after reconnecting, together with the visible area', async () => {
      // The map is looking at another city: the two areas are different boxes.
      const farView = { minLng: -64.2, minLat: -31.44, maxLng: -64.16, maxLat: -31.4 }
      const { result } = renderHook(() => useSightings(source, USER))
      act(() => result.current.requestArea(farView))
      await flush()
      act(() => source.setStatus('connected'))
      await act(async () => {})
      const before = source.fetches.length

      act(() => source.setStatus('disconnected'))
      act(() => source.setStatus('connected'))
      await act(async () => {})

      const reloaded = source.fetches.slice(before)
      expect(reloaded).toHaveLength(2)
      expect(reloaded.some(({ bbox }) => inBbox(USER, bbox))).toBe(true)
      expect(reloaded.some(({ bbox }) => inBbox({ lat: -31.42, lng: -64.18 }, bbox))).toBe(true)
    })

    it('drops a nearby sighting that was closed while it was not listening', async () => {
      const closed = makeSighting({ ...north(400) })
      source.rows = [closed]
      const { result } = renderHook(() => useSightings(source, USER))
      await act(async () => {})
      expect(result.current.sightings.has(closed.id)).toBe(true)

      source.rows = []
      act(() => source.setStatus('connected'))
      await act(async () => {})
      expect(result.current.sightings.has(closed.id)).toBe(false)
    })

    it('flags a failed nearby load and clears it on the next good one', async () => {
      source.error = new Error('network')
      const { result, rerender } = renderHook(({ position }: { position: LatLng }) => useSightings(source, position), { initialProps: { position: USER } })
      await act(async () => {})
      expect(result.current.loadError).toBe(true)

      source.error = null
      rerender({ position: north(900) })
      await act(async () => {})
      expect(result.current.loadError).toBe(false)
    })

    it('starts over when the source changes', async () => {
      const other = new FakeSightingsSource()
      const { rerender } = renderHook(({ s }) => useSightings(s, USER), { initialProps: { s: source } })
      await act(async () => {})
      rerender({ s: other })
      await act(async () => {})
      expect(other.fetches).toHaveLength(1)
    })
  })
})