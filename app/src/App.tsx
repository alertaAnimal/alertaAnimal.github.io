import { useEffect, useMemo, useState } from 'react'
import { createCommentsSource } from './comments/supabaseSource'
import type { CommentsSource } from './comments/source'
import { createAuthService, type AuthService } from './auth/auth'
import { AuthControls } from './auth/AuthControls'
import { NicknameDialog } from './auth/NicknameDialog'
import { SignInDialog } from './auth/SignInDialog'
import { useAuth } from './auth/useAuth'
import { DEFAULT_VIEW } from './map/layers'
import { MapView } from './map/MapView'
import { useGeolocation } from './map/useGeolocation'
import { ReportDialog } from './report/ReportDialog'
import { createReportServices, type ReportServices } from './report/services'
import type { HistorySource } from './settings/historySource'
import { SettingsDialog } from './settings/SettingsDialog'
import { createHistorySource } from './settings/supabaseHistory'
import { createSightingLookup, sightingIdFromSearch, type SightingLookup } from './sightings/deepLink'
import { DEFAULT_FILTERS, filterSightings, type Filters } from './sightings/filters'
import { FilterBar } from './sightings/FilterBar'
import { inBbox } from './sightings/geo'
import { nearbyRows } from './sightings/nearby'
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
const LINK_GONE = 'Ese avistamiento ya no está disponible.'
const LINK_FAILED = 'No pudimos abrir el avistamiento. Probá de nuevo más tarde.'

type Props = {
  source?: SightingsSource | null
  auth?: AuthService | null
  report?: ReportServices | null
  comments?: CommentsSource | null
  history?: HistorySource | null
  /** Finds the sighting a `?avistamiento=<id>` link points to. */
  lookup?: SightingLookup | null
}

/** `source`, `auth`, `report`, `comments`, `history` and `lookup` are for tests; by default the real ones are built from the VITE_SUPABASE_* variables. */
export default function App({ source: injected, auth: injectedAuth, report: injectedReport, comments: injectedComments, history: injectedHistory, lookup: injectedLookup }: Props) {
  const { theme, choose } = useTheme()
  const source = useMemo(() => (injected !== undefined ? injected : createSightingsSource(import.meta.env)), [injected])
  const auth = useMemo(() => (injectedAuth !== undefined ? injectedAuth : createAuthService(import.meta.env)), [injectedAuth])
  const report = useMemo(() => (injectedReport !== undefined ? injectedReport : createReportServices(import.meta.env)), [injectedReport])
  const comments = useMemo(() => (injectedComments !== undefined ? injectedComments : createCommentsSource(import.meta.env)), [injectedComments])
  const history = useMemo(() => (injectedHistory !== undefined ? injectedHistory : createHistorySource(import.meta.env)), [injectedHistory])
  const lookup = useMemo(() => (injectedLookup !== undefined ? injectedLookup : createSightingLookup(import.meta.env)), [injectedLookup])
  const { user, ready } = useAuth(auth)
  const [signInOpen, setSignInOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // The Google user whose nickname offer was answered in this session (the account remembers it for later sessions).
  const [nicknameAnsweredFor, setNicknameAnsweredFor] = useState<string | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  // Set when the report button asked for a sign-in: once signed in, the form opens by itself.
  const [pendingReport, setPendingReport] = useState(false)
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const geo = useGeolocation()
  const { sightings, status, loadError, requestArea, upsertLocal } = useSightings(source, geo.position)
  const now = useNow()

  const [viewport, setViewport] = useState<Bbox | null>(null)
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [flyTarget, setFlyTarget] = useState<LatLng | null>(null)
  const [centerOnFix, setCenterOnFix] = useState(false)

  // Map pins follow what the map shows; "Cerca tuyo" follows only where the user is (S12). Filters apply to both.
  const visible = useMemo(
    () => filterSightings([...sightings.values()].filter((s) => !viewport || inBbox(s, viewport)), filters, now),
    [sightings, viewport, filters, now],
  )
  const rows = useMemo(
    () => (geo.position ? nearbyRows(filterSightings([...sightings.values()], filters, now), geo.position) : []),
    [sightings, geo.position, filters, now],
  )
  // A link to one sighting (`?avistamiento=<id>`), read once when the app opens.
  const [linkedId] = useState(() => sightingIdFromSearch(window.location.search))
  const [linkProblem, setLinkProblem] = useState<string | null>(null)
  const selected = selectedId ? sightings.get(selectedId) : undefined

  useEffect(() => {
    if (!linkedId || !lookup) return
    let active = true
    lookup.find(linkedId).then(
      (found) => {
        if (!active) return
        if (!found || found.closed_at !== null) return setLinkProblem(LINK_GONE)
        upsertLocal(found) // the store may not hold it yet (it can be outside the loaded area)
        setSelectedId(found.id)
        setFlyTarget({ lat: found.lat, lng: found.lng })
      },
      () => {
        if (active) setLinkProblem(LINK_FAILED)
      },
    )
    return () => {
      active = false
    }
  }, [linkedId, lookup, upsertLocal])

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
    setLinkProblem(null)
    setSelectedId(sighting.id)
    setFlyTarget({ lat: sighting.lat, lng: sighting.lng })
  }
  const openFromHistory = (sighting: Sighting) => {
    setSettingsOpen(false)
    upsertLocal(sighting) // the history is read from the database: the store may not know it yet
    openSighting(sighting)
  }
  const askToSignIn = () => {
    setPendingReport(false)
    setSignInOpen(true)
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
            onSignIn={askToSignIn}
            onOpenSettings={() => setSettingsOpen(true)}
          />
          <ThemeToggle theme={theme} onChange={choose} />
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
            onSelect={(id) => {
              setLinkProblem(null)
              setSelectedId(id)
            }}
          />
          <div className="map-overlay">
            <FilterBar filters={filters} onChange={setFilters} />
            {!source && (
              <p className="notice" role="status">
                Datos no configurados: faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Por ahora ves solo el mapa.
              </p>
            )}
            {source && status === 'connected' && <p className="pill pill-live">{geo.position ? `En vivo · ${rows.length} cerca` : 'En vivo'}</p>}
            {source && status === 'disconnected' && <p className="pill pill-warn">Reconectando…</p>}
            {loadError && <p className="pill pill-warn">No pudimos cargar los avistamientos.</p>}
            {linkProblem && (
              <p className="notice" role="status">
                {linkProblem}
              </p>
            )}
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
              onSignIn={askToSignIn}
              onSightingClosed={(closed) => upsertLocal({ ...closed, status: 'rescued', closed_at: new Date().toISOString() })}
            />
          )}
        </main>
        <aside className="panel" aria-label="Avistamientos cercanos">
          <h2 className="panel-title">Cerca tuyo</h2>
          <SightingList rows={rows} now={now} onSelect={openSighting} located={geo.position !== null} onLocate={onLocate} />
        </aside>
      </div>
      {signInOpen && <SignInDialog auth={auth} onClose={() => setSignInOpen(false)} />}
      {settingsOpen && (
        <SettingsDialog
          user={user}
          auth={auth}
          history={history}
          onClose={() => setSettingsOpen(false)}
          onSignIn={() => {
            setSettingsOpen(false)
            askToSignIn()
          }}
          onOpenSighting={openFromHistory}
        />
      )}
      {auth && user?.account === 'google' && !user.nicknameOffered && nicknameAnsweredFor !== user.id && (
        <NicknameDialog auth={auth} onDone={() => setNicknameAnsweredFor(user.id)} />
      )}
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
