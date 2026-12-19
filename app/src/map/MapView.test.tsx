import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { HOUR } from '../sightings/filters'
import { makeSighting } from '../sightings/testing'
import { FakeMap, lastMap } from '../test/fakeMaplibre'
import { MapView } from './MapView'

const NOW = Date.parse('2026-05-10T12:00:00.000Z')

function props(overrides: Partial<Parameters<typeof MapView>[0]> = {}) {
  return {
    theme: 'light' as const,
    sightings: [],
    now: NOW,
    user: null,
    flyTarget: null,
    onViewportChange: vi.fn(),
    onSelect: vi.fn(),
    ...overrides,
  }
}

describe('MapView', () => {
  it('creates a MapLibre map centered on Buenos Aires with the liberty style', () => {
    render(<MapView {...props()} />)
    const map = lastMap()
    expect(map.options.style).toBe('https://tiles.openfreemap.org/styles/liberty')
    expect(map.options.center).toEqual([-58.3816, -34.6037])
    expect(map.options.zoom).toBe(13)
  })

  it('starts with the dark style in dark theme', () => {
    render(<MapView {...props({ theme: 'dark' })} />)
    expect(lastMap().options.style).toBe('https://tiles.openfreemap.org/styles/dark')
  })

  it('switches the style with the theme and puts the pins back once the new style loads', () => {
    const sighting = makeSighting()
    const { rerender } = render(<MapView {...props({ sightings: [sighting] })} />)
    const map = lastMap()
    map.emit('style.load')
    expect(map.getSource('sightings')).toBeDefined()

    rerender(<MapView {...props({ theme: 'dark', sightings: [sighting] })} />)
    expect(map.style).toBe('https://tiles.openfreemap.org/styles/dark')
    expect(map.getSource('sightings')).toBeUndefined()
    expect(FakeMap.instances).toHaveLength(1)

    map.emit('style.load')
    expect(map.getSource('sightings')).toBeDefined()
    expect((map.getSource('sightings')!.data as { features: unknown[] }).features).toHaveLength(1)
  })

  describe('species icons and legend (C4)', () => {
    it('adds the species images once the style loads, and again after a theme switch drops them', () => {
      const created: { onload?: () => void }[] = []
      vi.stubGlobal(
        'Image',
        class {
          src = ''
          onload?: () => void
          constructor() {
            created.push(this)
          }
        },
      )
      const { rerender } = render(<MapView {...props()} />)
      const map = lastMap()
      map.emit('style.load')
      created.forEach((image) => image.onload?.())
      expect(map.images.size).toBe(6)
      expect(map.layers.map((l) => l.id)).toContain('sightings-icons')

      rerender(<MapView {...props({ theme: 'dark' })} />)
      expect(map.images.size).toBe(0)
      map.emit('style.load')
      expect(map.images.size).toBe(6)
      expect(map.layers.map((l) => l.id)).toContain('sightings-icons')
    })

    it('offers the legend over the map, closed until asked for', () => {
      render(<MapView {...props()} />)
      const toggle = screen.getByRole('button', { name: 'Referencias' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByRole('group', { name: 'Referencias del mapa' })).not.toBeInTheDocument()
    })
  })

  it('adds a clustered GeoJSON source with cluster, count and pin layers', () => {
    render(<MapView {...props()} />)
    const map = lastMap()
    map.emit('style.load')
    expect(map.getSource('sightings')?.spec).toMatchObject({ type: 'geojson', cluster: true })
    expect(map.layers.map((l) => l.id)).toEqual(
      expect.arrayContaining(['clusters', 'cluster-count', 'sightings-pins', 'user-accuracy', 'user-dot']),
    )
  })

  it('pushes new sightings into the source, with stale ones flagged', () => {
    const { rerender } = render(<MapView {...props()} />)
    const map = lastMap()
    map.emit('style.load')
    const old = makeSighting({ created_at: new Date(NOW - 80 * HOUR).toISOString() })
    rerender(<MapView {...props({ sightings: [old] })} />)
    const data = map.getSource('sightings')!.data as { features: { properties: { stale: boolean } }[] }
    expect(data.features[0].properties.stale).toBe(true)
  })

  it('reports the visible bounds when the map stops moving', () => {
    const onViewportChange = vi.fn()
    render(<MapView {...props({ onViewportChange })} />)
    lastMap().emit('moveend')
    expect(onViewportChange).toHaveBeenCalledWith({ minLng: -58.4, minLat: -34.63, maxLng: -58.36, maxLat: -34.58 })
  })

  it('selects a sighting when its pin is tapped', () => {
    const onSelect = vi.fn()
    render(<MapView {...props({ onSelect })} />)
    const map = lastMap()
    map.emit('style.load')
    map.emitLayer('click', 'sightings-pins', { features: [{ properties: { id: 'abc' } }] })
    expect(onSelect).toHaveBeenCalledWith('abc')
  })

  it('zooms into a tapped cluster', async () => {
    render(<MapView {...props()} />)
    const map = lastMap()
    map.emit('style.load')
    map.expansionZoom = 15
    map.emitLayer('click', 'clusters', {
      features: [{ properties: { cluster_id: 7 }, geometry: { type: 'Point', coordinates: [-58.4, -34.6] } }],
    })
    await vi.waitFor(() => expect(map.easeTo).toHaveBeenCalledWith({ center: [-58.4, -34.6], zoom: 15 }))
  })

  it('draws the user dot and an accuracy circle', () => {
    const { rerender } = render(<MapView {...props()} />)
    const map = lastMap()
    map.emit('style.load')
    rerender(<MapView {...props({ user: { lat: -34.6, lng: -58.4, accuracy: 25 } })} />)
    const data = map.getSource('user')!.data as { features: { geometry: { coordinates: number[] } }[] }
    expect(data.features[0].geometry.coordinates).toEqual([-58.4, -34.6])
    expect(map.paint['user-accuracy.circle-radius']).toBeDefined()
  })

  it('flies to a requested target, keeping at least street-level zoom', () => {
    const { rerender } = render(<MapView {...props()} />)
    const map = lastMap()
    map.zoom = 12
    rerender(<MapView {...props({ flyTarget: { lat: -34.61, lng: -58.39 } })} />)
    expect(map.flyTo).toHaveBeenCalledWith({ center: [-58.39, -34.61], zoom: 16 })
    map.zoom = 18
    rerender(<MapView {...props({ flyTarget: { lat: -34.62, lng: -58.38 } })} />)
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [-58.38, -34.62], zoom: 18 })
  })

  it('removes the map on unmount', () => {
    const { unmount } = render(<MapView {...props()} />)
    const map = lastMap()
    unmount()
    expect(map.removed).toBe(true)
  })

  describe('map credits (S10)', () => {
    it('replaces the built-in attribution with the compact one', () => {
      render(<MapView {...props()} />)
      expect(lastMap().options.attributionControl).toBe(false)
      expect(screen.getByRole('link', { name: '© OpenMapTiles' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument()
    })

    it('collapses to the (i) on the first map interaction by the user', () => {
      render(<MapView {...props()} />)
      act(() => lastMap().emit('movestart', { originalEvent: {} }))
      expect(screen.queryByRole('link', { name: 'OpenStreetMap' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Créditos del mapa' })).toBeInTheDocument()
    })

    it('collapses when the user taps the map', () => {
      render(<MapView {...props()} />)
      act(() => lastMap().emit('click', {}))
      expect(screen.queryByRole('link', { name: 'OpenStreetMap' })).not.toBeInTheDocument()
    })

    it('does not collapse when the app moves the map by itself (fly to a sighting)', () => {
      render(<MapView {...props()} />)
      act(() => lastMap().emit('movestart', {}))
      expect(screen.getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument()
    })
  })
})