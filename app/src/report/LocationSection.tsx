import { useCallback, useEffect, useRef, useState } from 'react'
import type { LatLng } from '../sightings/source'
import type { ResolvedTheme } from '../theme/theme'
import { AddressSearch } from './AddressSearch'
import { getCurrentFix, needsConfirmation, type GpsFix, type GpsResult } from './gps'
import type { AddressSearch as AddressSearchService } from './geocoding'
import { LocationPicker } from './LocationPicker'

/** The spot of the report (exact, only the author ever sees it; the public one is rounded by the database). */
export type ReportLocation = LatLng & { source: 'gps' | 'address' | 'pin'; accuracy?: number; label?: string }

type Props = {
  search: AddressSearchService
  theme: ResolvedTheme
  /** Where the map starts when the GPS has not answered. */
  fallbackCenter: LatLng
  location: ReportLocation | null
  /** The spot of the report, or null when there is none to publish (a poor GPS fix waiting for confirmation). */
  onLocation: (location: ReportLocation | null) => void
}

type GpsState = 'locating' | 'idle' | 'denied' | 'unavailable' | 'unsupported'

const GPS_PROBLEM: Record<'denied' | 'unavailable' | 'unsupported', string> = {
  denied: 'Activá el permiso de ubicación en tu navegador o buscá una dirección.',
  unavailable: 'Probá de nuevo en un lugar con mejor señal o buscá una dirección.',
  unsupported: 'Tu navegador no permite obtener la ubicación. Buscá una dirección o mové el mapa.',
}

/** "¿Dónde lo viste?": GPS by default, fixed-center pin on a small map, and Georef AR address search. */
export function LocationSection({ search, theme, fallbackCenter, location, onLocation }: Props) {
  const [target, setTarget] = useState<LatLng | null>(null)
  const [gps, setGps] = useState<GpsState>('locating')
  const [unconfirmed, setUnconfirmed] = useState<GpsFix | null>(null)
  // Set once the user chooses a spot by hand, so a late GPS answer cannot take it away.
  const chosenByHand = useRef(false)
  const latest = useRef(onLocation)
  useEffect(() => {
    latest.current = onLocation
  })

  // `auto`: the reading asked for on open. It must not take away a spot the user chose while waiting.
  const applyFix = useCallback((result: GpsResult, auto: boolean) => {
    if (auto && chosenByHand.current) return setGps('idle')
    if (!result.ok) return setGps(result.reason)
    const { fix } = result
    setGps('idle')
    chosenByHand.current = false
    setTarget({ lat: fix.lat, lng: fix.lng })
    if (needsConfirmation(fix.accuracy)) {
      // The map now shows this fix: an older spot must not stay as the one that gets published.
      setUnconfirmed(fix)
      latest.current(null)
    } else {
      setUnconfirmed(null)
      latest.current({ lat: fix.lat, lng: fix.lng, source: 'gps', accuracy: fix.accuracy })
    }
  }, [])

  useEffect(() => {
    void getCurrentFix().then((result) => applyFix(result, true))
  }, [applyFix])

  const locateAgain = () => {
    setGps('locating')
    void getCurrentFix().then((result) => applyFix(result, false))
  }

  const choose = (next: ReportLocation) => {
    chosenByHand.current = true
    setUnconfirmed(null)
    onLocation(next)
  }

  let title: string
  let detail: string | null = null
  let tag: string | null = null
  if (unconfirmed) {
    title = 'Ubicación poco precisa'
    detail = `Precisión de ±${Math.round(unconfirmed.accuracy)} m. ¿Es este el lugar? Si no, mové el mapa o buscá una dirección.`
  } else if (location?.source === 'gps') {
    title = 'Usando tu ubicación'
    detail = location.accuracy === undefined ? null : `±${Math.round(location.accuracy)} m`
    tag = 'GPS'
  } else if (location?.source === 'address') {
    title = location.label ?? 'Dirección elegida'
    detail = 'Dirección buscada'
    tag = 'Dirección'
  } else if (location) {
    title = 'Ubicación marcada en el mapa'
    detail = 'Mové el mapa para ajustarla.'
    tag = 'Mapa'
  } else if (gps === 'locating') {
    title = 'Buscando tu ubicación…'
    detail = 'Mientras tanto podés mover el mapa o buscar una dirección.'
  } else if (gps === 'denied' || gps === 'unavailable' || gps === 'unsupported') {
    title = 'No pudimos usar tu ubicación'
    detail = GPS_PROBLEM[gps]
  } else {
    title = 'Mové el mapa hasta donde lo viste'
    detail = 'El pin marca el lugar.'
  }

  return (
    <section className="report-section" aria-labelledby="report-where">
      <h3 id="report-where" className="report-label">
        ¿Dónde lo viste?
      </h3>
      <div className="location">
        <LocationPicker
          theme={theme}
          initial={fallbackCenter}
          target={target}
          onMoveEnd={(center) => choose({ ...center, source: 'pin' })}
        />
        <div className="location-card" aria-live="polite">
          <div className="location-text">
            <p className="location-title">{title}</p>
            {detail && <p className="location-detail">{detail}</p>}
          </div>
          {tag && <span className="location-tag">{tag}</span>}
        </div>
        <div className="location-actions">
          {unconfirmed && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                chosenByHand.current = true
                onLocation({ lat: unconfirmed.lat, lng: unconfirmed.lng, source: 'gps', accuracy: unconfirmed.accuracy })
                setUnconfirmed(null)
              }}
            >
              Usar esta ubicación
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={locateAgain} disabled={gps === 'locating'}>
            Usar mi ubicación
          </button>
        </div>
      </div>
      <AddressSearch
        search={search}
        // The spot the map shows now: where the pin is, else the GPS reading waiting for confirmation, else where the app map is.
        near={location ?? target ?? fallbackCenter}
        onPick={(suggestion) => {
          setTarget({ lat: suggestion.lat, lng: suggestion.lng })
          choose({ lat: suggestion.lat, lng: suggestion.lng, source: 'address', label: suggestion.label })
        }}
      />
    </section>
  )
}
