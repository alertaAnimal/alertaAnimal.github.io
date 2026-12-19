import { describe, expect, it } from 'vitest'
import { createSupabaseLookup, sightingIdFromSearch, sightingLink, type LookupClientLike } from './deepLink'
import { makeSighting } from './testing'

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'

describe('sightingLink', () => {
  it('builds a link that opens the sighting in the app', () => {
    expect(sightingLink('https://alerta.example', ID)).toBe(`https://alerta.example/?avistamiento=${ID}`)
  })
})

describe('sightingIdFromSearch', () => {
  it('reads the id from the query string', () => {
    expect(sightingIdFromSearch(`?avistamiento=${ID}`)).toBe(ID)
    expect(sightingIdFromSearch(`?utm=x&avistamiento=${ID}`)).toBe(ID)
  })

  it('is null without the parameter or with an empty one', () => {
    expect(sightingIdFromSearch('')).toBeNull()
    expect(sightingIdFromSearch('?otra=1')).toBeNull()
    expect(sightingIdFromSearch('?avistamiento=')).toBeNull()
  })
})

function fakeClient(reply: { data?: unknown; error?: { message: string } | null }) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {}
  builder.select = (...args: unknown[]) => (calls.push(['select', ...args]), builder)
  builder.eq = (...args: unknown[]) => (calls.push(['eq', ...args]), builder)
  builder.abortSignal = () => builder
  builder.maybeSingle = () => Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null })
  const client = { from: (table: string) => (calls.push(['from', table]), builder) }
  return { client: client as unknown as LookupClientLike, calls }
}

describe('createSupabaseLookup', () => {
  it('reads one sighting by id from the public table', async () => {
    const sighting = makeSighting({ id: ID })
    const { client, calls } = fakeClient({ data: sighting })
    expect(await createSupabaseLookup(client).find(ID)).toEqual(sighting)
    expect(calls).toContainEqual(['from', 'sightings'])
    expect(calls).toContainEqual(['eq', 'id', ID])
    const columns = calls.find((call) => call[0] === 'select')?.[1] as string
    expect(columns.split(',')).not.toContain('geom')
  })

  it('answers null for an unknown id', async () => {
    const { client } = fakeClient({ data: null })
    expect(await createSupabaseLookup(client).find(ID)).toBeNull()
  })

  it('answers null, without asking the database, for something that is not an id', async () => {
    const { client, calls } = fakeClient({ data: makeSighting() })
    expect(await createSupabaseLookup(client).find("x' or true")).toBeNull()
    expect(calls).toEqual([])
  })

  it('answers null for a row that does not match the contract', async () => {
    const { client } = fakeClient({ data: { id: ID } })
    expect(await createSupabaseLookup(client).find(ID)).toBeNull()
  })

  it('rejects when the database fails, so the app can tell "gone" from "offline"', async () => {
    const { client } = fakeClient({ error: { message: 'offline' } })
    await expect(createSupabaseLookup(client).find(ID)).rejects.toThrow('offline')
  })
})
