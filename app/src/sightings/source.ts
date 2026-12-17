// Shared contract with the database (see odd/tasks/alerta-animal-app.md, T2/T3) and the
// app-owned boundary through which the UI reads sightings.

export type Species = 'dog' | 'cat' | 'other'
export type Status = 'lost' | 'injured' | 'with_me' | 'rescued'

export type Sighting = {
  id: string
  author_id: string
  species: Species
  status: Status
  description: string
  address: string | null
  /** Already rounded to ~50 m by the database. */
  lat: number
  lng: number
  created_at: string
  updated_at: string
  closed_at: string | null
}

export type Bbox = { minLng: number; minLat: number; maxLng: number; maxLat: number }
export type LatLng = { lat: number; lng: number }

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected'

export type SightingsHandlers = {
  onInsert: (sighting: Sighting) => void
  onUpdate: (sighting: Sighting) => void
  onDelete: (id: string) => void
  onStatus: (status: ConnectionStatus) => void
}

export interface SightingsSource {
  /** Open sightings inside the box, newest first, at most `limit`. Rows are already validated. */
  fetchInBbox(bbox: Bbox, limit: number): Promise<Sighting[]>
  /** Live changes. Returns the function that stops listening. */
  subscribe(handlers: SightingsHandlers): () => void
}
