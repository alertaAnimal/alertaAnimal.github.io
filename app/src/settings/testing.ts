// Test helper shared by the settings and App tests (no test runner imports).
import type { Sighting } from '../sightings/source'
import type { OwnComment } from './history'
import type { HistorySource } from './historySource'

/** In-memory HistorySource: tests choose the rows, and see which user and cap were asked for. */
export class FakeHistorySource implements HistorySource {
  sightings: Sighting[] = []
  comments: OwnComment[] = []
  calls: { kind: 'sightings' | 'comments'; userId: string; limit: number }[] = []
  error: Error | null = null
  /** Holds the answers until it resolves (tests of the loading state). */
  gate: Promise<void> | null = null

  listSightings = async (userId: string, limit: number): Promise<Sighting[]> => {
    this.calls.push({ kind: 'sightings', userId, limit })
    if (this.gate) await this.gate
    if (this.error) throw this.error
    return this.sightings
  }

  listComments = async (userId: string, limit: number): Promise<OwnComment[]> => {
    this.calls.push({ kind: 'comments', userId, limit })
    if (this.gate) await this.gate
    if (this.error) throw this.error
    return this.comments
  }
}
