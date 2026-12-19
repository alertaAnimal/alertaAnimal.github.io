import type { Map as MapLibreMap } from 'maplibre-gl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeMap } from '../test/fakeMaplibre'
import { SPECIES_ICON_PATH, addSpeciesImages, speciesIconName, speciesIconSvg } from './speciesIcons'

const SPECIES = ['dog', 'cat', 'other'] as const

describe('species icons (C4)', () => {
  it('draws a different shape for dog, cat and other', () => {
    const paths = SPECIES.map((species) => SPECIES_ICON_PATH[species])
    expect(new Set(paths).size).toBe(3)
  })

  it('names one image per species and glyph tone', () => {
    expect(speciesIconName('dog', 'light')).toBe('species-dog-light')
    expect(speciesIconName('cat', 'dark')).toBe('species-cat-dark')
  })

  it('builds an inline SVG with the requested fill and size', () => {
    const svg = speciesIconSvg('cat', '#ffffff', 64)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).toContain('width="64"')
    expect(svg).toContain('height="64"')
    expect(svg).toContain('fill="#ffffff"')
    expect(svg).toContain(SPECIES_ICON_PATH.cat)
  })
})

describe('addSpeciesImages', () => {
  let loading: { src: string; onload?: () => void }[]

  beforeEach(() => {
    loading = []
    vi.stubGlobal(
      'Image',
      class {
        src = ''
        onload?: () => void
        constructor() {
          loading.push(this)
        }
      },
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  const newMap = (loaded = true) => {
    const map = new FakeMap({ style: '' })
    map.styleLoaded = loaded
    return map
  }
  const finishLoading = () => loading.forEach((image) => image.onload?.())

  it('loads each species in a light and a dark glyph from an inline SVG data URL', () => {
    addSpeciesImages(newMap() as unknown as MapLibreMap)
    expect(loading).toHaveLength(6)
    expect(loading.every((image) => image.src.startsWith('data:image/svg+xml'))).toBe(true)
  })

  it('adds the images to the map as they finish loading, at 4x pixel ratio', () => {
    const map = newMap()
    addSpeciesImages(map as unknown as MapLibreMap)
    expect(map.images.size).toBe(0)
    finishLoading()
    expect([...map.images.keys()].sort()).toEqual(
      SPECIES.flatMap((species) => [speciesIconName(species, 'dark'), speciesIconName(species, 'light')]).sort(),
    )
    expect(map.images.get('species-dog-light')?.options).toEqual({ pixelRatio: 4 })
  })

  it('does not throw when an image finishes loading while the style is being swapped', () => {
    const map = newMap()
    addSpeciesImages(map as unknown as MapLibreMap)
    map.setStyle('other')
    expect(() => finishLoading()).not.toThrow()
    expect(map.images.size).toBe(0)
  })

  it('puts the images back after a style change without loading them again', () => {
    const map = newMap()
    addSpeciesImages(map as unknown as MapLibreMap)
    finishLoading()
    map.setStyle('other')
    expect(map.images.size).toBe(0)
    map.styleLoaded = true
    addSpeciesImages(map as unknown as MapLibreMap)
    expect(map.images.size).toBe(6)
    expect(loading).toHaveLength(6)
  })

  it('does not add an image the map already has', () => {
    const map = newMap()
    addSpeciesImages(map as unknown as MapLibreMap)
    finishLoading()
    const add = vi.spyOn(map, 'addImage')
    addSpeciesImages(map as unknown as MapLibreMap)
    expect(add).not.toHaveBeenCalled()
  })
})
