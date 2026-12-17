import { describe, expect, it } from 'vitest'
import { distanceMeters, inBbox } from './geo'
import { NEARBY_LOAD_RADIUS_M, NEARBY_RADIUS_M, NEARBY_REFRESH_M, bboxAround, movedMeaningfully, nearbyRows } from './nearby'
import { makeSighting } from './testing'

const USER = { lat: -34.6037, lng: -58.3816 }
/** About one meter of latitude, in degrees. */
const M = 1 / 111_195
const north = (meters: number) => ({ lat: USER.lat + meters * M, lng: USER.lng })

describe('nearby constants', () => {
  it('is a 2 km radius, reloaded after moving 500 m, loading both so a moved user is still covered', () => {
    expect(NEARBY_RADIUS_M).toBe(2000)
    expect(NEARBY_REFRESH_M).toBe(500)
    expect(NEARBY_LOAD_RADIUS_M).toBe(NEARBY_RADIUS_M + NEARBY_REFRESH_M)
  })
})

describe('bboxAround', () => {
  it('is a box that holds every point within the radius, in every direction', () => {
    const box = bboxAround(USER, 2500)
    for (const bearing of [0, 45, 90, 135, 180, 225, 270, 315]) {
      const rad = (bearing * Math.PI) / 180
      const point = { lat: USER.lat + Math.cos(rad) * 2490 * M, lng: USER.lng + (Math.sin(rad) * 2490 * M) / Math.cos((USER.lat * Math.PI) / 180) }
      expect(inBbox(point, box)).toBe(true)
    }
  })

  it('is not much bigger than the radius', () => {
    const box = bboxAround(USER, 2500)
    expect(distanceMeters(USER, { lat: box.maxLat, lng: USER.lng })).toBeCloseTo(2500, -1)
    expect(distanceMeters(USER, { lat: USER.lat, lng: box.maxLng })).toBeCloseTo(2500, -1)
  })

  it('stays inside valid coordinates near the poles and the date line', () => {
    const box = bboxAround({ lat: 89.99, lng: 179.99 }, 5000)
    expect(box.maxLat).toBeLessThanOrEqual(90)
    expect(box.maxLng).toBeLessThanOrEqual(180)
    expect(box.minLng).toBeLessThan(box.maxLng)
  })
})

describe('nearbyRows', () => {
  it('keeps sightings up to 2 km from the user and drops the rest', () => {
    const inside = makeSighting({ ...north(1990), description: 'Dentro' })
    const outside = makeSighting({ ...north(2010), description: 'Fuera' })
    const rows = nearbyRows([inside, outside], USER)
    expect(rows.map((row) => row.sighting.description)).toEqual(['Dentro'])
  })

  it('includes a sighting exactly at the user position', () => {
    expect(nearbyRows([makeSighting(USER)], USER)).toHaveLength(1)
  })

  it('sorts by distance, nearest first, and carries the distance', () => {
    const a = makeSighting({ ...north(1500), description: 'A' })
    const b = makeSighting({ ...north(300), description: 'B' })
    const c = makeSighting({ ...north(900), description: 'C' })
    const rows = nearbyRows([a, b, c], USER)
    expect(rows.map((row) => row.sighting.description)).toEqual(['B', 'C', 'A'])
    expect(rows[0].distance).toBeCloseTo(300, -1)
  })

  it('does not look at the map at all: it is only a function of the position', () => {
    // A sighting far from any map view is still listed when it is near the user.
    expect(nearbyRows([makeSighting(north(1000))], USER)).toHaveLength(1)
  })
})

describe('movedMeaningfully', () => {
  it('is true for the first position', () => {
    expect(movedMeaningfully(null, USER)).toBe(true)
  })

  it('is false below 500 m and true from 500 m', () => {
    expect(movedMeaningfully(USER, north(480))).toBe(false)
    expect(movedMeaningfully(USER, north(520))).toBe(true)
  })
})
