import { describe, expect, it } from 'vitest'
import { GRID_DEGREES, roundCoordinate, roundPoint } from './rounding'

// Same grid as create_sighting() in supabase/migrations: round(x / 0.0005) * 0.0005.
describe('roundCoordinate', () => {
  it('uses the ~50 m grid of the database (0.0005 degrees)', () => {
    expect(GRID_DEGREES).toBe(0.0005)
  })

  it.each([
    [-34.6037, -34.6035],
    [-58.3816, -58.3815],
    [-34.60349, -34.6035],
    [-34.60374, -34.6035],
    [-34.60376, -34.604],
    [51.5074, 51.5075],
    [0.00024, 0],
    [0.00026, 0.0005],
    [-0.00026, -0.0005],
    [-90, -90],
    [180, 180],
  ])('snaps %f to %f', (input, expected) => {
    expect(roundCoordinate(input)).toBe(expected)
  })

  it('returns clean decimals (no float noise such as -34.6035000000001)', () => {
    for (const value of [-34.6037, -58.3816, -31.4915491351188, -60.7350698523085]) {
      expect(String(roundCoordinate(value))).toMatch(/^-?\d+(\.\d{1,4})?$/)
    }
  })

  it('rounds a point on both axes without changing its argument', () => {
    const point = { lat: -34.6037, lng: -58.3816 }
    expect(roundPoint(point)).toEqual({ lat: -34.6035, lng: -58.3815 })
    expect(point).toEqual({ lat: -34.6037, lng: -58.3816 })
  })
})
