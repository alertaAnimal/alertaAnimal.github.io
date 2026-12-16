import { ThemeToggle } from './theme/ThemeToggle'
import { useTheme } from './theme/useTheme'

export default function App() {
  const { preference, choose } = useTheme()

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">
          Alerta<span>Animal</span>
        </span>
        <ThemeToggle preference={preference} onChange={choose} />
      </header>

      <div className="layout">
        <main className="map-area" aria-label="Mapa de avistamientos">
          <p className="empty">Cargando mapa…</p>
        </main>
        <aside className="panel" aria-label="Avistamientos cercanos">
          <h2 className="panel-title">Cerca tuyo</h2>
          <p className="empty">Todavía no hay avistamientos en esta zona.</p>
        </aside>
      </div>
    </div>
  )
}
