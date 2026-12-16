import { useEffect, useRef, useState } from 'react'
import { OPENFREEMAP_URL, OPENMAPTILES_URL, OSM_COPYRIGHT_URL } from './credits'

/** The credit shows when the map loads and folds into the (i) after this long (S10). */
export const COLLAPSE_AFTER_MS = 5000

type Props = {
  /** The user already touched the map: fold the credit (once). */
  interacted: boolean
}

const external = { target: '_blank', rel: 'noopener noreferrer' } as const

/**
 * Compact map credit: visible when the map loads, folds to the (i) after the first map interaction or 5 s, and the (i)
 * always brings it back. OpenStreetMap's guidelines allow this; moving the credit away from the map would not be allowed.
 */
export function MapAttribution({ interacted }: Props) {
  const [open, setOpen] = useState(true)
  // True once the automatic fold happened or the user took over with the (i): from then on only the user decides.
  const decided = useRef(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      if (decided.current) return
      decided.current = true
      setOpen(false)
    }, COLLAPSE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!interacted || decided.current) return
    decided.current = true
    setOpen(false)
  }, [interacted])

  const toggle = () => {
    decided.current = true
    setOpen((value) => !value)
  }

  return (
    <div className="map-attribution">
      <button type="button" className="map-attribution-button" aria-label="Créditos del mapa" aria-expanded={open} onClick={toggle}>
        <span aria-hidden="true">i</span>
      </button>
      {open && (
        <div className="map-attribution-text" role="group" aria-label="Créditos del mapa">
          <a href={OPENFREEMAP_URL} {...external}>
            OpenFreeMap
          </a>{' '}
          <a href={OPENMAPTILES_URL} {...external}>
            © OpenMapTiles
          </a>{' '}
          Data from{' '}
          <a href={OSM_COPYRIGHT_URL} {...external}>
            OpenStreetMap
          </a>
        </div>
      )}
    </div>
  )
}
