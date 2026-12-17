import { formatAge, formatDistance, type ListRow } from './geo'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'
import type { Sighting } from './source'

type Props = {
  rows: ListRow[]
  now: number
  onSelect: (sighting: Sighting) => void
  /** Whether the user's position is known: "Cerca tuyo" needs it (S12). */
  located: boolean
  /** Asks the browser for the user's position. */
  onLocate: () => void
}

export function SightingList({ rows, now, onSelect, located, onLocate }: Props) {
  if (!located) {
    return (
      <div className="locate-prompt">
        <p className="empty">Activá tu ubicación para ver los avistamientos cerca tuyo</p>
        <button type="button" className="btn btn-primary" onClick={onLocate}>
          Activar ubicación
        </button>
      </div>
    )
  }
  if (rows.length === 0) return <p className="empty">No hay avistamientos a menos de 2 km de tu ubicación.</p>
  return (
    <ul className="sighting-list">
      {rows.map(({ sighting, distance }) => (
        <li key={sighting.id}>
          <button type="button" className="sighting-card" onClick={() => onSelect(sighting)}>
            <strong className="sighting-title">{sighting.description}</strong>
            <span className="sighting-meta">
              <span className={`tag tag-${sighting.status}`}>{STATUS_LABEL[sighting.status]}</span>
              <span>{SPECIES_LABEL[sighting.species]}</span>
              {distance !== null && <span>{formatDistance(distance)}</span>}
              <span>{formatAge(sighting.created_at, now)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
