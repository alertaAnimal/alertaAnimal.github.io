import type { Sighting, Species, Status } from './source'

// App-owned boundary for everything the user DOES to sightings (as opposed to SightingsSource,
// which reads and streams them). Every method rejects with an Error when it fails.

export const PHOTO_BUCKET = 'sighting-photos'

/** What create_sighting receives: the exact location (the database rounds the public one). */
export type NewSighting = {
  species: Species
  status: Status
  description: string
  address: string | null
  lat: number
  lng: number
}

export type PhotoUpload = { path: string; blob: Blob; contentType: string }
export type NewPhotoRow = { sightingId: string; path: string; position: number }
export type SightingPhoto = { id: string; url: string; position: number }

export interface SightingsActions {
  /** Creates the sighting (create_sighting) and returns the stored row, with the rounded location. */
  createSighting(input: NewSighting): Promise<Sighting>
  /** Uploads one file to the photo bucket. Uploading a path that already holds our file counts as success. */
  uploadPhoto(upload: PhotoUpload): Promise<void>
  /** Inserts the sighting_photos row of an uploaded file. A row that already exists counts as success. */
  addPhotoRow(row: NewPhotoRow): Promise<void>
  /** The photos of a sighting, in order, with public URLs. */
  listPhotos(sightingId: string): Promise<SightingPhoto[]>
  /** The author closes their sighting: status 'rescued' and closed_at now. Rejects if nothing was updated. */
  closeSighting(sightingId: string): Promise<void>
}
