import { useEffect, useMemo, useRef, useState } from 'react'
import type { LatLng } from '../sightings/source'
import { sortByProximity, type AddressSearch as AddressSearchService, type AddressSuggestion } from './geocoding'

export const ADDRESS_DEBOUNCE_MS = 400
const MIN_QUERY_LENGTH = 3

type Props = {
  search: AddressSearchService
  onPick: (suggestion: AddressSuggestion) => void
  /** Where the user is looking: suggestions are listed nearest to it first (all of them stay). */
  near?: LatLng | null
}
type State = { status: 'idle' | 'loading' | 'ready' | 'error'; items: AddressSuggestion[] }

/** Address box with debounced Georef AR suggestions. Typing never moves the map; picking a suggestion does. */
export function AddressSearch({ search, onPick, near }: Props) {
  const [query, setQuery] = useState('')
  const [state, setState] = useState<State>({ status: 'idle', items: [] })
  // The text set by picking a suggestion must not start a new search.
  const picked = useRef<string | null>(null)

  useEffect(() => {
    const text = query.trim()
    if (text.length < MIN_QUERY_LENGTH || text === picked.current) {
      setState({ status: 'idle', items: [] })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setState((previous) => ({ status: 'loading', items: previous.items }))
      search.suggest(text, controller.signal).then(
        (items) => {
          if (!controller.signal.aborted) setState({ status: 'ready', items })
        },
        () => {
          if (!controller.signal.aborted) setState({ status: 'error', items: [] })
        },
      )
    }, ADDRESS_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, search])

  const items = useMemo(() => sortByProximity(state.items, near), [state.items, near])

  const choose = (suggestion: AddressSuggestion) => {
    picked.current = suggestion.label.trim()
    setQuery(suggestion.label)
    setState({ status: 'idle', items: [] })
    onPick(suggestion)
  }

  return (
    <div className="address-search">
      <label htmlFor="report-address" className="visually-hidden">
        Buscar una dirección
      </label>
      <input
        id="report-address"
        className="auth-input"
        type="search"
        autoComplete="off"
        placeholder="o escribí una dirección…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {items.length > 0 && (
        <ul className="suggestions" aria-label="Direcciones sugeridas">
          {items.map((item) => (
            <li key={`${item.label}|${item.lat}|${item.lng}`}>
              <button type="button" className="suggestion" onClick={() => choose(item)}>
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="address-hint" role="status">
        {state.status === 'loading' && 'Buscando…'}
        {state.status === 'ready' && state.items.length === 0 && 'No encontramos esa dirección. Probá con calle y altura, por ejemplo Av. Mitre 1200.'}
        {state.status === 'error' && 'No pudimos buscar direcciones ahora. Podés mover el mapa para marcar el lugar.'}
      </p>
    </div>
  )
}
