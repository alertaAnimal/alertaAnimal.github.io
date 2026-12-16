// Test helpers shared by the sightings and App tests (no test runner imports).
import { roundPoint } from '../report/rounding'
import type { NewPhotoRow, NewSighting, PhotoUpload, SightingPhoto, SightingsActions } from './actions'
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

/** In-memory SightingsActions: tests see every call and decide which ones fail. */
export class FakeActions implements SightingsActions {
  created: NewSighting[] = []
  uploads: PhotoUpload[] = []
  rows: NewPhotoRow[] = []
  closed: string[] = []
  photos = new Map<string, SightingPhoto[]>()
  /** The next createSighting rejects with this error while it is set. */
  createError: Error | null = null
  closeError: Error | null = null
  listError: Error | null = null
  uploadFails: (upload: PhotoUpload) => boolean = () => false
  rowFails: (row: NewPhotoRow) => boolean = () => false
  /** Resolves the next createSighting later (tests of the "publishing" state). */
  createGate: Promise<void> | null = null

  createSighting = async (input: NewSighting): Promise<Sighting> => {
    if (this.createGate) await this.createGate
    if (this.createError) throw this.createError
    this.created.push(input)
    return makeSighting({ ...input, ...roundPoint(input), author_id: 'user-1' })
  }

  uploadPhoto = async (upload: PhotoUpload): Promise<void> => {
    if (this.uploadFails(upload)) throw new Error('upload failed')
    this.uploads.push(upload)
  }

  addPhotoRow = async (row: NewPhotoRow): Promise<void> => {
    if (this.rowFails(row)) throw new Error('row failed')
    this.rows.push(row)
  }

  listPhotos = async (sightingId: string): Promise<SightingPhoto[]> => {
    if (this.listError) throw this.listError
    return this.photos.get(sightingId) ?? []
  }

  closeSighting = async (sightingId: string): Promise<void> => {
    if (this.closeError) throw this.closeError
    this.closed.push(sightingId)
  }
}
