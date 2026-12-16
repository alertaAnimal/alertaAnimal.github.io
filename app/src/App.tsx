import { useMemo, useState } from 'react'
import { createCommentsSource } from './comments/supabaseSource'
import type { CommentsSource } from './comments/source'
import { createAuthService, type AuthService } from './auth/auth'
import { AuthControls } from './auth/AuthControls'
import { SignInDialog } from './auth/SignInDialog'
import { useAuth } from './auth/useAuth'
import { DEFAULT_VIEW } from './map/layers'
import { MapView } from './map/MapView'
import { useGeolocation } from './map/useGeolocation'
import { ReportDialog } from './report/ReportDialog'
import { createReportServices, type ReportServices } from './report/services'
import { DEFAULT_FILTERS, filterSightings, type Filters } from './sightings/filters'
import { FilterBar } from './sightings/FilterBar'
import { inBbox, sortForList } from './sightings/geo'
import { SightingDetail } from './sightings/SightingDetail'
import { SightingList } from './sightings/SightingList'
import type { Bbox, LatLng, Sighting, SightingsSource } from './sightings/source'
import { createSightingsSource } from './sightings/supabaseSource'
import { useSightings } from './sightings/useSightings'
import { ThemeToggle } from './theme/ThemeToggle'
import { useTheme } from './theme/useTheme'
import { useMediaQuery } from './useMediaQuery'
import { useNow } from './useNow'

const DESKTOP_QUERY = '(min-width: 900px)'

type Props = { source?: SightingsSource | null; auth?: AuthService | null; report?: ReportServices | null; comments?: CommentsSource | null }

/** `source`, `auth`, `report` and `comments` are for tests; by default the real ones are built from the VITE_SUPABASE_* variables. */
export default function App({ source: injected, auth: injectedAuth, report: injectedReport, comments: injectedComments }: Props) {
  const { preference, theme, choose } = useTheme()
  const source = useMemo(() => (injected !== undefined ? injected : createSightingsSource(import.meta.env)), [injected])
  const auth = useMemo(() => (injectedAuth !== undefined ? injectedAuth : createAuthService(import.meta.env)), [injectedAuth])
  const report = useMemo(() => (injectedReport !== undefined ? injectedReport : createReportServices(import.meta.env)), [injectedReport])
  const comments = useMemo(() => (injectedComments !== undefined ? injectedComments : createCommentsSource(import.meta.env)), [injectedComments])
  const { user, ready } = useAuth(auth)
  const [signInOpen, setSignInOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  // Set when the report button asked for a sign-in: once signed in, the form opens by itself.
  const [pendingReport, setPendingReport] = useState(false)
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const { sightings, status, loadError, requestArea, upsertLocal } = useSightings(source)
  const geo = useGeolocation()
  const now = useNow()

  const [viewport, setViewport] = useState<Bbox | null>(null)
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [flyTarget, setFlyTarget] = useState<LatLng | null>(null)
  const [centerOnFix, setCenterOnFix] = useState(false)

  const visible = useMemo(
    () => filterSightings([...sightings.values()].filter((s) => !viewport || inBbox(s, viewport)), filters, now),
    [sightings, viewport, filters, now],
  )
  const rows = useMemo(() => sortForList(visible, geo.position), [visible, geo.position])
  const selected = selectedId ? sightings.get(selectedId) : undefined

  // After pressing "Mi ubicación", center on the first fix (adjusting state while rendering, as React documents).
  if (centerOnFix && geo.position) {
    setCenterOnFix(false)
    setFlyTarget({ lat: geo.position.lat, lng: geo.position.lng })
  }

  // Signed in after pressing "Reportar avistamiento": continue to the form.
  if (pendingReport && user && report) {
    setPendingReport(false)
    setSignInOpen(false)
    setReportOpen(true)
  }

  const onViewportChange = (bbox: Bbox) => {
    setViewport(bbox)
    requestArea(bbox)
  }
  const openSighting = (sighting: Sighting) => {
    setSelectedId(sighting.id)
    setFlyTarget({ lat: sighting.lat, lng: sighting.lng })
  }
  const startReport = () => {
    if (user && report) return setReportOpen(true)
    setPendingReport(true)
    setSignInOpen(true)
  }
  const reportAction = (
    <button type="button" className="btn btn-primary report-action" onClick={startReport}>
      <span aria-hidden="true">+</span> Reportar avistamiento
    </button>
  )
  const fallbackCenter = viewport
    ? { lat: (viewport.minLat + viewport.maxLat) / 2, lng: (viewport.minLng + viewport.maxLng) / 2 }
    : { lat: DEFAULT_VIEW.lat, lng: DEFAULT_VIEW.lng }
  const onLocate = () => {
    setCenterOnFix(true)
    geo.locate()
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">
          Alerta<span>Animal</span>
        </span>
        <div className="topbar-actions">
          {desktop && reportAction}
          <AuthControls
            user={user}
            ready={ready}
            onSignIn={() => {
              setPendingReport(false)
              setSignInOpen(true)
            }}
            onSignOut={() => void auth?.signOut()}
          />
          <ThemeToggle preference={preference} onChange={choose} />
        </div>
      </header>

      <div className="layout">
        <main className="map-area" aria-label="Mapa de avistamientos">
          <MapView
            theme={theme}
            sightings={visible}
            now={now}
            user={geo.position}
            flyTarget={flyTarget}
            onViewportChange={onViewportChange}
            onSelect={setSelectedId}
          />
          <div className="map-overlay">
            <FilterBar filters={filters} onChange={setFilters} />
            {!source && (
              <p className="notice" role="status">
                Datos no configurados: faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Por ahora ves solo el mapa.
              </p>
            )}
            {source && status === 'connected' && <p className="pill pill-live">En vivo · {rows.length} cerca</p>}
            {source && status === 'disconnected' && <p className="pill pill-warn">Reconectando…</p>}
            {loadError && <p className="pill pill-warn">No pudimos cargar los avistamientos.</p>}
            {geo.message && (
              <p className="notice" role="status">
                {geo.message}
              </p>
            )}
          </div>
          <button type="button" className="icon-button locate-button" aria-label="Mi ubicación" onClick={onLocate}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
            </svg>
          </button>
          {!desktop && reportAction}
          {selected && (
            <SightingDetail
              sighting={selected}
              now={now}
              onClose={() => setSelectedId(null)}
              actions={report?.actions ?? null}
              currentUserId={user?.id ?? null}
              comments={comments}
              onSignIn={() => {
                setPendingReport(false)
                setSignInOpen(true)
              }}
              onSightingClosed={(closed) => upsertLocal({ ...closed, status: 'rescued', closed_at: new Date().toISOString() })}
            />
          )}
        </main>
        <aside className="panel" aria-label="Avistamientos cercanos">
          <h2 className="panel-title">Cerca tuyo</h2>
          <SightingList rows={rows} now={now} onSelect={openSighting} />
        </aside>
      </div>
      {signInOpen && <SignInDialog auth={auth} onClose={() => setSignInOpen(false)} />}
      {reportOpen && report && (
        <ReportDialog
          services={report}
          theme={theme}
          fallbackCenter={fallbackCenter}
          onClose={() => setReportOpen(false)}
          onCreated={upsertLocal}
          onDone={(created) => {
            setReportOpen(false)
            openSighting(created)
          }}
        />
      )}
    </div>
  )
}
