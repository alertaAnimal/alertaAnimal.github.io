import { sightingLink } from './deepLink'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'
import type { LatLng, Sighting } from './source'

// C6 "Compartir" and C7 "Cómo llegar". Only public data goes out: the rounded point and the address
// that came from it, never the exact location, the author or the description.

const TITLE = 'AlertaAnimal'

/** Status, species and approximate address, as plain text. */
export function shareMessage(sighting: Sighting): string {
  const lines = [`${STATUS_LABEL[sighting.status]} · ${SPECIES_LABEL[sighting.species]}`]
  if (sighting.address) lines.push(`Cerca de ${sighting.address}`)
  return lines.join('\n')
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

/** Google Maps directions to the sighting's public point. */
export function directionsUrl({ lat, lng }: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
}

export type ShareEnv = {
  /** The app's origin, for the link back to the sighting. */
  origin: string
  /** `navigator.share`, when the browser has it. */
  share: ((data: ShareData) => Promise<void>) | undefined
  /** Opens a URL in a new tab. */
  open: (url: string) => void
}

/** Web Share API when available, WhatsApp otherwise. A cancelled share sheet does nothing more. */
export async function shareSighting(sighting: Sighting, { origin, share, open }: ShareEnv): Promise<void> {
  const text = shareMessage(sighting)
  const url = sightingLink(origin, sighting.id)
  if (share) {
    try {
      await share({ title: TITLE, text, url })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  open(whatsappUrl(`${text}\n${url}`))
}
