import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { AuthResult, AuthService } from './auth'
import { AUTH_ERROR_MESSAGE } from './messages'
import { parseDisplayName } from './name'

type Props = { auth: AuthService | null; onClose: () => void }
type Problem = { message: string; field: 'name' | 'form' }

const FOCUSABLE = 'input, button:not(:disabled)'

/** Sign-in sheet (design brief 04): a bottom sheet on phones, a centered card on desktop. */
export function SignInDialog({ auth, onClose }: Props) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Move the focus in on open and give it back to whatever opened the dialog on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    ;(inputRef.current ?? dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE))?.focus()
    return () => opener?.focus()
  }, [])

  const finish = (result: AuthResult) => {
    if (result.ok) return onClose()
    setProblem({ message: AUTH_ERROR_MESSAGE[result.error], field: 'form' })
    setBusy(false)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!auth || busy) return
    const parsed = parseDisplayName(name)
    if (!parsed.ok) return setProblem({ message: parsed.message, field: 'name' })
    setProblem(null)
    setBusy(true)
    finish(await auth.signInWithName(parsed.name))
  }

  const google = async () => {
    if (!auth || busy) return
    setProblem(null)
    setBusy(true)
    // On success the browser leaves for Google, so the dialog stays as it is.
    const result = await auth.signInWithGoogle()
    if (!result.ok) finish(result)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onClose()
    if (event.key !== 'Tab') return
    // Keep Tab inside the dialog.
    const items = [...(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <div
      className="auth-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div ref={dialogRef} className="auth-sheet" role="dialog" aria-modal="true" aria-label="Ingresar" onKeyDown={onKeyDown}>
        <div className="auth-hero">
          <span className="auth-logo" aria-hidden="true">
            A
          </span>
          <h2 className="auth-title">AlertaAnimal</h2>
          <p className="auth-tagline">Reportá animales perdidos en tu barrio y ayudá a que vuelvan a casa.</p>
        </div>

        <div className="auth-body">
          {auth ? (
            <>
              <form className="auth-form" onSubmit={submit} noValidate>
                <label htmlFor="auth-name" className="auth-label">
                  ¿Cómo te llamamos?
                </label>
                <input
                  id="auth-name"
                  ref={inputRef}
                  className="auth-input"
                  type="text"
                  autoComplete="nickname"
                  placeholder="Tu nombre o apodo"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  aria-invalid={problem?.field === 'name'}
                  aria-describedby={problem ? 'auth-error' : undefined}
                />
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Entrando…' : 'Entrar'}
                </button>
              </form>
              {problem && (
                <p id="auth-error" className="auth-error" role="alert">
                  {problem.message}
                </p>
              )}
              <p className="auth-divider" aria-hidden="true">
                <span>o</span>
              </p>
              <button type="button" className="btn btn-outline" onClick={google} disabled={busy}>
                <span className="auth-google-mark" aria-hidden="true">
                  G
                </span>
                Continuar con Google
              </button>
            </>
          ) : (
            <p className="notice" role="status">
              Datos no configurados: faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Todavía no se puede ingresar.
            </p>
          )}
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Mirar el mapa sin cuenta
          </button>
          <p className="auth-privacy">Solo mostramos tu nombre. Tu ubicación exacta se usa para el reporte, nunca se comparte en vivo.</p>
        </div>
      </div>
    </div>
  )
}
