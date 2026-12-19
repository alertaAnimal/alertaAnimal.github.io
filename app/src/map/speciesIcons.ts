import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Species } from '../sightings/source'

/** One-color glyphs on a 24 x 24 grid (even-odd fill: the eyes are holes). The map pins and the legend draw the same ones. */
export const SPECIES_ICON_PATH: Record<Species, string> = {
  // Round head with long floppy ears.
  dog: 'M8 5h8a3 3 0 0 1 3 3v5a7 7 0 0 1-14 0V8a3 3 0 0 1 3-3zM5 6.5C2.8 6.5 2 9 2 12s.8 4.5 3 4.5zM19 6.5c2.2 0 3 2.5 3 5.5s-.8 4.5-3 4.5zM9 10.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM15 10.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  // Round head with pointed ears.
  cat: 'M4 3.5l5 3.5h6l5-3.5V13a8 8 0 0 1-16 0zM9 11.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM15 11.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  // Paw print.
  other:
    'M6.5 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM10 4.3a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM14 4.3a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM17.5 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM12 11c-3 0-5.5 3-5.5 5.5 0 2 1.7 2.5 3 2.2 1-.2 1.6-.5 2.5-.5s1.5.3 2.5.5c1.3.3 3-.2 3-2.2C17.5 14 15 11 12 11z',
}

export type GlyphTone = 'light' | 'dark'

/** The yellow "lost" pin needs a dark glyph; on red, blue and green a white one reads better. */
const GLYPH_FILL: Record<GlyphTone, string> = { light: '#ffffff', dark: '#4a3500' }

const SPECIES: Species[] = ['dog', 'cat', 'other']
const TONES: GlyphTone[] = ['light', 'dark']
/** Image pixels per CSS pixel: a 64 px SVG draws as a 16 px glyph, sharp on dense screens. */
const IMAGE_SIZE = 64
const PIXEL_RATIO = 4

export const speciesIconName = (species: Species, tone: GlyphTone) => `species-${species}-${tone}`

export function speciesIconSvg(species: Species, fill: string, size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><path fill="${fill}" fill-rule="evenodd" d="${SPECIES_ICON_PATH[species]}"/></svg>`
}

// Decoded glyphs per map: a theme switch drops them from the style, and they come back without decoding again.
const decoded = new WeakMap<object, Map<string, HTMLImageElement>>()

function put(map: MapLibreMap, name: string, image: HTMLImageElement) {
  if (map.hasImage(name)) return
  try {
    map.addImage(name, image, { pixelRatio: PIXEL_RATIO })
  } catch {
    // The style is being swapped (or the map was removed) while the glyph decoded; the next style.load adds it again.
    // isStyleLoaded() is no use as a guard here: it is also false while tiles load.
  }
}

/** Adds the species glyphs to the map's style. Runs on every style load: a style swap drops them. */
export function addSpeciesImages(map: MapLibreMap) {
  let images = decoded.get(map)
  if (!images) decoded.set(map, (images = new Map()))
  for (const species of SPECIES) {
    for (const tone of TONES) {
      const name = speciesIconName(species, tone)
      const known = images.get(name)
      if (known) {
        put(map, name, known)
        continue
      }
      if (map.hasImage(name)) continue
      const image = new Image(IMAGE_SIZE, IMAGE_SIZE)
      const cache = images
      image.onload = () => {
        cache.set(name, image)
        put(map, name, image)
      }
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(speciesIconSvg(species, GLYPH_FILL[tone], IMAGE_SIZE))}`
    }
  }
}
