import type { AuthUser } from './auth'
import { initialsOf } from './name'

type Props = { user: AuthUser | null; ready: boolean; onSignIn: () => void; onSignOut: () => void }

/** Top bar: "Ingresar" for visitors; initials, name and "Salir" once signed in. */
export function AuthControls({ user, ready, onSignIn, onSignOut }: Props) {
  if (!ready) return null
  if (!user) {
    return (
      <button type="button" className="btn btn-primary btn-compact" onClick={onSignIn}>
        Ingresar
      </button>
    )
  }
  return (
    <div className="auth-user">
      <span className="avatar" aria-hidden="true">
        {initialsOf(user.displayName)}
      </span>
      <span className="auth-name" title={user.displayName}>
        {user.displayName}
      </span>
      <button type="button" className="btn btn-quiet btn-compact" onClick={onSignOut}>
        Salir
      </button>
    </div>
  )
}
