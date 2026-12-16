import { useEffect, useState } from 'react'
import type { AuthService, AuthUser } from './auth'

/** The signed-in user. `ready` turns true once the saved session (if any) has been read. */
export function useAuth(auth: AuthService | null): { user: AuthUser | null; ready: boolean } {
  const [state, setState] = useState<{ user: AuthUser | null; ready: boolean }>({ user: null, ready: false })

  useEffect(() => (auth ? auth.subscribe((user) => setState({ user, ready: true })) : undefined), [auth])

  return auth ? state : { user: null, ready: true }
}
