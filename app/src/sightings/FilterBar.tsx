import type { AgeFilter, Filters } from './filters'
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
    <div className="chip-group" role="group" aria-label={label}>
      {options.map(([option, text]) => (
        <button key={option} type="button" className={dots && option !== 'all' ? `chip chip-dot chip-dot-${option}` : 'chip'} aria-pressed={option === value} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function FilterBar({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  return (
    <div className="filters">
      <ChipGroup label="Especie" options={SPECIES} value={filters.species} onChange={(species) => onChange({ ...filters, species })} />
      <ChipGroup label="Estado" options={STATUS} dots value={filters.status} onChange={(status) => onChange({ ...filters, status })} />
      <ChipGroup label="Antigüedad" options={AGE} value={filters.age} onChange={(age) => onChange({ ...filters, age })} />
    </div>
  )
}
