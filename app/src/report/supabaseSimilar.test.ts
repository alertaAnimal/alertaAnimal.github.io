import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeSighting } from '../sightings/testing'
import { SIMILAR_LOOKUP_TIMEOUT_MS } from './similar'
import { createSupabaseSimilarLookup, type SimilarClientLike } from './supabaseSimilar'

type Reply = { data?: unknown; error?: { message: string } | null }

/** Records the filters of the sightings query and answers a canned reply. */
function fakeClient(opts: { userId?: string | null; reply?: Reply; hang?: boolean } = {}) {
  const calls: unknown[][] = []
  const tables: string[] = []
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) =>
      opts.hang ? undefined : Promise.resolve({ data: opts.reply?.data ?? [], error: opts.reply?.error ?? null }).then(resolve),
  }
  for (const name of ['select', 'eq', 'is', 'gte', 'lte', 'order', 'limit', 'abortSignal']) {
    builder[name] = (...args: unknown[]) => {
      calls.push([name, ...args])
      return builder
    }
  }
  const userId = opts.userId === undefined ? 'u1' : opts.userId
  const client = {
    auth: { getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null }, error: null }) },
    from: (table: string) => {
      tables.push(table)
      return builder
    },
  }
  return { client: client as unknown as SimilarClientLike, calls, tables }
}

const query = { species: 'dog' as const, lat: -34.6, lng: -58.4, radiusM: 300, since: '2026-05-10T12:00:00.000Z' }
const filter = (calls: unknown[][], name: string) => calls.filter(([n]) => n === name).map(([, ...args]) => args)

describe('createSupabaseSimilarLookup', () => {
  it("asks for the signed-in user's open sightings of the species since the time, inside the box of the radius", async () => {
    const { client, calls, tables } = fakeClient()
    await createSupabaseSimilarLookup(client).findOwnOpen(query)

    expect(tables).toEqual(['sightings'])
    expect(filter(calls, 'eq')).toEqual([
      ['author_id', 'u1'],
      ['species', 'dog'],
    ])
    expect(filter(calls, 'is')).toEqual([['closed_at', null]])
    expect(filter(calls, 'gte')).toContainEqual(['created_at', query.since])
    const lat = (args: unknown[][]) => args.filter(([column]) => column === 'lat').map(([, value]) => value as number)
    const lng = (args: unknown[][]) => args.filter(([column]) => column === 'lng').map(([, value]) => value as number)
    const [minLat] = lat(filter(calls, 'gte'))
    const [maxLat] = lat(filter(calls, 'lte'))
    const [minLng] = lng(filter(calls, 'gte'))
    const [maxLng] = lng(filter(calls, 'lte'))
    expect(minLat).toBeCloseTo(-34.6 - 300 / 111_320, 4)
    expect(maxLat).toBeCloseTo(-34.6 + 300 / 111_320, 4)
    expect(minLng).toBeLessThan(-58.4 - 300 / 111_320) // a degree of longitude is shorter than one of latitude
    expect(maxLng).toBeGreaterThan(-58.4 + 300 / 111_320)
  })

  it('returns the validated rows and drops the ones that break the contract', async () => {
    const row = makeSighting()
    const { client } = fakeClient({ reply: { data: [row, { id: 'x' }] } })
    expect(await createSupabaseSimilarLookup(client).findOwnOpen(query)).toEqual([row])
  })

  it('finds nothing and does not query when nobody is signed in', async () => {
    const { client, tables } = fakeClient({ userId: null })
    expect(await createSupabaseSimilarLookup(client).findOwnOpen(query)).toEqual([])
    expect(tables).toEqual([])
  })

  it('rejects when the database answers with an error', async () => {
    const { client } = fakeClient({ reply: { error: { message: 'boom' } } })
    await expect(createSupabaseSimilarLookup(client).findOwnOpen(query)).rejects.toThrow('boom')
  })

  describe('with a request that hangs', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('gives up after the lookup timeout', async () => {
      const { client } = fakeClient({ hang: true })
      const result = createSupabaseSimilarLookup(client).findOwnOpen(query)
      const settled = expect(result).rejects.toThrow('timed out')
      await vi.advanceTimersByTimeAsync(SIMILAR_LOOKUP_TIMEOUT_MS)
      await settled
    })
  })
})
