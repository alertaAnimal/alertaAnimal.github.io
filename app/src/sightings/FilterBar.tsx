import { useId, useState } from 'react'
import { countActiveFilters, type AgeFilter, type Filters } from './filters'
import { STATUS_LABEL } from './labels'

type Option<V> = readonly [V, string]

const SPECIES: Option<Filters['species']>[] = [
  ['all', 'Todos'],
  ['dog', 'Perros'],
  ['cat', 'Gatos'],
  ['other', 'Otros'],
]
const STATUS: Option<Filters['status']>[] = [
  ['all', 'Cualquier estado'],
  ['lost', STATUS_LABEL.lost],
  ['injured', STATUS_LABEL.injured],
  ['with_me', STATUS_LABEL.with_me],
  ['rescued', STATUS_LABEL.rescued],
]
const AGE: Option<AgeFilter>[] = [
  ['24h', 'Últimas 24 h'],
  ['72h', 'Últimas 72 h'],
  ['all', 'Todas'],
]

function ChipGroup<V extends string>({ label, options, value, onChange, dots = false }: { label: string; options: Option<V>[]; value: V; onChange: (value: V) => void; dots?: boolean }) {
  return (
    <div className="chip-field">
      {/* Only the phone's sheet shows the title (index.css); the group itself already carries the name. */}
      <span className="chip-field-title" aria-hidden="true">
        {label}
      </span>
      <div className="chip-group" role="group" aria-label={label}>
        {options.map(([option, text]) => (
          <button key={option} type="button" className={dots && option !== 'all' ? `chip chip-dot chip-dot-${option}` : 'chip'} aria-pressed={option === value} onClick={() => onChange(option)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Species/status/age chips. Wide screens show them as a bar; on phones the same chips sit in a sheet behind one "Filtros" button (index.css decides which). */
export function FilterBar({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const active = countActiveFilters(filters)

  return (
    <div
      className="filters"
      data-open={open}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      <button
        type="button"
        className="chip filters-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={active ? `Filtros (${active} ${active === 1 ? 'activo' : 'activos'})` : 'Filtros'}
        onClick={() => setOpen((value) => !value)}
      >
        Filtros
        {active > 0 && (
          <span className="filters-badge" data-testid="filters-badge" aria-hidden="true">
            {active}
          </span>
        )}
      </button>
      <div id={panelId} className="filters-panel">
        <ChipGroup label="Especie" options={SPECIES} value={filters.species} onChange={(species) => onChange({ ...filters, species })} />
        <ChipGroup label="Estado" options={STATUS} dots value={filters.status} onChange={(status) => onChange({ ...filters, status })} />
        <ChipGroup label="Antigüedad" options={AGE} value={filters.age} onChange={(age) => onChange({ ...filters, age })} />
        <button type="button" className="btn btn-primary filters-done" onClick={() => setOpen(false)}>
          Listo
        </button>
      </div>
    </div>
  )
}
