import { useId, useState } from 'react'
import { STATUS_COLOR } from '../map/layers'
import { SPECIES_ICON_PATH } from '../map/speciesIcons'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'
import type { Species, Status } from './source'

const STATUSES: Status[] = ['injured', 'lost', 'with_me', 'rescued']
const SPECIES: Species[] = ['dog', 'cat', 'other']

/** Map legend: a small "Referencias" button that opens the pin colors (status) and glyphs (species). Closed by default so it never covers the map. */
export function Legend() {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  return (
    <div
      className="map-legend"
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      <button type="button" className="map-legend-button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((value) => !value)}>
        Referencias
      </button>
      {open && (
        <div id={panelId} className="map-legend-panel" role="group" aria-label="Referencias del mapa">
          <h3 className="map-legend-title">Estado</h3>
          <ul className="map-legend-list" aria-label="Estado">
            {STATUSES.map((status) => (
              <li key={status}>
                <span className="legend-swatch" style={{ backgroundColor: STATUS_COLOR[status] }} aria-hidden="true" />
                <span>{STATUS_LABEL[status]}</span>
              </li>
            ))}
          </ul>
          <h3 className="map-legend-title">Especie</h3>
          <ul className="map-legend-list" aria-label="Especie">
            {SPECIES.map((species) => (
              <li key={species}>
                <svg className="legend-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
                  <path fillRule="evenodd" d={SPECIES_ICON_PATH[species]} />
                </svg>
                <span>{SPECIES_LABEL[species]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
