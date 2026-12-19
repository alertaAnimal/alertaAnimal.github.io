import { afterEach, describe, expect, it, vi } from 'vitest'
import { REQUEST_TIMEOUT_MS } from '../sightings/supabaseActions'
import type { CommentHandlers } from './source'
import { createSupabaseCommentsSource, type CommentsClientLike } from './supabaseSource'
import { SIGHTING_ID, makeComment } from './testing'

type Reply = { data?: unknown; error?: { message?: string } | null }
type Call = { table: string; steps: unknown[][] }

/**
 * Records every chained call and answers with canned replies per table; enough of the Supabase client
 * for the comments source (builders are thenables, like postgrest's).
 */
function fakeClient(replies: Record<string, Reply | (() => Reply | Promise<Reply>)> = {}) {
  const calls: Call[] = []
  let onChange: Record<string, (payload: { eventType: string; new: unknown; old: unknown }) => void> = {}
  let onStatus: (status: string) => void = () => {}
  const filters: unknown[] = []
  const channel = {
    on: vi.fn((_type: string, filter: { event: string }, cb: (payload: { eventType: string; new: unknown; old: unknown }) => void) => {
      filters.push(filter)
      onChange[filter.event] = cb
      return channel
    }),
    subscribe: vi.fn((cb: (status: string) => void) => {
      onStatus = cb
      return channel
    }),
  }
  const client = {
    from: (table: string) => {
      const call: Call = { table, steps: [] }
      calls.push(call)
      const answer = async () => {
        const reply = replies[table]
        const value = typeof reply === 'function' ? await reply() : reply
        return { data: value?.data ?? null, error: value?.error ?? null }
      }
      const builder: Record<string, unknown> = new Proxy(
        { then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => answer().then(resolve, reject) },
        {
          get: (target, name: string) =>
            name === 'then'
              ? target.then
              : (...args: unknown[]) => {
                  call.steps.push([name, ...args])
                  return builder
                },
        },
      )
      return builder
    },
    channel: vi.fn(() => channel),
    removeChannel: vi.fn(),
  }
  return {
    client: client as unknown as CommentsClientLike,
    raw: client,
    calls,
    filters,
    channel,
    change: (event: 'INSERT' | 'UPDATE', row: unknown) => onChange[event]({ eventType: event, new: row, old: {} }),
    status: (s: string) => onStatus(s),
  }
}

const withAuthor = (comment = makeComment(), name = 'Lucía') => {
  const { author_name: _unused, ...row } = comment
  return { ...row, author: { display_name: name } }
}

const handlers = () => {
  const changes: unknown[] = []
  const statuses: string[] = []
  const value: CommentHandlers = { onChange: (c) => changes.push(c), onStatus: (s) => statuses.push(s) }
  return { value, changes, statuses }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => vi.useRealTimers())

describe('list', () => {
  it('reads the comments of the sighting in chronological order, with the author name from profiles', async () => {
    const { client, calls } = fakeClient({ comments: { data: [] } })
    await createSupabaseCommentsSource(client).list(SIGHTING_ID)
    const [call] = calls
    expect(call.table).toBe('comments')
    const names = call.steps.map(([name]) => name)
    expect(names).toContain('select')
    const select = call.steps.find(([name]) => name === 'select')![1] as string
    expect(select).toContain('author:profiles(display_name)')
    expect(call.steps).toContainEqual(['eq', 'sighting_id', SIGHTING_ID])
    expect(call.steps).toContainEqual(['order', 'created_at'])
    expect(names).toContain('abortSignal')
  })

  it('returns the valid rows with names and drops the invalid ones', async () => {
    const good = makeComment({ author_name: 'Lucía' })
    const { client } = fakeClient({ comments: { data: [withAuthor(good), { id: 'broken' }] } })
    expect(await createSupabaseCommentsSource(client).list(SIGHTING_ID)).toEqual([good])
  })

  it('rejects with the database message when it fails', async () => {
    const { client } = fakeClient({ comments: { error: { message: 'boom' } } })
    await expect(createSupabaseCommentsSource(client).list(SIGHTING_ID)).rejects.toThrow('boom')
  })

  it('ends with an error when the request hangs (same bounded timeout as the other actions)', async () => {
    vi.useFakeTimers()
    const { client } = fakeClient({ comments: () => new Promise<Reply>(() => {}) })
    const pending = createSupabaseCommentsSource(client).list(SIGHTING_ID)
    const failure = expect(pending).rejects.toThrow('request timed out')
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await failure
  })
})

describe('add', () => {
  it('inserts only sighting, parent and body (the author is the signed-in user, set by the database)', async () => {
    const created = makeComment({ body: 'Hola', parent_id: null, author_name: 'Lucía' })
    const { client, calls } = fakeClient({ comments: { data: withAuthor(created) } })
    const result = await createSupabaseCommentsSource(client).add({ sightingId: SIGHTING_ID, parentId: null, body: 'Hola' })
    expect(calls[0].steps[0]).toEqual(['insert', { sighting_id: SIGHTING_ID, parent_id: null, body: 'Hola' }])
    expect(calls[0].steps.map(([name]) => name)).toEqual(expect.arrayContaining(['select', 'single', 'abortSignal']))
    expect(result).toEqual(created)
  })

  it('sends the parent when replying', async () => {
    const reply = makeComment({ parent_id: 'p-1' })
    const { client, calls } = fakeClient({ comments: { data: withAuthor(reply) } })
    await createSupabaseCommentsSource(client).add({ sightingId: SIGHTING_ID, parentId: 'p-1', body: 'ok' })
    expect(calls[0].steps[0]).toEqual(['insert', { sighting_id: SIGHTING_ID, parent_id: 'p-1', body: 'ok' }])
  })

  it('rejects with the database message when it fails', async () => {
    const { client } = fakeClient({ comments: { error: { message: 'new row violates row-level security policy' } } })
    await expect(createSupabaseCommentsSource(client).add({ sightingId: SIGHTING_ID, parentId: null, body: 'x' })).rejects.toThrow(
      'new row violates row-level security policy',
    )
  })

  it('rejects when the stored row comes back in an unexpected shape', async () => {
    const { client } = fakeClient({ comments: { data: { id: 'broken' } } })
    await expect(createSupabaseCommentsSource(client).add({ sightingId: SIGHTING_ID, parentId: null, body: 'x' })).rejects.toThrow(
      'unexpected row',
    )
  })
})

describe('softDelete', () => {
  it('sets deleted_at on the comment (the database swaps the text for the placeholder)', async () => {
    const { client, calls } = fakeClient({ comments: { data: [{ id: 'c-1' }] } })
    await createSupabaseCommentsSource(client, () => new Date('2026-05-10T14:00:00.000Z')).softDelete('c-1')
    expect(calls[0].steps[0]).toEqual(['update', { deleted_at: '2026-05-10T14:00:00.000Z' }])
    expect(calls[0].steps).toContainEqual(['eq', 'id', 'c-1'])
    expect(calls[0].steps.map(([name]) => name)).toContain('abortSignal')
  })

  it('rejects when nothing was updated (not yours, or already deleted)', async () => {
    const { client } = fakeClient({ comments: { data: [] } })
    await expect(createSupabaseCommentsSource(client).softDelete('c-1')).rejects.toThrow('nothing was deleted')
  })

  it('rejects with the database message when it fails', async () => {
    const { client } = fakeClient({ comments: { error: { message: 'denied' } } })
    await expect(createSupabaseCommentsSource(client).softDelete('c-1')).rejects.toThrow('denied')
  })
})

describe('subscribe', () => {
  it('listens to INSERT and UPDATE on public.comments filtered by the sighting', () => {
    const { client, filters, channel } = fakeClient()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, handlers().value)
    expect(filters).toEqual([
      { event: 'INSERT', schema: 'public', table: 'comments', filter: `sighting_id=eq.${SIGHTING_ID}` },
      { event: 'UPDATE', schema: 'public', table: 'comments', filter: `sighting_id=eq.${SIGHTING_ID}` },
    ])
    expect(channel.subscribe).toHaveBeenCalledTimes(1)
  })

  it('resolves the author name of a new row from profiles, once per author', async () => {
    const { client, calls, change } = fakeClient({ profiles: { data: { display_name: 'Carla' } } })
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const first = makeComment({ author_id: 'carla' })
    const second = makeComment({ author_id: 'carla' })
    const { author_name: _a, ...firstRow } = first
    const { author_name: _b, ...secondRow } = second
    change('INSERT', firstRow)
    change('INSERT', secondRow)
    await flush()
    expect(h.changes).toEqual([
      { ...firstRow, author_name: 'Carla' },
      { ...secondRow, author_name: 'Carla' },
    ])
    const lookups = calls.filter((call) => call.table === 'profiles')
    expect(lookups).toHaveLength(1)
    expect(lookups[0].steps).toContainEqual(['eq', 'id', 'carla'])
    expect(lookups[0].steps.map(([name]) => name)).toEqual(expect.arrayContaining(['select', 'maybeSingle', 'abortSignal']))
  })

  it('delivers an UPDATE (for example a soft delete) the same way', async () => {
    const { client, change } = fakeClient({ profiles: { data: { display_name: 'Carla' } } })
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const { author_name: _n, ...row } = makeComment({ deleted_at: '2026-05-10T14:00:00.000Z', body: '[comentario eliminado]' })
    change('UPDATE', row)
    await flush()
    expect(h.changes).toEqual([{ ...row, author_name: 'Carla' }])
  })

  it('keeps events of one author in order even though the first one waits for the name', async () => {
    const { client, change } = fakeClient({ profiles: { data: { display_name: 'Carla' } } })
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const { author_name: _n, ...row } = makeComment()
    change('INSERT', row)
    change('UPDATE', { ...row, deleted_at: '2026-05-10T14:00:00.000Z', body: '[comentario eliminado]' })
    await flush()
    expect(h.changes.map((c) => (c as { deleted_at: string | null }).deleted_at)).toEqual([null, '2026-05-10T14:00:00.000Z'])
  })

  it('falls back to a neutral name when the lookup fails, and tries again next time', async () => {
    let fail = true
    const { client, change } = fakeClient({ profiles: () => (fail ? { error: { message: 'offline' } } : { data: { display_name: 'Carla' } }) })
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const { author_name: _a, ...a } = makeComment({ author_id: 'carla' })
    change('INSERT', a)
    await flush()
    fail = false
    const { author_name: _b, ...b } = makeComment({ author_id: 'carla' })
    change('INSERT', b)
    await flush()
    expect(h.changes.map((c) => (c as { author_name: string }).author_name)).toEqual(['Rescatista', 'Carla'])
  })

  it('shows "Rescatista" when the profile name is blank', async () => {
    const { client, change } = fakeClient({ profiles: { data: { display_name: '   ' } } })
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const { author_name: _n, ...row } = makeComment()
    change('INSERT', row)
    await flush()
    expect(h.changes.map((c) => (c as { author_name: string }).author_name)).toEqual(['Rescatista'])
  })

  it('drops invalid rows and rows of another sighting', async () => {
    const { client, change } = fakeClient({ profiles: { data: { display_name: 'Carla' } } })
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const { author_name: _n, ...elsewhere } = makeComment({ sighting_id: 'other-sighting' })
    change('INSERT', { id: 'broken' })
    change('INSERT', elsewhere)
    await flush()
    expect(h.changes).toEqual([])
  })

  it('reports the connection status', () => {
    const { client, status } = fakeClient()
    const h = handlers()
    createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    status('SUBSCRIBED')
    status('CHANNEL_ERROR')
    status('CLOSED')
    status('SOMETHING_ELSE')
    expect(h.statuses).toEqual(['connected', 'disconnected', 'disconnected'])
  })

  it('stops delivering and removes the channel when unsubscribed', async () => {
    const { client, raw, channel, change, status } = fakeClient({ profiles: { data: { display_name: 'Carla' } } })
    const h = handlers()
    const stop = createSupabaseCommentsSource(client).subscribe(SIGHTING_ID, h.value)
    const { author_name: _n, ...row } = makeComment()
    change('INSERT', row)
    stop()
    await flush()
    change('INSERT', row)
    status('SUBSCRIBED')
    await flush()
    expect(h.changes).toEqual([])
    expect(h.statuses).toEqual([])
    expect(raw.removeChannel).toHaveBeenCalledWith(channel)
  })
})
