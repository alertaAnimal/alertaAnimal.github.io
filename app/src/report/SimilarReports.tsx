import { useEffect, useRef, useState } from 'react'
import type { SightingPhoto } from '../sightings/actions'
import { formatAge, formatDistance } from '../sightings/geo'
import { SPECIES_LABEL, STATUS_LABEL } from '../sightings/labels'
import type { Sighting } from '../sightings/source'
import type { SimilarSighting } from './similar'
import './SimilarReports.css'

type Props = {
  items: SimilarSighting[]
  /** Ids the user already said are another animal. */
  answered: string[]
  now: number
  listPhotos: (sightingId: string) => Promise<SightingPhoto[]>
  onOther: (id: string) => void
  onSame: (sighting: Sighting) => void
  onBack: () => void
}

function Card({ item, answered, now, listPhotos, onOther, onSame }: Omit<Props, 'items' | 'answered' | 'onBack'> & { item: SimilarSighting; answered: boolean }) {
  const { sighting, distance } = item
  const [photo, setPhoto] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    // The photo is a courtesy: without it the card still asks the question.
    listPhotos(sighting.id).then(
      (photos) => active && setPhoto(photos[0]?.url ?? null),
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [listPhotos, sighting.id])

  const label = `${SPECIES_LABEL[sighting.species]} · ${STATUS_LABEL[sighting.status]}`
  return (
    <li className="similar-card">
      {photo && <img className="similar-photo" src={photo} alt={`Foto de tu reporte anterior: ${label}`} />}
      <div className="similar-text">
        <p className="location-title">{label}</p>
        <p className="similar-meta">
          <span>{formatAge(sighting.created_at, now)}</span> · <span>a {formatDistance(distance)}</span>
        </p>
        {sighting.address && <p className="similar-meta">{sighting.address}</p>}
      </div>
      {answered ? (
        <p className="similar-meta" role="status">
          ✓ Confirmaste que es otro animal.
        </p>
      ) : (
        <div className="similar-answer">
          <button type="button" className="btn btn-outline" onClick={() => onOther(sighting.id)}>
            Es otro animal
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => onSame(sighting)}>
            Es el mismo → ver ese reporte
          </button>
        </div>
      )}
    </li>
  )
}

/** Before publishing: the user's own open reports that look like this one, each to be confirmed as another animal (or opened). */
export function SimilarReports({ items, answered, now, listPhotos, onOther, onSame, onBack }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <section className="report-section" aria-labelledby="report-similar-title">
      <h3 id="report-similar-title" ref={heading} tabIndex={-1} className="report-label">
        Ya tenés reportes parecidos
      </h3>
      <p className="similar-meta">
        {items.length === 1 ? 'Un reporte tuyo abierto se parece a este.' : `${items.length} reportes tuyos abiertos se parecen a este.`} Confirmá si es otro animal para publicar. Si es el mismo,
        vemos ese reporte y descartamos este borrador.
      </p>
      <ul className="similar-list">
        {items.map((item) => (
          <Card key={item.sighting.id} item={item} answered={answered.includes(item.sighting.id)} now={now} listPhotos={listPhotos} onOther={onOther} onSame={onSame} />
        ))}
      </ul>
      <div className="report-retry-actions">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          Volver al formulario
        </button>
      </div>
    </section>
  )
}
