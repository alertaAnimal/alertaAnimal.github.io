import { useRef, useState, type KeyboardEvent } from 'react'
import type { AuthService, AuthUser } from '../auth/auth'
import type { Sighting } from '../sightings/source'
import { useModal } from '../useModal'
import { AboutSection } from './AboutSection'
import { HistorySection } from './HistorySection'
import type { HistorySource } from './historySource'
import { ProfileSection } from './ProfileSection'

type Props = {
  /** The signed-in user, or null: visitors only get "Sobre la app" plus an invitation to sign in. */
  user: AuthUser | null
  auth: AuthService | null
  /** Null when Supabase is not configured. */
  history: HistorySource | null
  onClose: () => void
  /** Opens the sign-in sheet (the settings close). */
  onSignIn: () => void
  /** The user tapped one of their own open sightings (the settings close and the app shows it). */
  onOpenSighting: (sighting: Sighting) => void
}

const TABS = [
  { id: 'profile', label: 'Perfil' },
  { id: 'history', label: 'Historial' },
  { id: 'about', label: 'Sobre la app' },
] as const

type TabId = (typeof TABS)[number]['id']

function SignInInvitation({ text, onSignIn }: { text: string; onSignIn: () => void }) {
  return (
    <div className="settings-block">
      <p>{text}</p>
      <button type="button" className="btn btn-primary" onClick={onSignIn}>
        Ingresar
      </button>
    </div>
  )
}

/** "Configuración": a bottom sheet on phones and a centered card on desktop, with Perfil, Historial and Sobre la app. */
export function SettingsDialog({ user, auth, history, onClose, onSignIn, onOpenSighting }: Props) {
  const [tab, setTab] = useState<TabId>('profile')
  const dialogRef = useRef<HTMLDivElement>(null)
  const firstTab = useRef<HTMLButtonElement>(null)
  const onKeyDown = useModal(dialogRef, onClose, firstTab)

  // Arrow keys move between the tabs (roving tabindex), as the tabs pattern asks.
  const onTabKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = TABS[(index + step + TABS.length) % TABS.length].id
    setTab(next)
    document.getElementById(`settings-tab-${next}`)?.focus()
  }

  return (
    <div
      className="auth-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div ref={dialogRef} className="settings-sheet" role="dialog" aria-modal="true" aria-label="Configuración" onKeyDown={onKeyDown}>
        <div className="settings-header">
          <h2 className="settings-title">Configuración</h2>
          <button type="button" className="icon-button" aria-label="Cerrar configuración" onClick={onClose}>
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="Secciones">
          {TABS.map(({ id, label }, index) => (
            <button
              key={id}
              ref={index === 0 ? firstTab : undefined}
              type="button"
              role="tab"
              id={`settings-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`settings-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className="settings-tab"
              onClick={() => setTab(id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="settings-panel" role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`}>
          {tab === 'profile' &&
            (user ? <ProfileSection user={user} auth={auth} onSignedOut={onClose} /> : <SignInInvitation text="Ingresá para ver y cambiar tu perfil." onSignIn={onSignIn} />)}
          {tab === 'history' &&
            (user ? (
              <HistorySection user={user} history={history} onOpenSighting={onOpenSighting} />
            ) : (
              <SignInInvitation text="Ingresá para ver tus avistamientos y comentarios." onSignIn={onSignIn} />
            ))}
          {tab === 'about' && <AboutSection />}
        </div>
      </div>
    </div>
  )
}
