import { useState, type CSSProperties } from 'react'
import { CommentSection } from '../comments/CommentSection'
import type { CommentsSource } from '../comments/source'
import { useKeyboardInset } from '../useKeyboardInset'
import type { SightingsActions } from './actions'
import { formatAge } from './geo'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'
import { directionsUrl, shareSighting } from './share'
import type { Sighting } from './source'
import { usePhotos } from './usePhotos'

type Props = {
  sighting: Sighting
  now: number
  onClose: () => void
  /** Null when Supabase is not configured: the detail then shows no photos and no author actions. */
  actions: SightingsActions | null
  /** The signed-in user, if any: the author sees "Cerrar avistamiento". */
  currentUserId: string | null
  /** The author closed the sighting (it is no longer open). */
  onSightingClosed: (sighting: Sighting) => void
  /** Null (or missing) when Supabase is not configured: the detail then shows no comment thread. */
  comments?: CommentsSource | null
  /** Opens the sign-in sheet (a signed-out visitor asked to comment). */
  onSignIn?: () => void
}

type Closing = 'idle' | 'confirm' | 'busy' | 'failed'

/** Bottom sheet on phones, floating card on desktop (see .detail in index.css). */
export function SightingDetail({ sighting, now, onClose, actions, currentUserId, onSightingClosed, comments = null, onSignIn }: Props) {
  const { photos, error: photosFailed } = usePhotos(actions, sighting.id)
  // Tied to the sighting it was started on: opening another one starts from 'idle'.
  const [closingState, setClosing] = useState<{ id: string; value: Closing }>({ id: sighting.id, value: 'idle' })
  const closing: Closing = closingState.id === sighting.id ? closingState.value : 'idle'
  // Full height on phones so the thread has room; tied to the sighting like the closing state.
  const [expandedState, setExpanded] = useState<{ id: string; value: boolean }>({ id: sighting.id, value: false })
  const expanded = expandedState.id === sighting.id && expandedState.value
  const keyboardInset = useKeyboardInset()
  const isAuthor = actions !== null && currentUserId !== null && currentUserId === sighting.author_id

  const confirmClose = async () => {
    if (!actions) return
    setClosing({ id: sighting.id, value: 'busy' })
    try {
      await actions.closeSighting(sighting.id)
      onSightingClosed(sighting)
    } catch {
      setClosing({ id: sighting.id, value: 'failed' })
    }
  }

  const share = () =>
    shareSighting(sighting, {
      origin: window.location.origin,
      share: typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined,
      open: (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
    })

  return (
    <section
      className={expanded ? 'detail detail-expanded' : 'detail'}
      role="dialog"
      aria-label="Detalle del avistamiento"
      style={{ '--keyboard-inset': `${keyboardInset}px` } as CSSProperties}
    >
      <div className="detail-bar">
        {comments && (
          <button
            type="button"
            className="icon-button detail-expand"
            aria-label={expanded ? 'Contraer detalle' : 'Expandir detalle'}
            aria-expanded={expanded}
            onClick={() => setExpanded({ id: sighting.id, value: !expanded })}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d={expanded ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'} />
            </svg>
          </button>
        )}
        <button type="button" className="icon-button detail-close" aria-label="Cerrar" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div className="detail-info">
        <h2 className="detail-title">{SPECIES_LABEL[sighting.species]}</h2>
        <p>
          <span className={`tag tag-${sighting.status}`}>{STATUS_LABEL[sighting.status]}</span>
        </p>
        {photos.length > 0 && (
          <ul className="detail-photos">
            {photos.map((photo, index) => (
              <li key={photo.id}>
                <a href={photo.url} target="_blank" rel="noreferrer">
                  <img src={photo.url} alt={`Foto ${index + 1} del avistamiento`} loading="lazy" />
                </a>
              </li>
            ))}
          </ul>
        )}
        {photosFailed && <p className="detail-meta">No pudimos cargar las fotos.</p>}
        <p className="detail-description">{sighting.description}</p>
        {sighting.address && <p className="detail-meta">{sighting.address}</p>}
        <p className="detail-meta">{formatAge(sighting.created_at, now)}</p>

        <div className="detail-close-actions">
          <button type="button" className="btn btn-outline btn-compact" onClick={() => void share()}>
            Compartir
          </button>
          <a
            className="btn btn-outline btn-compact"
            style={{ textDecoration: 'none' }}
            href={directionsUrl(sighting)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Cómo llegar
          </a>
        </div>

        {isAuthor && closing === 'idle' && (
          <button type="button" className="btn btn-outline" onClick={() => setClosing({ id: sighting.id, value: 'confirm' })}>
            Cerrar avistamiento
          </button>
        )}
        {isAuthor && closing !== 'idle' && (
          <div className="detail-close-confirm">
            <p>¿Cerrar este avistamiento? Va a salir del mapa para todos.</p>
            {closing === 'failed' && (
              <p className="auth-error" role="alert">
                No pudimos cerrar el avistamiento. Probá de nuevo.
              </p>
            )}
            <div className="detail-close-actions">
              <button type="button" className="btn btn-primary" disabled={closing === 'busy'} onClick={() => void confirmClose()}>
                {closing === 'busy' ? 'Cerrando…' : 'Sí, cerrar'}
              </button>
              <button type="button" className="btn btn-quiet" disabled={closing === 'busy'} onClick={() => setClosing({ id: sighting.id, value: 'idle' })}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
      {comments && (
        <CommentSection key={sighting.id} source={comments} sightingId={sighting.id} currentUserId={currentUserId} onSignIn={onSignIn ?? (() => {})} now={now} />
      )}
    </section>
  )
}
