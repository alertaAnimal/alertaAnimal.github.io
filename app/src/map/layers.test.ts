import type { Map as MapLibreMap } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { HOUR } from '../sightings/filters'
import { makeSighting } from '../sightings/testing'
import { STATUS_COLOR, accuracyRadius, setUserData, styleUrl, toFeatureCollection, userFeatureCollection } from './layers'

describe('setUserData', () => {
  it('does not throw when the position arrives before the style has loaded', () => {
    const map = {
      getSource: () => undefined,
      isStyleLoaded: () => false,
      setPaintProperty: () => {
        throw new Error('Style is not done loading.')
      },
    } as unknown as MapLibreMap
    expect(() => setUserData(map, { lat: -34.6, lng: -58.4, accuracy: 20 })).not.toThrow()
  })
})

const NOW = Date.parse('2026-05-10T12:00:00.000Z')

describe('styleUrl', () => {
  it('uses OpenFreeMap liberty in light and dark in dark', () => {
    expect(styleUrl('light')).toBe('https://tiles.openfreemap.org/styles/liberty')
    expect(styleUrl('dark')).toBe('https://tiles.openfreemap.org/styles/dark')
  })
})

describe('STATUS_COLOR', () => {
  it('matches the design colors', () => {
    expect(STATUS_COLOR).toEqual({ lost: '#e8590c', injured: '#e03131', with_me: '#0b7285', rescued: '#2b8a3e' })
  })
})

describe('toFeatureCollection', () => {
  it('makes one point per sighting as [lng, lat] with id, status and stale flag', () => {
    const fresh = makeSighting({ lat: -34.6, lng: -58.4, status: 'injured', created_at: new Date(NOW - HOUR).toISOString() })
    const old = makeSighting({ created_at: new Date(NOW - 73 * HOUR).toISOString() })
    const { type, features } = toFeatureCollection([fresh, old], NOW)
    expect(type).toBe('FeatureCollection')
    expect(features[0]).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-58.4, -34.6] },
      properties: { id: fresh.id, status: 'injured', stale: false },
    })
    expect(features[1].properties.stale).toBe(true)
  })
})

describe('userFeatureCollection', () => {
  it('is empty without a position', () => {
    expect(userFeatureCollection(null).features).toEqual([])
  })

  it('has the user point', () => {
    const { features } = userFeatureCollection({ lat: -34.6, lng: -58.4, accuracy: 30 })
    expect(features[0].geometry.coordinates).toEqual([-58.4, -34.6])
  })
})

describe('accuracyRadius', () => {
  const stops = (accuracy: number, lat: number) => accuracyRadius(accuracy, lat) as unknown as [string, unknown, unknown, number, number, number, number]

  it('is an exponential zoom interpolation that doubles the pixel radius at each zoom level', () => {
    const [, , , z0, r0, z22, r22] = stops(40, 0)
    expect(z0).toBe(0)
    expect(z22).toBe(22)
    // 40 m at zoom 0 on the equator is 40 / 78271.517 px (512 px tiles).
    expect(r0).toBeCloseTo(40 / 78271.517, 8)
    expect(r22 / r0).toBeCloseTo(2 ** 22)
  })

  it('needs a bigger pixel radius away from the equator', () => {
    expect(stops(40, 60)[4]).toBeCloseTo(stops(40, 0)[4] * 2, 6)
  })
})
