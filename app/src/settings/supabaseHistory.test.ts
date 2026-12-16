import { describe, expect, it, vi } from 'vitest'
import { makeSighting } from '../sightings/testing'
import { createHistorySource, createSupabaseHistory, type HistoryClientLike } from './supabaseHistory'

/** A PostgREST-like chain that records the calls and resolves with `result`. */
function stubClient(result: unknown) {
  const calls: Record<string, unknown[]> = {}
  const record = (name: string, ...args: unknown[]) => (calls[name] ??= []).push(args)
  const chain: Record<string, unknown> = {}
  for (const name of ['select', 'eq', 'order', 'limit', 'abortSignal']) {
    chain[name] = (...args: unknown[]) => {
      record(name, ...args)
      return chain
    }
  }
  chain.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
  const from = vi.fn((table: string) => {
    record('from', table)
    return chain
  })
  return { client: { from } as unknown as HistoryClientLike, calls }
}

describe('createSupabaseHistory', () => {
  it('reads the own sightings, open and closed, newest first, capped', async () => {
    const row = makeSighting({ author_id: 'u1' })
    const { client, calls } = stubClient({ data: [row, { id: 'broken' }], error: null })
    const result = await createSupabaseHistory(client).listSightings('u1', 50)
    expect(result).toEqual([row]) // invalid rows are dropped
    expect(calls.from).toEqual([['sightings']])
    expect(calls.eq).toEqual([['author_id', 'u1']])
    expect(calls.order).toEqual([['created_at', { ascending: false }]])
    expect(calls.limit).toEqual([[50]])
    expect(String((calls.select[0] as string[])[0])).not.toContain('geom')
    expect(calls.abortSignal).toHaveLength(1)
  })

  it('reads the own comments with their sighting, newest first, capped', async () => {
    const sighting = makeSighting()
    const row = { id: 'c1', sighting_id: sighting.id, body: 'Hola', created_at: '2026-05-10T12:00:00.000Z', deleted_at: null, sighting }
    const { client, calls } = stubClient({ data: [row, { id: 'c2', body: '' }, { ...row, id: 'c3', sighting: { id: 'no' } }], error: null })
    const result = await createSupabaseHistory(client).listComments('u1', 50)
    // The broken row is dropped; a comment whose sighting cannot be parsed is kept, without sighting.
    expect(result.map((comment) => comment.id)).toEqual(['c1', 'c3'])
    expect(result[0].sighting).toEqual(sighting)
    expect(result[1].sighting).toBeNull()
    expect(calls.from).toEqual([['comments']])
    expect(calls.eq).toEqual([['author_id', 'u1']])
    expect(calls.order).toEqual([['created_at', { ascending: false }]])
    expect(calls.limit).toEqual([[50]])
    expect(String((calls.select[0] as string[])[0])).toContain('sighting:sightings(')
  })

  it('rejects with the database message on error', async () => {
    const { client } = stubClient({ data: null, error: { message: 'boom' } })
    await expect(createSupabaseHistory(client).listSightings('u1', 50)).rejects.toThrow('boom')
    await expect(createSupabaseHistory(client).listComments('u1', 50)).rejects.toThrow('boom')
  })

  it('gives up when the request hangs (bounded)', async () => {
    vi.useFakeTimers()
    try {
      const client = { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: () => ({ abortSignal: () => new Promise(() => {}) }) }) }) }) }) } as unknown as HistoryClientLike
      const pending = createSupabaseHistory(client, 1000).listSightings('u1', 50)
      const assertion = expect(pending).rejects.toThrow('request timed out')
      await vi.advanceTimersByTimeAsync(1000)
      await assertion
    } finally {
      vi.useRealTimers()
    }
  })

  it('treats a non-array answer as no rows', async () => {
    const { client } = stubClient({ data: null, error: null })
    await expect(createSupabaseHistory(client).listSightings('u1', 50)).resolves.toEqual([])
  })
})

describe('createHistorySource', () => {
  it('is null without the project URL or anon key, and exists with both', () => {
    expect(createHistorySource({})).toBeNull()
    expect(createHistorySource({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'key' })).not.toBeNull()
  })
})
