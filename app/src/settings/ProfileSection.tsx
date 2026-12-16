import { useState, type FormEvent } from 'react'
import type { AuthService, AuthUser } from '../auth/auth'
import { AUTH_ERROR_MESSAGE } from '../auth/messages'
import { parseDisplayName } from '../auth/name'

type Props = {
  user: AuthUser
  auth: AuthService | null
  /** After signing out the dialog has nothing left to show. */
  onSignedOut: () => void
}

type Feedback = { kind: 'ok' | 'error'; text: string }

const ACCOUNT_LABEL = { name: 'Solo nombre', google: 'Google' } as const

/** "Perfil": the public name (editable), the account type and "Salir". */
export function ProfileSection({ user, auth, onSignedOut }: Props) {
  const [name, setName] = useState(user.displayName)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!auth || busy) return
    const parsed = parseDisplayName(name)
    if (!parsed.ok) return setFeedback({ kind: 'error', text: parsed.message })
    setFeedback(null)
    setBusy(true)
    const result = await auth.updateDisplayName(parsed.name)
    setBusy(false)
    setFeedback(result.ok ? { kind: 'ok', text: 'Nombre actualizado.' } : { kind: 'error', text: AUTH_ERROR_MESSAGE[result.error] })
  }

  const signOut = async () => {
    await auth?.signOut()
    onSignedOut()
  }

  return (
    <div className="settings-block">
      <form className="auth-form" onSubmit={save} noValidate>
        <label htmlFor="profile-name" className="auth-label">
          Nombre visible
        </label>
        <input
          id="profile-name"
          className="auth-input"
          type="text"
          autoComplete="nickname"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={feedback?.kind === 'error'}
          aria-describedby={feedback ? 'profile-feedback' : undefined}
        />
        <p className="settings-hint">Es el nombre que ven los demás en tus reportes y comentarios (de 2 a 40 caracteres).</p>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
      {feedback && (
        <p id="profile-feedback" className={feedback.kind === 'error' ? 'auth-error' : 'settings-ok'} role={feedback.kind === 'error' ? 'alert' : 'status'}>
          {feedback.text}
        </p>
      )}

      <dl className="settings-facts">
        <dt>Tipo de cuenta</dt>
        <dd>{ACCOUNT_LABEL[user.account]}</dd>
      </dl>
      <p className="settings-hint">
        {user.account === 'google'
          ? 'Si preferís mantener el anonimato, usá un apodo en lugar de tu nombre de Google.'
          : 'Esta cuenta vive en este dispositivo: si salís o borrás los datos del navegador, no vas a poder recuperarla.'}
      </p>

      <button type="button" className="btn btn-outline" onClick={() => void signOut()}>
        Salir
      </button>
    </div>
  )
}
