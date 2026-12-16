import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROFILE_TIMEOUT_MS, createAuthService, createSupabaseAuth, type AuthClientLike, type AuthUser } from './auth'

type SessionUser = {
  id: string
  user_metadata?: Record<string, unknown>
  app_metadata?: Record<string, unknown>
  is_anonymous?: boolean
}
type Session = { user: SessionUser } | null
type StateListener = (event: string, session: Session) => void

type ProfileReply = { data: unknown; error: unknown } | Promise<{ data: unknown; error: unknown }>

function stubClient(overrides: Partial<Record<'signInAnonymously' | 'signInWithOAuth' | 'signOut' | 'updateUser', unknown>> = {}, profile: ProfileReply | (() => ProfileReply) = { data: null, error: { message: 'none' } }) {
  let listener: StateListener = () => {}
  const unsubscribe = vi.fn()
  const auth = {
    signInAnonymously: vi.fn().mockResolvedValue({ data: {}, error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    updateUser: vi.fn().mockResolvedValue({ data: {}, error: null }),
    onAuthStateChange: vi.fn((cb: StateListener) => {
      listener = cb
      return { data: { subscription: { unsubscribe } } }
    }),
  }
  Object.assign(auth, overrides)
  // PostgREST-like chains for the profiles table: select(...).eq(...).abortSignal(...).maybeSingle() and update(...).eq(...).select(...).abortSignal(...).
  const calls: { op: string; args: unknown[] }[] = []
  const reply = () => (typeof profile === 'function' ? profile() : profile)
  const chain = (op: string) => {
    const self: Record<string, (...args: unknown[]) => unknown> = {}
    for (const name of ['select', 'update', 'eq', 'abortSignal']) {
      self[name] = (...args: unknown[]) => {
        calls.push({ op: `${op}.${name}`, args })
        return self
      }
    }
    self.maybeSingle = () => Promise.resolve(reply())
    self.then = (resolve: unknown, reject?: unknown) =>
      Promise.resolve(reply()).then(resolve as (value: unknown) => unknown, reject as (reason: unknown) => unknown)
    return self
  }
  const from = vi.fn((table: string) => {
    calls.push({ op: 'from', args: [table] })
    return { select: (...args: unknown[]) => chain('select').select(...args), update: (...args: unknown[]) => chain('update').update(...args) }
  })
  return { client: { auth, from } as unknown as AuthClientLike, auth, from, calls, unsubscribe, emit: (event: string, session: Session) => listener(event, session) }
}

const apiError = (code: string, status = 400) => Object.assign(new Error(code), { name: 'AuthApiError', code, status })
const profileRow = (name: string) => ({ data: { display_name: name }, error: null })

/** The users a service reported, waiting for the async profile lookup. */
function collect(service: ReturnType<typeof createSupabaseAuth>) {
  const users: (AuthUser | null)[] = []
  const stop = service.subscribe((user) => users.push(user))
  return { users, stop }
}

afterEach(() => vi.useRealTimers())

describe('createSupabaseAuth', () => {
  it('reports no user for a signed-out session, right away', () => {
    const { client, emit } = stubClient()
    const { users } = collect(createSupabaseAuth(client))
    emit('INITIAL_SESSION', null)
    expect(users).toEqual([null])
  })

  it('reports the user with the name from profiles (so renames show), not the one in user_metadata', async () => {
    const { client, emit, calls } = stubClient({}, profileRow('Ana renombrada'))
    const { users } = collect(createSupabaseAuth(client))

    emit('SIGNED_IN', { user: { id: 'u1', is_anonymous: true, user_metadata: { display_name: 'Ana' } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))

    expect(users[0]).toEqual({ id: 'u1', displayName: 'Ana renombrada', account: 'name', nicknameOffered: false })
    expect(calls.filter((c) => c.op === 'from')).toEqual([{ op: 'from', args: ['profiles'] }])
    expect(calls.find((c) => c.op === 'select.eq')?.args).toEqual(['id', 'u1'])
  })

  it('falls back to the name in the session when the profile cannot be read: chosen name, Google name, then Rescatista', async () => {
    const { client, emit } = stubClient({}, { data: null, error: { message: 'offline' } })
    const { users } = collect(createSupabaseAuth(client))

    emit('SIGNED_IN', { user: { id: 'u1', user_metadata: { display_name: 'Ana' } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))
    emit('SIGNED_IN', { user: { id: 'u2', user_metadata: { full_name: 'Gabi Gómez', name: 'Otro' } } })
    await vi.waitFor(() => expect(users).toHaveLength(2))
    emit('SIGNED_IN', { user: { id: 'u3', user_metadata: { name: 'Nico' } } })
    await vi.waitFor(() => expect(users).toHaveLength(3))
    emit('SIGNED_IN', { user: { id: 'u4', user_metadata: { display_name: '   ' } } })
    await vi.waitFor(() => expect(users).toHaveLength(4))
    emit('SIGNED_IN', { user: { id: 'u5' } })
    await vi.waitFor(() => expect(users).toHaveLength(5))

    expect(users.map((u) => u?.displayName)).toEqual(['Ana', 'Gabi Gómez', 'Nico', 'Rescatista', 'Rescatista'])
  })

  it('ignores an invalid profile row', async () => {
    const { client, emit } = stubClient({}, { data: { display_name: 42 }, error: null })
    const { users } = collect(createSupabaseAuth(client))
    emit('SIGNED_IN', { user: { id: 'u1', user_metadata: { display_name: 'Ana' } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))
    expect(users[0]?.displayName).toBe('Ana')
  })

  it('does not wait forever for the profile: after the timeout it reports the name in the session', async () => {
    vi.useFakeTimers()
    const { client, emit } = stubClient({}, new Promise(() => {}))
    const { users } = collect(createSupabaseAuth(client))
    emit('SIGNED_IN', { user: { id: 'u1', user_metadata: { display_name: 'Ana' } } })
    await vi.advanceTimersByTimeAsync(PROFILE_TIMEOUT_MS)
    expect(users.map((u) => u?.displayName)).toEqual(['Ana'])
  })

  it('tells a name-only account from a Google one', async () => {
    const { client, emit } = stubClient({}, profileRow('X'))
    const { users } = collect(createSupabaseAuth(client))
    emit('SIGNED_IN', { user: { id: 'a', is_anonymous: true, app_metadata: { provider: 'anonymous' } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))
    emit('SIGNED_IN', { user: { id: 'g', is_anonymous: false, app_metadata: { provider: 'google', providers: ['google'] } } })
    await vi.waitFor(() => expect(users).toHaveLength(2))
    expect(users.map((u) => u?.account)).toEqual(['name', 'google'])
  })

  it('knows whether the Google nickname offer was already answered', async () => {
    const { client, emit } = stubClient({}, profileRow('X'))
    const { users } = collect(createSupabaseAuth(client))
    emit('SIGNED_IN', { user: { id: 'g', app_metadata: { provider: 'google' }, user_metadata: { nickname_offered: true } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))
    emit('SIGNED_IN', { user: { id: 'g', app_metadata: { provider: 'google' }, user_metadata: { nickname_offered: 'yes' } } })
    await vi.waitFor(() => expect(users).toHaveLength(2))
    expect(users.map((u) => u?.nicknameOffered)).toEqual([true, false])
  })

  it('never reports a user that signed out while the profile was being read', async () => {
    let release: (value: { data: unknown; error: unknown }) => void = () => {}
    const { client, emit } = stubClient({}, new Promise((resolve) => (release = resolve)))
    const { users } = collect(createSupabaseAuth(client))
    emit('SIGNED_IN', { user: { id: 'u1', user_metadata: { display_name: 'Ana' } } })
    await new Promise((resolve) => setTimeout(resolve, 20)) // the lookup is under way
    emit('SIGNED_OUT', null)
    release(profileRow('Ana'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(users).toEqual([null])
  })

  it('stops listening when unsubscribed', () => {
    const { client, unsubscribe } = stubClient()
    createSupabaseAuth(client).subscribe(() => {})()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('signs in anonymously with the trimmed name as display_name', async () => {
    const { client, auth } = stubClient()
    await expect(createSupabaseAuth(client).signInWithName('  Ana  ')).resolves.toEqual({ ok: true })
    expect(auth.signInAnonymously).toHaveBeenCalledWith({ options: { data: { display_name: 'Ana' } } })
  })

  it('rejects an invalid name without calling Supabase', async () => {
    const { client, auth } = stubClient()
    await expect(createSupabaseAuth(client).signInWithName(' a ')).resolves.toEqual({ ok: false, error: 'invalid_name' })
    expect(auth.signInAnonymously).not.toHaveBeenCalled()
  })

  it.each([
    ['anonymous_provider_disabled', 'anonymous_disabled'],
    ['over_request_rate_limit', 'rate_limited'],
    ['unexpected_failure', 'unknown'],
  ])('maps the Supabase error %s to %s', async (code, expected) => {
    const { client } = stubClient({ signInAnonymously: vi.fn().mockResolvedValue({ data: {}, error: apiError(code) }) })
    await expect(createSupabaseAuth(client).signInWithName('Ana')).resolves.toEqual({ ok: false, error: expected })
  })

  it('reports a network problem when the request cannot reach Supabase', async () => {
    const retryable = Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 })
    const returned = stubClient({ signInAnonymously: vi.fn().mockResolvedValue({ data: {}, error: retryable }) })
    await expect(createSupabaseAuth(returned.client).signInWithName('Ana')).resolves.toEqual({ ok: false, error: 'network' })

    const thrown = stubClient({ signInAnonymously: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) })
    await expect(createSupabaseAuth(thrown.client).signInWithName('Ana')).resolves.toEqual({ ok: false, error: 'network' })
  })

  it('starts the Google flow and comes back to the app', async () => {
    const { client, auth } = stubClient()
    await expect(createSupabaseAuth(client, 'https://alerta.example').signInWithGoogle()).resolves.toEqual({ ok: true })
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: 'https://alerta.example' } })
  })

  it('tells when Google is not configured in the project', async () => {
    for (const code of ['provider_disabled', 'oauth_provider_not_supported', 'validation_failed']) {
      const { client } = stubClient({ signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: apiError(code) }) })
      await expect(createSupabaseAuth(client).signInWithGoogle()).resolves.toEqual({ ok: false, error: 'google_not_configured' })
    }
  })

  it('signs out this device only', async () => {
    const { client, auth } = stubClient()
    await createSupabaseAuth(client).signOut()
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })
})

describe('updateDisplayName', () => {
  async function signedIn(profile: ProfileReply | (() => ProfileReply) = profileRow('Luna')) {
    const stub = stubClient({}, profile)
    const service = createSupabaseAuth(stub.client)
    const { users } = collect(service)
    stub.emit('SIGNED_IN', { user: { id: 'u1', is_anonymous: true, user_metadata: { display_name: 'Luna' } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))
    stub.calls.length = 0
    return { ...stub, service, users }
  }

  it('updates only the own profile row with the trimmed name and tells the listeners', async () => {
    const { service, users, calls } = await signedIn(() => ({ data: [{ id: 'u1' }], error: null }))
    await expect(service.updateDisplayName('  Luna Nueva ')).resolves.toEqual({ ok: true })
    expect(calls.find((c) => c.op === 'update.update')?.args).toEqual([{ display_name: 'Luna Nueva' }])
    expect(calls.find((c) => c.op === 'update.eq')?.args).toEqual(['id', 'u1'])
    expect(users.at(-1)).toEqual({ id: 'u1', displayName: 'Luna Nueva', account: 'name', nicknameOffered: false })
  })

  it.each([[' a '], ['x'.repeat(41)], ['   ']])('rejects the invalid name %j without calling Supabase', async (name) => {
    const { service, from, users } = await signedIn()
    from.mockClear()
    await expect(service.updateDisplayName(name)).resolves.toEqual({ ok: false, error: 'invalid_name' })
    expect(from).not.toHaveBeenCalled()
    expect(users).toHaveLength(1)
  })

  it('fails when nothing was updated, and leaves the name alone', async () => {
    const { service, users } = await signedIn(() => ({ data: [], error: null }))
    await expect(service.updateDisplayName('Otro')).resolves.toEqual({ ok: false, error: 'unknown' })
    expect(users).toHaveLength(1)
  })

  it('fails with the database error, and leaves the name alone', async () => {
    const { service, users } = await signedIn(() => ({ data: null, error: { message: 'denied' } }))
    await expect(service.updateDisplayName('Otro')).resolves.toEqual({ ok: false, error: 'unknown' })
    expect(users).toHaveLength(1)
  })

  it('reports a network problem when the request cannot be made', async () => {
    const { service, users } = await signedIn(() => Promise.reject(new TypeError('Failed to fetch')))
    await expect(service.updateDisplayName('Otro')).resolves.toEqual({ ok: false, error: 'network' })
    expect(users).toHaveLength(1)
  })

  it('needs a signed-in user', async () => {
    const { client } = stubClient()
    await expect(createSupabaseAuth(client).updateDisplayName('Otro')).resolves.toEqual({ ok: false, error: 'unknown' })
  })
})

describe('markNicknameOffered', () => {
  async function google() {
    const stub = stubClient({}, profileRow('Gabriela Gómez'))
    const service = createSupabaseAuth(stub.client)
    const { users } = collect(service)
    stub.emit('SIGNED_IN', { user: { id: 'g', app_metadata: { provider: 'google' } } })
    await vi.waitFor(() => expect(users).toHaveLength(1))
    return { ...stub, service, users }
  }

  it('records it in the account (user_metadata) and tells the listeners', async () => {
    const { service, auth, users } = await google()
    await service.markNicknameOffered()
    expect(auth.updateUser).toHaveBeenCalledWith({ data: { nickname_offered: true } })
    expect(users.at(-1)?.nicknameOffered).toBe(true)
  })

  it('does not bring the offer back this session when recording fails', async () => {
    const stub = await google()
    stub.auth.updateUser.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(stub.service.markNicknameOffered()).resolves.toBeUndefined()
    expect(stub.users.at(-1)?.nicknameOffered).toBe(true)
  })
})

describe('createAuthService', () => {
  it('is null without the project URL or anon key', () => {
    expect(createAuthService({})).toBeNull()
    expect(createAuthService({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(createAuthService({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' })).toBeNull()
  })

  it('is created when both are present', () => {
    const service = createAuthService({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_ANON_KEY: 'key' })
    expect(service).not.toBeNull()
    expect(typeof service?.signInWithName).toBe('function')
  })
})
