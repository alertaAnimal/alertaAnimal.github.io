import type { ChangeEvent } from 'react'
import { MAX_PHOTOS } from './photos'
import type { PhotoDraft } from './usePhotoDrafts'

type Props = {
  items: PhotoDraft[]
  messages: string[]
  onAdd: (files: File[]) => void
  onRemove: (id: string) => void
}

/** Photos: thumbnails of what will be uploaded, plus "Cámara" (opens the camera on phones) and "Galería". */
export function PhotoPicker({ items, messages, onAdd, onRemove }: Props) {
  const full = items.length >= MAX_PHOTOS
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])]
    event.target.value = '' // so choosing the same photo again still fires a change
    if (files.length > 0) onAdd(files)
  }

  return (
    <section className="report-section" aria-labelledby="report-photos">
      <h3 id="report-photos" className="report-label">
        Fotos{' '}
        <span className="report-count">
          {items.length}/{MAX_PHOTOS}
        </span>
      </h3>
      <ul className="photo-grid">
        {items.map((item, index) => (
          <li key={item.id} className="photo-thumb">
            {item.url ? <img src={item.url} alt={`Foto ${index + 1}`} /> : <span className="photo-wait">Preparando…</span>}
            <button type="button" className="photo-remove" aria-label={`Quitar foto ${index + 1}`} onClick={() => onRemove(item.id)}>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        ))}
        <li>
          <label className="photo-add photo-add-camera">
            <input className="visually-hidden" type="file" accept="image/*" capture="environment" disabled={full} onChange={pick} />
            Cámara
          </label>
        </li>
        <li>
          <label className="photo-add photo-add-gallery">
            <input className="visually-hidden" type="file" accept="image/*" multiple disabled={full} onChange={pick} />
            Galería
          </label>
        </li>
      </ul>
      {messages.length > 0 && (
        <div className="report-problems" role="status">
          {messages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}
    </section>
  )
}
