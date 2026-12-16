import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from '../supabaseClient'
import { NAME_MAX, parseDisplayName } from './name'

// App-owned boundary over Supabase Auth: the UI only talks to AuthService, tests use a fake.

export type AuthUser = { id: string; displayName: string }

export type AuthErrorCode =
  | 'invalid_name'
  | 'network'
  | 'anonymous_disabled'
  | 'google_not_configured'
  | 'rate_limited'
  | 'unknown'

export type AuthResult = { ok: true } | { ok: false; error: AuthErrorCode }

export interface AuthService {
  /** Calls `listener` with the current user (null when signed out) and on every change. Returns the stop function. */
  subscribe(listener: (user: AuthUser | null) => void): () => void
  /** Name-only account (Supabase anonymous sign-in); the name becomes the profile's display name. */
  signInWithName(name: string): Promise<AuthResult>
  /** Redirects to Google and comes back to the app. */
  signInWithGoogle(): Promise<AuthResult>
  /** Signs out this device. */
  signOut(): Promise<void>
}

export type AuthClientLike = {
  auth: Pick<SupabaseClient['auth'], 'signInAnonymously' | 'signInWithOAuth' | 'signOut' | 'onAuthStateChange'>
}

const DEFAULT_NAME = 'Rescatista'
const GOOGLE_NOT_CONFIGURED = ['provider_disabled', 'oauth_provider_not_supported', 'validation_failed']

type ErrorLike = { name?: string; code?: string; status?: number }

function classify(error: unknown, google: boolean): AuthErrorCode {
  const { name, code, status } = (error ?? {}) as ErrorLike
  if (name === 'AuthRetryableFetchError' || error instanceof TypeError) return 'network'
  if (code === 'anonymous_provider_disabled') return 'anonymous_disabled'
  if (code === 'over_request_rate_limit' || status === 429) return 'rate_limited'
  if (google && code && GOOGLE_NOT_CONFIGURED.includes(code)) return 'google_not_configured'
  return 'unknown'
}

/** Same order as the database trigger: chosen name, then Google's full_name / name, then a default. */
function displayNameOf(metadata: Record<string, unknown> | undefined): string {
  for (const field of ['display_name', 'full_name', 'name']) {
    const value = metadata?.[field]
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, NAME_MAX)
  }
  return DEFAULT_NAME
}

export function createSupabaseAuth(client: AuthClientLike, redirectTo?: string): AuthService {
  const attempt = async (run: () => Promise<{ error: unknown }>, google: boolean): Promise<AuthResult> => {
    try {
      const { error } = await run()
      return error ? { ok: false, error: classify(error, google) } : { ok: true }
    } catch (error) {
      return { ok: false, error: classify(error, google) }
    }
  }

  return {
    subscribe(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        listener(session ? { id: session.user.id, displayName: displayNameOf(session.user.user_metadata) } : null)
      })
      return () => data.subscription.unsubscribe()
    },

    async signInWithName(name) {
      const parsed = parseDisplayName(name)
      if (!parsed.ok) return { ok: false, error: 'invalid_name' }
      return attempt(() => client.auth.signInAnonymously({ options: { data: { display_name: parsed.name } } }), false)
    },

    signInWithGoogle() {
      return attempt(
        () => client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo ?? window.location.origin } }),
        true,
      )
    },

    async signOut() {
      await client.auth.signOut({ scope: 'local' })
    },
  }
}

/** A Supabase-backed auth service, or null when the project URL or anon key is missing. */
export function createAuthService(env: Record<string, string | undefined>): AuthService | null {
  const client = getSupabaseClient(env)
  return client ? createSupabaseAuth(client) : null
}
