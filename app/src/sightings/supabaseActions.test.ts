import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PHOTO_BUCKET } from './actions'
import { REQUEST_TIMEOUT_MS, createSupabaseActions, type ActionsClientLike } from './supabaseActions'
import { makeSighting } from './testing'

type Reply = { data?: unknown; error?: { message?: string; code?: string; statusCode?: string } | null }

/** Records every call and answers with canned replies; enough of the Supabase client for the actions. */
function fakeClient(replies: { rpc?: Reply; upload?: Reply; insert?: Reply; select?: Reply; update?: Reply } = {}) {
  const calls = {
    rpc: [] as unknown[][],
    upload: [] as unknown[][],
    insert: [] as unknown[],
    select: [] as unknown[],
    update: [] as unknown[],
    tables: [] as string[],
  }
  const chain = (reply: Reply | undefined, record: (name: string, args: unknown[]) => void) => {
    const result = { data: reply?.data ?? null, error: reply?.error ?? null }
    const builder: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
    }
    for (const name of ['eq', 'order', 'select', 'abortSignal']) {
      builder[name] = (...args: unknown[]) => {
        record(name, args)
        return builder
      }
    }
    return builder
  }
  /** A postgrest builder that is also a promise: `.abortSignal()` returns it again. */
  const answer = (result: unknown) => {
    const builder: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) }
    builder.abortSignal = () => builder
    return builder
  }
  const client = {
    rpc: (...args: unknown[]) => {
      calls.rpc.push(args)
      return answer({ data: replies.rpc?.data ?? null, error: replies.rpc?.error ?? null })
    },
    from: (table: string) => {
      calls.tables.push(table)
      return {
        insert: (row: unknown) => {
          calls.insert.push(row)
          return answer({ data: null, error: replies.insert?.error ?? null })
        },
        select: (columns: string) => {
          calls.select.push(columns)
          return chain(replies.select, (name, args) => calls.select.push([name, ...args]))
        },
        update: (values: unknown) => {
          calls.update.push(values)
          return chain(replies.update, (name, args) => calls.update.push([name, ...args]))
        },
      }
    },
    storage: {
      from: (bucket: string) => ({
        upload: (...args: unknown[]) => {
          calls.upload.push([bucket, ...args])
          return Promise.resolve({ data: null, error: replies.upload?.error ?? null })
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files.test/${bucket}/${path}` } }),
      }),
    },
  }
  return { client: client as unknown as ActionsClientLike, calls }
}

describe('createSighting', () => {
  const input = { species: 'cat' as const, status: 'lost' as const, description: 'Gata', address: 'Calle 1', lat: -34.60371, lng: -58.38162 }

  it('calls the create_sighting RPC with the exact point and returns the validated row', async () => {
    const row = makeSighting({ species: 'cat' })
    const { client, calls } = fakeClient({ rpc: { data: row } })
    expect(await createSupabaseActions(client).createSighting(input)).toEqual(row)
    expect(calls.rpc).toEqual([['create_sighting', { species: 'cat', status: 'lost', description: 'Gata', address: 'Calle 1', lat: -34.60371, lng: -58.38162 }]])
  })

  it('rejects when the database refuses', async () => {
    const { client } = fakeClient({ rpc: { error: { message: 'sign in to report a sighting' } } })
    await expect(createSupabaseActions(client).createSighting(input)).rejects.toThrow('sign in to report a sighting')
  })

  it('rejects an answer that does not match the contract', async () => {
    const { client } = fakeClient({ rpc: { data: { id: 'x' } } })
    await expect(createSupabaseActions(client).createSighting(input)).rejects.toThrow()
  })
})

describe('uploadPhoto', () => {
  const upload = { path: 'u1/s1/p1.webp', blob: new Blob(['x'], { type: 'image/webp' }), contentType: 'image/webp' }

  it('uploads to the photo bucket without overwriting', async () => {
    const { client, calls } = fakeClient()
    await createSupabaseActions(client).uploadPhoto(upload)
    expect(calls.upload).toHaveLength(1)
    const [bucket, path, blob, options] = calls.upload[0]
    expect([bucket, path, blob]).toEqual([PHOTO_BUCKET, 'u1/s1/p1.webp', upload.blob])
    expect(options).toMatchObject({ contentType: 'image/webp', upsert: false })
  })

  it('counts "already exists" as success (a retry after a lost answer)', async () => {
    const { client } = fakeClient({ upload: { error: { message: 'The resource already exists', statusCode: '409' } } })
    await expect(createSupabaseActions(client).uploadPhoto(upload)).resolves.toBeUndefined()
  })

  it('rejects any other storage error', async () => {
    const { client } = fakeClient({ upload: { error: { message: 'new row violates row-level security policy', statusCode: '403' } } })
    await expect(createSupabaseActions(client).uploadPhoto(upload)).rejects.toThrow('row-level security')
  })
})

describe('addPhotoRow', () => {
  const row = { sightingId: 's1', path: 'u1/s1/p1.webp', position: 2 }

  it('inserts the sighting_photos row with the columns the database allows', async () => {
    const { client, calls } = fakeClient()
    await createSupabaseActions(client).addPhotoRow(row)
    expect(calls.tables).toEqual(['sighting_photos'])
    expect(calls.insert).toEqual([{ sighting_id: 's1', storage_path: 'u1/s1/p1.webp', position: 2 }])
  })

  it('counts a duplicate path (unique violation) as success', async () => {
    const { client } = fakeClient({ insert: { error: { message: 'duplicate key', code: '23505' } } })
    await expect(createSupabaseActions(client).addPhotoRow(row)).resolves.toBeUndefined()
  })

  it('rejects any other error', async () => {
    const { client } = fakeClient({ insert: { error: { message: 'denied', code: '42501' } } })
    await expect(createSupabaseActions(client).addPhotoRow(row)).rejects.toThrow('denied')
  })
})

describe('listPhotos', () => {
  it('reads the photos of one sighting in order and builds their public URLs', async () => {
    const { client, calls } = fakeClient({
      select: {
        data: [
          { id: 'a', storage_path: 'u1/s1/a.webp', position: 0 },
          { id: 'b', storage_path: 'u1/s1/b.jpg', position: 1 },
        ],
      },
    })
    const photos = await createSupabaseActions(client).listPhotos('s1')
    expect(photos).toEqual([
      { id: 'a', url: `https://files.test/${PHOTO_BUCKET}/u1/s1/a.webp`, position: 0 },
      { id: 'b', url: `https://files.test/${PHOTO_BUCKET}/u1/s1/b.jpg`, position: 1 },
    ])
    expect(calls.tables).toEqual(['sighting_photos'])
    expect(calls.select).toContainEqual(['eq', 'sighting_id', 's1'])
    expect(calls.select).toContainEqual(['order', 'position'])
  })

  it('drops rows that do not match the contract', async () => {
    const { client } = fakeClient({ select: { data: [{ id: 'a' }, { id: 'b', storage_path: 'u1/s1/b.jpg', position: 1 }, 'x'] } })
    expect(await createSupabaseActions(client).listPhotos('s1')).toHaveLength(1)
  })

  it('rejects when the read fails', async () => {
    const { client } = fakeClient({ select: { error: { message: 'boom' } } })
    await expect(createSupabaseActions(client).listPhotos('s1')).rejects.toThrow('boom')
  })
})

describe('closeSighting', () => {
  const now = () => new Date('2026-06-01T10:00:00.000Z')

  it('sets status rescued and closed_at on that sighting only (no delete)', async () => {
    const { client, calls } = fakeClient({ update: { data: [{ id: 's1' }] } })
    await createSupabaseActions(client, now).closeSighting('s1')
    expect(calls.tables).toEqual(['sightings'])
    expect(calls.update[0]).toEqual({ status: 'rescued', closed_at: '2026-06-01T10:00:00.000Z' })
    expect(calls.update).toContainEqual(['eq', 'id', 's1'])
  })

  it('rejects when no row was updated (not the author, or already gone)', async () => {
    const { client } = fakeClient({ update: { data: [] } })
    await expect(createSupabaseActions(client, now).closeSighting('s1')).rejects.toThrow()
  })

  it('rejects when the database refuses', async () => {
    const { client } = fakeClient({ update: { error: { message: 'denied' } } })
    await expect(createSupabaseActions(client, now).closeSighting('s1')).rejects.toThrow('denied')
  })
})


describe('timeouts: a hung connection must end in an error, never trap the user', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('uses one bounded timeout of 30 s', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(30_000)
  })

  /** Every call returns something that never answers (and has the abortSignal of a postgrest builder). */
  function hungClient() {
    const signals: AbortSignal[] = []
    const never = () => {
      const builder: Record<string, unknown> = { then: () => {} }
      for (const name of ['eq', 'order', 'select', 'insert', 'update']) builder[name] = () => builder
      builder.abortSignal = (signal: AbortSignal) => {
        signals.push(signal)
        return builder
      }
      return builder
    }
    const client = {
      rpc: () => never(),
      from: () => never(),
      storage: { from: () => ({ upload: () => new Promise(() => {}), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    }
    return { client: client as unknown as ActionsClientLike, signals }
  }

  const calls: [string, (actions: ReturnType<typeof createSupabaseActions>) => Promise<unknown>][] = [
    ['createSighting', (a) => a.createSighting({ species: 'cat', status: 'lost', description: 'x', address: null, lat: 0, lng: 0 })],
    ['uploadPhoto', (a) => a.uploadPhoto({ path: 'u/s/p.webp', blob: new Blob(['x']), contentType: 'image/webp' })],
    ['addPhotoRow', (a) => a.addPhotoRow({ sightingId: 's', path: 'u/s/p.webp', position: 0 })],
    ['closeSighting', (a) => a.closeSighting('s')],
    ['listPhotos', (a) => a.listPhotos('s')],
  ]

  it.each(calls)('%s rejects once the timeout passes', async (_name, run) => {
    const { client } = hungClient()
    const result = run(createSupabaseActions(client))
    const assertion = expect(result).rejects.toThrow(/timed out/)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await assertion
  })

  it('does not reject before the timeout', async () => {
    const { client } = hungClient()
    let settled = false
    const result = createSupabaseActions(client).closeSighting('s')
    result.then(() => (settled = true), () => (settled = true))
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1)
    expect(settled).toBe(false)
    const assertion = expect(result).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(1)
    await assertion
  })

  it('cancels the database request when the time is up (abort signal)', async () => {
    const { client, signals } = hungClient()
    const result = createSupabaseActions(client).createSighting({ species: 'cat', status: 'lost', description: 'x', address: null, lat: 0, lng: 0 })
    const assertion = expect(result).rejects.toThrow()
    expect(signals[0]?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await assertion
    expect(signals[0].aborted).toBe(true)
  })
})
