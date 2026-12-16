import pkg from '../../package.json'
import { MAPLIBRE_URL, OPENFREEMAP_URL, OPENMAPTILES_URL, OSM_COPYRIGHT_URL } from '../map/credits'

const external = { target: '_blank', rel: 'noopener noreferrer' } as const

/** "Sobre la app": what it is for, how location privacy works, map credits and the version. */
export function AboutSection() {
  return (
    <div className="settings-block">
      <p>AlertaAnimal ayuda a rescatistas a encontrar animales perdidos: reportá un avistamiento en el mapa con fotos, seguilo en vivo y conversá en el hilo con otras personas.</p>

      <section className="settings-block" aria-label="Tu privacidad">
        <h3 className="settings-subtitle">Tu privacidad</h3>
        <ul className="settings-list">
          <li>La ubicación pública de cada avistamiento se redondea a unos 50 m.</li>
          <li>El punto exacto solo lo ve quien hizo el reporte.</li>
          <li>Las fotos se vuelven a codificar en tu dispositivo, sin datos de GPS.</li>
        </ul>
      </section>

      <section className="settings-block" aria-label="Créditos del mapa">
        <h3 className="settings-subtitle">Mapa</h3>
        <p>
          Hecho con{' '}
          <a href={MAPLIBRE_URL} {...external}>
            MapLibre
          </a>
          . Mapa de{' '}
          <a href={OPENFREEMAP_URL} {...external}>
            OpenFreeMap
          </a>
          ,{' '}
          <a href={OPENMAPTILES_URL} {...external}>
            © OpenMapTiles
          </a>{' '}
          y{' '}
          <a href={OSM_COPYRIGHT_URL} {...external}>
            © OpenStreetMap contributors
          </a>
          .
        </p>
      </section>

      <p className="settings-hint">{`Versión ${pkg.version}`}</p>
    </div>
  )
}
