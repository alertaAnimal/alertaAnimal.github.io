import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
})
