import { describe, expect, it } from 'vitest'
import { applyDelete, applyLoad, applyUpsert, type SightingsState } from './store'
import { makeSighting } from './testing'

const BBOX = { minLng: -58.5, minLat: -34.7, maxLng: -58.3, maxLat: -34.5 }
const empty = (): SightingsState => new Map()
const LOAD = { bbox: BBOX, limit: 500, keep: new Set<string>() }

describe('applyUpsert', () => {
  it('adds a row keyed by id', () => {
    const row = makeSighting()
    expect(applyUpsert(empty(), row).get(row.id)).toEqual(row)
  })

  it('never duplicates: the same id replaces the row', () => {
    const row = makeSighting()
    const state = applyUpsert(applyUpsert(empty(), row), { ...row, status: 'rescued' })
    expect(state.size).toBe(1)
    expect(state.get(row.id)?.status).toBe('rescued')
  })

  it('removes the row when it comes with closed_at', () => {
    const row = makeSighting()
    const state = applyUpsert(applyUpsert(empty(), row), { ...row, closed_at: '2026-05-10T13:00:00.000Z' })
    expect(state.has(row.id)).toBe(false)
  })

  it('does not mutate the previous state', () => {
    const before = empty()
    applyUpsert(before, makeSighting())
    expect(before.size).toBe(0)
  })
})

describe('applyDelete', () => {
  it('removes the row; unknown ids are ignored', () => {
    const row = makeSighting()
    const state = applyUpsert(empty(), row)
    expect(applyDelete(state, row.id).size).toBe(0)
    expect(applyDelete(state, 'nope').size).toBe(1)
  })
})

describe('applyLoad', () => {
  it('merges loaded rows without duplicating rows already there', () => {
    const a = makeSighting()
    const b = makeSighting()
    const state = applyLoad(applyUpsert(empty(), a), [a, b], LOAD)
    expect([...state.keys()].sort()).toEqual([a.id, b.id].sort())
  })

  it('ignores rows that come closed', () => {
    const row = makeSighting({ closed_at: '2026-05-10T13:00:00.000Z' })
    expect(applyLoad(empty(), [row], LOAD).size).toBe(0)
  })

  it('drops rows inside the loaded area that the server no longer returns (closed while disconnected)', () => {
    const stale = makeSighting()
    const state = applyLoad(applyUpsert(empty(), stale), [], LOAD)
    expect(state.has(stale.id)).toBe(false)
  })

  it('keeps rows outside the loaded area', () => {
    const outside = makeSighting({ lat: -35.5 })
    expect(applyLoad(applyUpsert(empty(), outside), [], LOAD).has(outside.id)).toBe(true)
  })

  it('does not drop anything when the result hit the cap (the area has more rows than returned)', () => {
    const existing = makeSighting()
    const rows = [makeSighting(), makeSighting()]
    const state = applyLoad(applyUpsert(empty(), existing), rows, { ...LOAD, limit: 2 })
    expect(state.has(existing.id)).toBe(true)
  })

  it('leaves alone rows touched by a live event while the load was in flight', () => {
    const live = makeSighting({ status: 'rescued' })
    const state0 = applyUpsert(empty(), live)
    const keep = new Set([live.id])
    // The older fetch snapshot has a previous version of the row and misses another live one.
    const state = applyLoad(state0, [{ ...live, status: 'lost' }], { ...LOAD, keep })
    expect(state.get(live.id)?.status).toBe('rescued')
    const gone = makeSighting()
    const state2 = applyLoad(applyUpsert(empty(), gone), [], { ...LOAD, keep: new Set([gone.id]) })
    expect(state2.has(gone.id)).toBe(true)
  })
})
