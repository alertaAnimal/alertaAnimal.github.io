import type { Sighting } from '../sightings/source'
import type { OwnComment } from './history'

// App-owned boundary through which the UI reads the user's own history. The Supabase implementation is in
// supabaseHistory.ts, the in-memory one for tests in testing.ts.

export interface HistorySource {
  /** The user's own sightings, open and closed, newest first, at most `limit`. Rows are already validated. Rejects with an Error on failure. */
  listSightings(userId: string, limit: number): Promise<Sighting[]>
  /** The user's own comments (deleted ones too) with their sighting, newest first, at most `limit`. Rejects with an Error on failure. */
  listComments(userId: string, limit: number): Promise<OwnComment[]>
}
