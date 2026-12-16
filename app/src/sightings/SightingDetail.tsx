import { formatAge } from './geo'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'
import type { Sighting } from './source'

type Props = { sighting: Sighting; now: number; onClose: () => void }

/** Bottom sheet on phones, floating card on desktop (see .detail in index.css). */
export function SightingDetail({ sighting, now, onClose }: Props) {
  return (
    <section className="detail" role="dialog" aria-label="Detalle del avistamiento">
      <button type="button" className="icon-button detail-close" aria-label="Cerrar" onClick={onClose}>
        <span aria-hidden="true">×</span>
      </button>
      <h2 className="detail-title">{SPECIES_LABEL[sighting.species]}</h2>
      <p>
        <span className={`tag tag-${sighting.status}`}>{STATUS_LABEL[sighting.status]}</span>
      </p>
      <p className="detail-description">{sighting.description}</p>
      {sighting.address && <p className="detail-meta">{sighting.address}</p>}
      <p className="detail-meta">{formatAge(sighting.created_at, now)}</p>
    </section>
  )
}
