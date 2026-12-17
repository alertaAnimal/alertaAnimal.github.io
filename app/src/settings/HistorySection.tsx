import type { ReactNode } from 'react'
import type { AuthUser } from '../auth/auth'
import { SPECIES_LABEL, STATUS_LABEL } from '../sightings/labels'
import type { Sighting } from '../sightings/source'
import { HISTORY_LIMIT, commentEntries, sightingEntries, type CommentEntry, type SightingEntry } from './history'
import type { HistorySource } from './historySource'
import { useHistory } from './useHistory'

type Props = {
  user: AuthUser
  history: HistorySource | null
  onOpenSighting: (sighting: Sighting) => void
}

/** Wraps an entry: a button when there is something to open, plain text otherwise. */
function Entry({ open, onOpen, children }: { open: Sighting | null; onOpen: (sighting: Sighting) => void; children: ReactNode }) {
  return (
    <li>
      {open ? (
        <button type="button" className="history-item" onClick={() => onOpen(open)}>
          {children}
        </button>
      ) : (
        <div className="history-item history-item-static">{children}</div>
      )}
    </li>
  )
}

function SightingRow({ entry, onOpen }: { entry: SightingEntry; onOpen: (sighting: Sighting) => void }) {
  const { sighting } = entry
  return (
    <Entry open={entry.closed ? null : sighting} onOpen={onOpen}>
      <strong className="history-title">{entry.place}</strong>
      <span className="history-meta">
        <span className={`tag tag-${sighting.status}`}>{STATUS_LABEL[sighting.status]}</span>
        <span>{SPECIES_LABEL[sighting.species]}</span>
        <span>{entry.date}</span>
        {entry.closed && <span>Cerrado</span>}
      </span>
    </Entry>
  )
}

function CommentRow({ entry, onOpen }: { entry: CommentEntry; onOpen: (sighting: Sighting) => void }) {
  return (
    <Entry open={entry.openable} onOpen={onOpen}>
      <strong className={entry.deleted ? 'history-title history-deleted' : 'history-title'}>{entry.text}</strong>
      <span className="history-meta">
        <span>{entry.sightingLabel}</span>
        <span>{entry.date}</span>
      </span>
    </Entry>
  )
}

/** "Historial": the user's own sightings and comments (nothing else is tracked). */
export function HistorySection({ user, history, onOpenSighting }: Props) {
  const { state, retry } = useHistory(history, user.id)

  if (!history) return <p className="empty">El historial no está disponible: faltan los datos de conexión.</p>
  if (state.status === 'loading') return <p role="status">Cargando…</p>
  if (state.status === 'error') {
    return (
      <div className="settings-block">
        <p className="auth-error" role="alert">
          No pudimos cargar tu historial.
        </p>
        <button type="button" className="btn btn-outline" onClick={retry}>
          Reintentar
        </button>
      </div>
    )
  }

  const sightings = sightingEntries(state.sightings)
  const comments = commentEntries(state.comments)
  return (
    <div className="settings-block">
      <section className="settings-block" aria-label="Tus avistamientos">
        <h3 className="settings-subtitle">Tus avistamientos</h3>
        {sightings.length === 0 ? (
          <p className="empty">Todavía no reportaste avistamientos.</p>
        ) : (
          <ul className="history-list">
            {sightings.map((entry) => (
              <SightingRow key={entry.sighting.id} entry={entry} onOpen={onOpenSighting} />
            ))}
          </ul>
        )}
        {state.sightings.length >= HISTORY_LIMIT && <p className="empty">Mostramos los últimos {HISTORY_LIMIT}.</p>}
      </section>
      <section className="settings-block" aria-label="Tus comentarios">
        <h3 className="settings-subtitle">Tus comentarios</h3>
        {comments.length === 0 ? (
          <p className="empty">Todavía no comentaste.</p>
        ) : (
          <ul className="history-list">
            {comments.map((entry) => (
              <CommentRow key={entry.id} entry={entry} onOpen={onOpenSighting} />
            ))}
          </ul>
        )}
        {state.comments.length >= HISTORY_LIMIT && <p className="empty">Mostramos los últimos {HISTORY_LIMIT}.</p>}
      </section>
    </div>
  )
}
