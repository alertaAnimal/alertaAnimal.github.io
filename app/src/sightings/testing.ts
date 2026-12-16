// Test helpers shared by the sightings and App tests (no test runner imports).
import type { Bbox, ConnectionStatus, Sighting, SightingsHandlers, SightingsSource } from './source'

let counter = 0

export function makeSighting(overrides: Partial<Sighting> = {}): Sighting {
  counter += 1
  const stamp = '2026-05-10T12:00:00.000Z'
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
    author_id: '11111111-1111-4111-8111-111111111111',
    species: 'dog',
    status: 'lost',
    description: 'Perro marrón con collar rojo',
    address: 'Av. Mitre 1200',
    lat: -34.6037,
    lng: -58.3816,
    created_at: stamp,
    updated_at: stamp,
    closed_at: null,
    ...overrides,
  }
}

/** In-memory SightingsSource: tests choose what a fetch returns and push live events by hand. */
export class FakeSightingsSource implements SightingsSource {
  rows: Sighting[] = []
  fetches: { bbox: Bbox; limit: number }[] = []
  error: Error | null = null
  handlers: SightingsHandlers | null = null
  unsubscribed = false

  fetchInBbox = (bbox: Bbox, limit: number): Promise<Sighting[]> => {
    this.fetches.push({ bbox, limit })
    return this.error ? Promise.reject(this.error) : Promise.resolve(this.rows)
  }

  subscribe = (handlers: SightingsHandlers): (() => void) => {
    this.handlers = handlers
    this.unsubscribed = false
    return () => {
      this.handlers = null
      this.unsubscribed = true
    }
  }

  insert(sighting: Sighting) {
    this.handlers?.onInsert(sighting)
  }
  update(sighting: Sighting) {
    this.handlers?.onUpdate(sighting)
  }
  remove(id: string) {
    this.handlers?.onDelete(id)
  }
  setStatus(status: ConnectionStatus) {
    this.handlers?.onStatus(status)
  }
}
