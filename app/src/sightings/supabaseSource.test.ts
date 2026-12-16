import { describe, expect, it, vi } from 'vitest'
import { createSightingsSource, createSupabaseSource, type SupabaseClientLike } from './supabaseSource'
import { makeSighting } from './testing'
import type { SightingsHandlers } from './source'

type Payload = { eventType: string; new: unknown; old: unknown }

function stubClient(rpcResult: { data: unknown; error: unknown } = { data: [], error: null }) {
  let onChange: (payload: Payload) => void = () => {}
  let onStatus: (status: string) => void = () => {}
  const channel = {
    on: vi.fn((_type: string, _filter: unknown, cb: (payload: Payload) => void) => {
      onChange = cb
      return channel
    }),
    subscribe: vi.fn((cb: (status: string) => void) => {
      onStatus = cb
      return channel
    }),
  }
  const client = {
    rpc: vi.fn().mockResolvedValue(rpcResult),
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(),
  }
  return { client: client as unknown as SupabaseClientLike, raw: client, channel, change: (p: Payload) => onChange(p), status: (s: string) => onStatus(s) }
}

function handlers(): SightingsHandlers & { calls: Record<string, unknown[]> } {
  const calls: Record<string, unknown[]> = { insert: [], update: [], delete: [], status: [] }
  return {
    calls,
    onInsert: (s) => calls.insert.push(s),
    onUpdate: (s) => calls.update.push(s),
    onDelete: (id) => calls.delete.push(id),
    onStatus: (s) => calls.status.push(s),
  }
}

const BBOX = { minLng: -58.5, minLat: -34.7, maxLng: -58.3, maxLat: -34.5 }

describe('createSupabaseSource.fetchInBbox', () => {
  it('calls the sightings_in_bbox RPC with the contract argument names', async () => {
    const { client, raw } = stubClient()
    await createSupabaseSource(client).fetchInBbox(BBOX, 500)
    expect(raw.rpc).toHaveBeenCalledWith('sightings_in_bbox', {
      min_lng: -58.5,
      min_lat: -34.7,
      max_lng: -58.3,
      max_lat: -34.5,
      max_rows: 500,
    })
  })

  it('returns only valid rows', async () => {
    const good = makeSighting()
    const { client } = stubClient({ data: [good, { id: 'broken' }], error: null })
    expect(await createSupabaseSource(client).fetchInBbox(BBOX, 500)).toEqual([good])
  })

  it('rejects when the RPC fails', async () => {
    const { client } = stubClient({ data: null, error: { message: 'boom' } })
    await expect(createSupabaseSource(client).fetchInBbox(BBOX, 500)).rejects.toThrow('boom')
  })
})

describe('createSupabaseSource.subscribe', () => {
  it('listens to postgres_changes on public.sightings', () => {
    const stub = stubClient()
    createSupabaseSource(stub.client).subscribe(handlers())
    expect(stub.channel.on).toHaveBeenCalledWith(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sightings' },
      expect.any(Function),
    )
  })

  it('routes INSERT, UPDATE and DELETE; drops invalid rows', () => {
    const stub = stubClient()
    const h = handlers()
    createSupabaseSource(stub.client).subscribe(h)
    const row = makeSighting()
    stub.change({ eventType: 'INSERT', new: row, old: {} })
    stub.change({ eventType: 'UPDATE', new: { ...row, status: 'rescued' }, old: {} })
    stub.change({ eventType: 'INSERT', new: { id: 'broken' }, old: {} })
    stub.change({ eventType: 'DELETE', new: {}, old: { id: row.id } })
    expect(h.calls.insert).toEqual([row])
    expect(h.calls.update).toEqual([{ ...row, status: 'rescued' }])
    expect(h.calls.delete).toEqual([row.id])
  })

  it('maps channel status to connection status', () => {
    const stub = stubClient()
    const h = handlers()
    createSupabaseSource(stub.client).subscribe(h)
    stub.status('SUBSCRIBED')
    stub.status('TIMED_OUT')
    stub.status('SUBSCRIBED')
    stub.status('CHANNEL_ERROR')
    stub.status('CLOSED')
    expect(h.calls.status).toEqual(['connected', 'disconnected', 'connected', 'disconnected', 'disconnected'])
  })

  it('removes the channel on unsubscribe and ignores later events', () => {
    const stub = stubClient()
    const h = handlers()
    const unsubscribe = createSupabaseSource(stub.client).subscribe(h)
    unsubscribe()
    expect(stub.raw.removeChannel).toHaveBeenCalledWith(stub.channel)
    stub.status('CLOSED')
    stub.change({ eventType: 'INSERT', new: makeSighting(), old: {} })
    expect(h.calls.status).toEqual([])
    expect(h.calls.insert).toEqual([])
  })
})

describe('createSightingsSource', () => {
  it('is null when the URL or the key is missing', () => {
    expect(createSightingsSource({})).toBeNull()
    expect(createSightingsSource({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(createSightingsSource({ VITE_SUPABASE_ANON_KEY: 'key' })).toBeNull()
    expect(createSightingsSource({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' })).toBeNull()
  })

  it('creates a source when both are present', () => {
    const source = createSightingsSource({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'key' })
    expect(source).not.toBeNull()
    expect(typeof source?.fetchInBbox).toBe('function')
  })
})
