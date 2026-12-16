import { useRef, useState, type FormEvent } from 'react'
import { useModal } from '../useModal'
import type { AuthService } from './auth'
import { AUTH_ERROR_MESSAGE } from './messages'
import { parseDisplayName } from './name'

type Props = {
  auth: AuthService
  /** The offer was answered (a nickname saved, or skipped). */
  onDone: () => void
}

/**
 * Offered once, right after the first Google sign-in (L20 D): a nickname instead of the Google name, for people who
 * want to stay anonymous. Skippable; the name stays editable in Configuración › Perfil.
 */
export function NicknameDialog({ auth, onDone }: Props) {
  const [nickname, setNickname] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const skip = async () => {
    if (busy) return
    setBusy(true)
    await auth.markNicknameOffered()
    onDone()
  }
  const onKeyDown = useModal(dialogRef, () => void skip(), inputRef)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const parsed = parseDisplayName(nickname)
    if (!parsed.ok) return setProblem(parsed.message)
    setProblem(null)
    setBusy(true)
    const result = await auth.updateDisplayName(parsed.name)
    if (!result.ok) {
      setProblem(AUTH_ERROR_MESSAGE[result.error])
      return setBusy(false)
    }
    await auth.markNicknameOffered()
    onDone()
  }

  return (
    <div className="auth-backdrop">
      <div ref={dialogRef} className="auth-sheet" role="dialog" aria-modal="true" aria-label="¿Querés usar un apodo?" onKeyDown={onKeyDown}>
        <div className="auth-body">
          <h2 className="settings-title">¿Querés usar un apodo?</h2>
          <p>Entraste con Google, así que tu nombre de Google se muestra a los demás en tus reportes y comentarios. Si preferís mantener el anonimato, elegí un apodo.</p>
          <p className="settings-hint">Lo podés cambiar cuando quieras en Configuración › Perfil.</p>
          <form className="auth-form" onSubmit={save} noValidate>
            <label htmlFor="nickname" className="auth-label">
              Apodo
            </label>
            <input
              id="nickname"
              ref={inputRef}
              className="auth-input"
              type="text"
              autoComplete="nickname"
              placeholder="Por ejemplo, Gata Voladora"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              aria-invalid={problem !== null}
              aria-describedby={problem ? 'nickname-error' : undefined}
            />
            {problem && (
              <p id="nickname-error" className="auth-error" role="alert">
                {problem}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar apodo'}
            </button>
          </form>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void skip()}>
            Ahora no
          </button>
        </div>
      </div>
    </div>
  )
}
