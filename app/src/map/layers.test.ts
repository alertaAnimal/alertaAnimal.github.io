import type { Map as MapLibreMap } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { HOUR } from '../sightings/filters'
import { makeSighting } from '../sightings/testing'
import { FakeMap } from '../test/fakeMaplibre'
import { CLUSTER_LAYER, ICON_LAYER, PIN_LAYER, STATUS_COLOR, accuracyRadius, installLayers, setUserData, styleUrl, toFeatureCollection, userFeatureCollection } from './layers'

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

describe('STATUS_COLOR (S11)', () => {
  it('paints injured red, lost yellow, with_me blue and rescued green', () => {
    expect(STATUS_COLOR).toEqual({ lost: '#fab005', injured: '#c92a2a', with_me: '#1864ab', rescued: '#268038' })
  })
})

describe('installLayers pins', () => {
  const pinPaint = () => {
    const map = new FakeMap({ style: '' })
    installLayers(map as unknown as MapLibreMap, toFeatureCollection([], NOW), null)
    return map.layers.find((layer) => layer.id === PIN_LAYER)!.paint as Record<string, unknown>
  }

  it('colors each pin by its status', () => {
    expect(pinPaint()['circle-color']).toEqual([
      'match', ['get', 'status'],
      'lost', STATUS_COLOR.lost,
      'injured', STATUS_COLOR.injured,
      'with_me', STATUS_COLOR.with_me,
      'rescued', STATUS_COLOR.rescued,
      '#868e96',
    ])
  })

  it('keeps yellow readable on the light map with a dark outline, the other pins keep the white one', () => {
    expect(pinPaint()['circle-stroke-color']).toEqual(['match', ['get', 'status'], 'lost', '#4a3500', '#ffffff'])
  })

  it('still fades pins older than 72 h', () => {
    expect(pinPaint()['circle-opacity']).toEqual(['case', ['get', 'stale'], 0.4, 1])
    expect(pinPaint()['circle-stroke-opacity']).toEqual(['case', ['get', 'stale'], 0.4, 1])
  })
})

describe('installLayers species icons (C4)', () => {
  const install = () => {
    const map = new FakeMap({ style: '' })
    map.styleLoaded = true
    installLayers(map as unknown as MapLibreMap, toFeatureCollection([], NOW), null)
    return map
  }
  const layer = (map: FakeMap, id: string) => map.layers.find((l) => l.id === id) as Record<string, unknown>

  it('draws the species glyph inside each pin, on top of the pin circle', () => {
    const map = install()
    const ids = map.layers.map((l) => l.id)
    expect(ids.indexOf(ICON_LAYER)).toBeGreaterThan(ids.indexOf(PIN_LAYER))
    expect(layer(map, ICON_LAYER)).toMatchObject({ type: 'symbol', source: 'sightings', filter: ['!', ['has', 'point_count']] })
  })

  it('picks the image by species, with a dark glyph on the yellow lost pins and a white one elsewhere', () => {
    const layout = layer(install(), ICON_LAYER).layout as Record<string, unknown>
    expect(layout['icon-image']).toEqual(['concat', 'species-', ['get', 'species'], ['match', ['get', 'status'], 'lost', '-dark', '-light']])
    expect(layout['icon-allow-overlap']).toBe(true)
    expect(layout['icon-ignore-placement']).toBe(true)
  })

  it('fades the glyph of stale pins together with the pin', () => {
    expect((layer(install(), ICON_LAYER).paint as Record<string, unknown>)['icon-opacity']).toEqual(['case', ['get', 'stale'], 0.4, 1])
  })

  it('leaves the clusters as they were', () => {
    const map = install()
    expect(layer(map, CLUSTER_LAYER)).toMatchObject({
      filter: ['has', 'point_count'],
      paint: { 'circle-color': '#364152', 'circle-radius': ['step', ['get', 'point_count'], 16, 10, 20, 50, 24], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
    })
    expect(map.layers.map((l) => l.id)).toContain('cluster-count')
  })
})

describe('toFeatureCollection', () => {
  it('makes one point per sighting as [lng, lat] with id, status, species and stale flag', () => {
    const fresh = makeSighting({ lat: -34.6, lng: -58.4, status: 'injured', created_at: new Date(NOW - HOUR).toISOString() })
    const old = makeSighting({ created_at: new Date(NOW - 73 * HOUR).toISOString() })
    const { type, features } = toFeatureCollection([fresh, old], NOW)
    expect(type).toBe('FeatureCollection')
    expect(features[0]).toEqual({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-58.4, -34.6] },
      properties: { id: fresh.id, status: 'injured', species: fresh.species, stale: false },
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
