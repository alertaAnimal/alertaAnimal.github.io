import { describe, expect, it } from 'vitest'
import { distanceMeters, expandBbox, formatAge, formatDistance, inBbox, sortForList } from './geo'
import { makeSighting } from './testing'

describe('distanceMeters', () => {
  it('is zero for the same point', () => {
    expect(distanceMeters({ lat: -34.6, lng: -58.4 }, { lat: -34.6, lng: -58.4 })).toBe(0)
  })

  it('measures one degree of latitude as about 111.2 km', () => {
    expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111195, -2)
  })
})

describe('formatDistance', () => {
  it('uses meters under 1 km, rounded to 10 m', () => {
    expect(formatDistance(347)).toBe('350 m')
  })
  it('uses km with a decimal comma from 1 km', () => {
    expect(formatDistance(1234)).toBe('1,2 km')
    expect(formatDistance(1000)).toBe('1,0 km')
  })
})

describe('formatAge', () => {
  const NOW = Date.parse('2026-05-10T12:00:00.000Z')
  const ago = (ms: number) => new Date(NOW - ms).toISOString()
  it.each([
    [10_000, 'hace un momento'],
    [8 * 60_000, 'hace 8 min'],
    [2 * 3_600_000, 'hace 2 h'],
    [3 * 86_400_000, 'hace 3 d'],
  ])('%i ms ago → %s', (ms, text) => {
    expect(formatAge(ago(ms), NOW)).toBe(text)
  })
  it('never shows a negative age (clock skew)', () => {
    expect(formatAge(new Date(NOW + 60_000).toISOString(), NOW)).toBe('hace un momento')
  })
})

describe('expandBbox / inBbox', () => {
  const bbox = { minLng: -58.4, minLat: -34.6, maxLng: -58.3, maxLat: -34.5 }

  it('grows every side by the margin fraction', () => {
    const grown = expandBbox(bbox, 0.5)
    expect(grown.minLng).toBeCloseTo(-58.45)
    expect(grown.maxLng).toBeCloseTo(-58.25)
    expect(grown.minLat).toBeCloseTo(-34.65)
    expect(grown.maxLat).toBeCloseTo(-34.45)
  })

  it('keeps the result inside valid coordinates', () => {
    const grown = expandBbox({ minLng: -179.9, minLat: -89.9, maxLng: 179.9, maxLat: 89.9 }, 0.5)
    expect(grown).toEqual({ minLng: -180, minLat: -90, maxLng: 180, maxLat: 90 })
  })

  it('tells whether a point is inside', () => {
    expect(inBbox({ lat: -34.55, lng: -58.35 }, bbox)).toBe(true)
    expect(inBbox({ lat: -34.7, lng: -58.35 }, bbox)).toBe(false)
    expect(inBbox({ lat: -34.55, lng: -58.5 }, bbox)).toBe(false)
  })
})

describe('sortForList', () => {
  const near = makeSighting({ lat: -34.6, lng: -58.4, created_at: '2026-05-10T10:00:00.000Z' })
  const far = makeSighting({ lat: -34.7, lng: -58.4, created_at: '2026-05-10T11:00:00.000Z' })
  const newest = makeSighting({ lat: -34.8, lng: -58.4, created_at: '2026-05-10T12:00:00.000Z' })

  it('sorts by distance to the user when known', () => {
    const rows = sortForList([newest, far, near], { lat: -34.6, lng: -58.4 })
    expect(rows.map((r) => r.sighting)).toEqual([near, far, newest])
    expect(rows[0].distance).toBe(0)
    expect(rows[1].distance).toBeGreaterThan(0)
  })

  it('sorts newest first without a user position', () => {
    const rows = sortForList([near, newest, far], null)
    expect(rows.map((r) => r.sighting)).toEqual([newest, far, near])
    expect(rows.every((r) => r.distance === null)).toBe(true)
  })

  it('does not mutate its input', () => {
    const input = [near, newest, far]
    sortForList(input, null)
    expect(input).toEqual([near, newest, far])
  })
})
