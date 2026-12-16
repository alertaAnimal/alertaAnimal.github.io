import { formatAge, formatDistance, type ListRow } from './geo'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'
import type { Sighting } from './source'

type Props = { rows: ListRow[]; now: number; onSelect: (sighting: Sighting) => void }

export function SightingList({ rows, now, onSelect }: Props) {
  if (rows.length === 0) return <p className="empty">Todavía no hay avistamientos en esta zona.</p>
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
