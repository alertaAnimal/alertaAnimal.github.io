import { describe, expect, it, vi } from 'vitest'
import { createAuthService, createSupabaseAuth, type AuthClientLike } from './auth'
import type { AuthUser } from './auth'

type Session = { user: { id: string; user_metadata?: Record<string, unknown> } } | null
type StateListener = (event: string, session: Session) => void

function stubClient(overrides: Partial<Record<'signInAnonymously' | 'signInWithOAuth' | 'signOut', unknown>> = {}) {
  let listener: StateListener = () => {}
  const unsubscribe = vi.fn()
  const auth = {
    signInAnonymously: vi.fn().mockResolvedValue({ data: {}, error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ data: {}, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    onAuthStateChange: vi.fn((cb: StateListener) => {
      listener = cb
      return { data: { subscription: { unsubscribe } } }
    }),
    ...overrides,
  }
  return { client: { auth } as unknown as AuthClientLike, auth, unsubscribe, emit: (event: string, session: Session) => listener(event, session) }
}

const apiError = (code: string, status = 400) => Object.assign(new Error(code), { name: 'AuthApiError', code, status })

describe('createSupabaseAuth', () => {
  it('reports the user from the session, with the chosen name', () => {
    const { client, emit } = stubClient()
    const users: (AuthUser | null)[] = []
    createSupabaseAuth(client).subscribe((user) => users.push(user))

    emit('INITIAL_SESSION', null)
    emit('SIGNED_IN', { user: { id: 'u1', user_metadata: { display_name: 'Ana' } } })
    emit('SIGNED_OUT', null)

    expect(users).toEqual([null, { id: 'u1', displayName: 'Ana' }, null])
  })

  it('falls back to the Google name, then to Rescatista', () => {
    const { client, emit } = stubClient()
    const users: (AuthUser | null)[] = []
    createSupabaseAuth(client).subscribe((user) => users.push(user))

    emit('SIGNED_IN', { user: { id: 'u2', user_metadata: { full_name: 'Gabi Gómez', name: 'Otro' } } })
    emit('SIGNED_IN', { user: { id: 'u3', user_metadata: { name: 'Nico' } } })
    emit('SIGNED_IN', { user: { id: 'u4', user_metadata: { display_name: '   ' } } })
    emit('SIGNED_IN', { user: { id: 'u5' } })

    expect(users.map((u) => u?.displayName)).toEqual(['Gabi Gómez', 'Nico', 'Rescatista', 'Rescatista'])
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
