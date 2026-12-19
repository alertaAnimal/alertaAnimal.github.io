// Stand-in for maplibre-gl in tests: jsdom has no WebGL. Records what the app asks the map to do
// and lets a test fire map events. Registered for every test in test-setup.ts.
import { vi } from 'vitest'

type Handler = (event?: unknown) => void
type LayerHandler = { type: string; layer: string; fn: Handler }
type FakeSource = { spec: { data?: unknown; [key: string]: unknown }; data: unknown; setData: (data: unknown) => void; getClusterExpansionZoom: (id: number) => Promise<number> }

export class FakeMap {
  static instances: FakeMap[] = []

  options: Record<string, unknown>
  style: string
  removed = false
  handlers: Record<string, Handler[]> = {}
  layerHandlers: LayerHandler[] = []
  sources = new globalThis.Map<string, FakeSource>()
  layers: { id: string; [key: string]: unknown }[] = []
  paint: Record<string, unknown> = {}
  images = new globalThis.Map<string, { image: unknown; options?: Record<string, unknown> }>()
  zoom = 13
  bounds = { west: -58.4, south: -34.63, east: -58.36, north: -34.58 }
  center = { lng: -58.3816, lat: -34.6037 }
  flyTo = vi.fn()
  jumpTo = vi.fn((options: { center?: [number, number] }) => {
    if (options.center) this.center = { lng: options.center[0], lat: options.center[1] }
  })
  easeTo = vi.fn()
  canvas = { style: { cursor: '' } }
  expansionZoom = 15

  constructor(options: Record<string, unknown>) {
    this.options = options
    this.style = options.style as string
    FakeMap.instances.push(this)
  }

  on(type: string, a: string | Handler, b?: Handler) {
    if (typeof a === 'string') this.layerHandlers.push({ type, layer: a, fn: b! })
    else (this.handlers[type] ??= []).push(a)
    return this
  }
  once(type: string, fn: Handler) {
    return this.on(type, fn)
  }
  addSource(id: string, spec: FakeSource['spec']) {
    const source: FakeSource = {
      spec,
      data: spec.data,
      setData: (data) => {
        source.data = data
      },
      getClusterExpansionZoom: () => Promise.resolve(this.expansionZoom),
    }
    this.sources.set(id, source)
  }
  getSource(id: string) {
    return this.sources.get(id)
  }
  addLayer(layer: { id: string }) {
    this.layers.push(layer)
  }
  styleLoaded = false
  hasImage(id: string) {
    return this.images.has(id)
  }
  addImage(id: string, image: unknown, options?: Record<string, unknown>) {
    // Like maplibre: images can only be added once the style is loaded.
    if (!this.styleLoaded) throw new Error('Style is not done loading.')
    this.images.set(id, { image, options })
  }
  getLayer(id: string) {
    return this.layers.find((layer) => layer.id === id)
  }
  setPaintProperty(layer: string, property: string, value: unknown) {
    this.paint[`${layer}.${property}`] = value
  }
  isStyleLoaded() {
    return this.styleLoaded
  }
  setStyle(style: string) {
    // A real style swap drops every custom source and layer until the next style.load.
    this.styleLoaded = false
    this.style = style
    this.sources.clear()
    this.layers = []
    this.images.clear()
  }
  getCenter() {
    return { lng: this.center.lng, lat: this.center.lat }
  }
  getZoom() {
    return this.zoom
  }
  getBounds() {
    const b = this.bounds
    return { getWest: () => b.west, getSouth: () => b.south, getEast: () => b.east, getNorth: () => b.north }
  }
  getCanvas() {
    return this.canvas
  }
  remove() {
    this.removed = true
  }

  /** Test helper: fire a map event. */
  emit(type: string, event?: unknown) {
    if (type === 'style.load') this.styleLoaded = true
    for (const fn of this.handlers[type] ?? []) fn(event)
  }
  /** Test helper: fire a layer-scoped event (click, mouseenter, ...). */
  emitLayer(type: string, layer: string, event?: unknown) {
    for (const h of this.layerHandlers) if (h.type === type && h.layer === layer) h.fn(event)
  }
}

export function lastMap(): FakeMap {
  const map = FakeMap.instances.at(-1)
  if (!map) throw new Error('no map was created')
  return map
}
