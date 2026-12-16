import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { bounded, REQUEST_TIMEOUT_MS } from '../sightings/supabaseActions'
import { getSupabaseClient } from '../supabaseClient'
import { NAME_MAX, parseDisplayName } from './name'

// App-owned boundary over Supabase Auth: the UI only talks to AuthService, tests use a fake.

/** How the account was made: only a name (Supabase anonymous sign-in) or with Google. */
export type AccountKind = 'name' | 'google'

export type AuthUser = {
  id: string
  /** The name in `profiles.display_name`: it is what everyone else sees, so renames show up here. */
  displayName: string
  account: AccountKind
  /** The Google nickname offer was already answered (saved or skipped). Only Google accounts are ever offered one. */
  nicknameOffered: boolean
}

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
  /** Changes the signed-in user's public name (`profiles.display_name`, 2 to 40 characters) and tells the listeners. */
  updateDisplayName(name: string): Promise<AuthResult>
  /** Records that the Google nickname offer was answered, so it is not shown again. Never fails: at worst it is offered again later. */
  markNicknameOffered(): Promise<void>
}

export type AuthClientLike = {
  auth: Pick<SupabaseClient['auth'], 'signInAnonymously' | 'signInWithOAuth' | 'signOut' | 'onAuthStateChange' | 'updateUser'>
  from: SupabaseClient['from']
}

/** Reading the profile name must not hold the app on a blank top bar for long: after this, the name in the session is used. */
export const PROFILE_TIMEOUT_MS = 8_000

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

type SessionUser = {
  id: string
  user_metadata?: Record<string, unknown>
  app_metadata?: Record<string, unknown>
  is_anonymous?: boolean
}

/** What the session alone says about the user; the name is replaced by the one in `profiles` when it can be read. */
function userFromSession(user: SessionUser): AuthUser {
  const google = user.is_anonymous !== true && user.app_metadata?.provider === 'google'
  return {
    id: user.id,
    displayName: displayNameOf(user.user_metadata),
    account: google ? 'google' : 'name',
    nicknameOffered: user.user_metadata?.nickname_offered === true,
  }
}

const profileSchema = z.object({ display_name: z.string().min(1) })

/** Network and timeout failures throw; a database answer that says no is "unknown". */
const isTransport = (error: unknown) => error instanceof TypeError || (error instanceof Error && error.message === 'request timed out')

export function createSupabaseAuth(client: AuthClientLike, redirectTo?: string): AuthService {
  const attempt = async (run: () => Promise<{ error: unknown }>, google: boolean): Promise<AuthResult> => {
    try {
      const { error } = await run()
      return error ? { ok: false, error: classify(error, google) } : { ok: true }
    } catch (error) {
      return { ok: false, error: classify(error, google) }
    }
  }

  // The user as last reported, and who is listening: a rename or the nickname flag is told to every listener.
  let current: AuthUser | null = null
  const listeners = new Set<(user: AuthUser | null) => void>()
  const publishChange = (user: AuthUser) => {
    current = user
    listeners.forEach((listener) => listener(user))
  }

  /** The public name in `profiles`, or null when it cannot be read (offline, slow, no row). */
  async function profileName(userId: string): Promise<string | null> {
    try {
      const { data, error } = await bounded(PROFILE_TIMEOUT_MS, (signal) =>
        client.from('profiles').select('display_name').eq('id', userId).abortSignal(signal).maybeSingle(),
      )
      const profile = profileSchema.safeParse(data)
      return error || !profile.success ? null : profile.data.display_name
    } catch {
      return null
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      let latest = 0 // a newer session event makes an older, slower profile lookup obsolete
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const mine = ++latest
        if (!session) {
          current = null
          return listener(null)
        }
        const fromSession = userFromSession(session.user)
        // supabase-js holds its internal lock while this callback runs: other Supabase calls wait until it returns.
        setTimeout(() => {
          void profileName(session.user.id).then((name) => {
            if (mine !== latest) return
            current = { ...fromSession, displayName: name ?? fromSession.displayName }
            listener(current)
          })
        }, 0)
      })
      return () => {
        latest = Infinity
        listeners.delete(listener)
        data.subscription.unsubscribe()
      }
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

    async updateDisplayName(name) {
      const parsed = parseDisplayName(name)
      if (!parsed.ok) return { ok: false, error: 'invalid_name' }
      const user = current
      if (!user) return { ok: false, error: 'unknown' }
      try {
        const { data, error } = await bounded(REQUEST_TIMEOUT_MS, (signal) =>
          client.from('profiles').update({ display_name: parsed.name }).eq('id', user.id).select('id').abortSignal(signal),
        )
        // RLS hides rows that are not yours: "nothing updated" means the name did not change.
        if (error || !Array.isArray(data) || data.length === 0) return { ok: false, error: 'unknown' }
      } catch (error) {
        return { ok: false, error: isTransport(error) ? 'network' : 'unknown' }
      }
      if (current?.id === user.id) publishChange({ ...current, displayName: parsed.name })
      return { ok: true }
    },

    async markNicknameOffered() {
      try {
        await client.auth.updateUser({ data: { nickname_offered: true } })
      } catch {
        // Offered again on a later visit at worst; not worth bothering the user.
      }
      if (current) publishChange({ ...current, nicknameOffered: true })
    },
  }
}

/** A Supabase-backed auth service, or null when the project URL or anon key is missing. */
export function createAuthService(env: Record<string, string | undefined>): AuthService | null {
  const client = getSupabaseClient(env)
  return client ? createSupabaseAuth(client) : null
}
