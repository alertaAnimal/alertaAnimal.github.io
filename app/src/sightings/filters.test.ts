import { describe, expect, it } from 'vitest'
import { DEFAULT_FILTERS, HOUR, countActiveFilters, filterSightings, isStale } from './filters'
import { makeSighting } from './testing'

const NOW = Date.parse('2026-05-10T12:00:00.000Z')
const hoursAgo = (hours: number) => new Date(NOW - hours * HOUR).toISOString()

describe('filterSightings', () => {
  const dog = makeSighting({ species: 'dog', status: 'lost' })
  const cat = makeSighting({ species: 'cat', status: 'injured' })
  const other = makeSighting({ species: 'other', status: 'rescued' })
  const all = [dog, cat, other]

  it('returns everything with the default filters', () => {
    expect(filterSightings(all, DEFAULT_FILTERS, NOW)).toEqual(all)
  })

  it('filters by species', () => {
    expect(filterSightings(all, { ...DEFAULT_FILTERS, species: 'cat' }, NOW)).toEqual([cat])
    expect(filterSightings(all, { ...DEFAULT_FILTERS, species: 'other' }, NOW)).toEqual([other])
  })

  it('filters by status', () => {
    expect(filterSightings(all, { ...DEFAULT_FILTERS, status: 'rescued' }, NOW)).toEqual([other])
  })

  it('combines filters', () => {
    expect(filterSightings(all, { ...DEFAULT_FILTERS, species: 'dog', status: 'injured' }, NOW)).toEqual([])
  })

  it('keeps a sighting exactly 24 h old and drops one a bit older (24 h filter)', () => {
    const exact = makeSighting({ created_at: hoursAgo(24) })
    const older = makeSighting({ created_at: new Date(NOW - 24 * HOUR - 1).toISOString() })
    const filters = { ...DEFAULT_FILTERS, age: '24h' as const }
    expect(filterSightings([exact, older], filters, NOW)).toEqual([exact])
  })

  it('keeps a sighting exactly 72 h old and drops one a bit older (72 h filter)', () => {
    const exact = makeSighting({ created_at: hoursAgo(72) })
    const older = makeSighting({ created_at: new Date(NOW - 72 * HOUR - 1).toISOString() })
    const filters = { ...DEFAULT_FILTERS, age: '72h' as const }
    expect(filterSightings([exact, older], filters, NOW)).toEqual([exact])
  })

  it('keeps old sightings with the "all" age filter', () => {
    const old = makeSighting({ created_at: hoursAgo(500) })
    expect(filterSightings([old], DEFAULT_FILTERS, NOW)).toEqual([old])
  })
})

describe('isStale', () => {
  it('is not stale at exactly 72 h, stale right after', () => {
    expect(isStale(makeSighting({ created_at: hoursAgo(72) }), NOW)).toBe(false)
    expect(isStale(makeSighting({ created_at: new Date(NOW - 72 * HOUR - 1).toISOString() }), NOW)).toBe(true)
  })

  it('is not stale when recent', () => {
    expect(isStale(makeSighting({ created_at: hoursAgo(1) }), NOW)).toBe(false)
  })
})

describe('countActiveFilters (C5)', () => {
  it('is 0 with the default filters', () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0)
  })

  it('counts each filter that differs from its default', () => {
    expect(countActiveFilters({ ...DEFAULT_FILTERS, species: 'cat' })).toBe(1)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, species: 'cat', status: 'injured' })).toBe(2)
    expect(countActiveFilters({ species: 'dog', status: 'lost', age: '24h' })).toBe(3)
  })

  it('counts the age filter when it is not "Todas"', () => {
    expect(countActiveFilters({ ...DEFAULT_FILTERS, age: '72h' })).toBe(1)
  })
})
