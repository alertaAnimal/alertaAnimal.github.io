import type { AuthUser } from './auth'
import { initialsOf } from './name'

type Props = { user: AuthUser | null; ready: boolean; onSignIn: () => void; onOpenSettings: () => void }

/**
 * Top bar: visitors get "Ingresar" and a small menu button; a signed-in user gets one button with their initials
 * and name. Both open Configuración (where "Salir" lives).
 */
export function AuthControls({ user, ready, onSignIn, onOpenSettings }: Props) {
  if (ready && user) {
    return (
      <button type="button" className="auth-user" aria-label="Configuración" aria-haspopup="dialog" onClick={onOpenSettings}>
        <span className="avatar" aria-hidden="true">
          {initialsOf(user.displayName)}
        </span>
        <span className="auth-name" title={user.displayName}>
          {user.displayName}
        </span>
      </button>
    )
  }
  return (
    <>
      {ready && (
        <button type="button" className="btn btn-primary btn-compact" onClick={onSignIn}>
          Ingresar
        </button>
      )}
      <button type="button" className="icon-button" aria-label="Configuración" aria-haspopup="dialog" onClick={onOpenSettings}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
    </>
  )
}
