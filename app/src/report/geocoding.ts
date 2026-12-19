import { z } from 'zod'
import { distanceMeters } from '../sightings/geo'
import type { LatLng } from '../sightings/source'

// External geocoders behind app-owned interfaces. Both are plain GETs without custom headers
// (a custom header would trigger a CORS preflight that these public APIs do not need), and
// both answers are validated with Zod before the app uses them.

export type AddressSuggestion = { label: string; lat: number; lng: number }

export interface AddressSearch {
  /** Address suggestions for what the user typed (Georef AR). Rejects when the service fails. */
  suggest(query: string, signal?: AbortSignal): Promise<AddressSuggestion[]>
}

export interface ReverseGeocoder {
  /** The address of a point (Nominatim), or null when there is none. Rejects when the service fails. */
  reverse(point: LatLng): Promise<string | null>
}

type FetchFn = typeof fetch

const GEOREF_URL = 'https://apis.datos.gob.ar/georef/api/direcciones'
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse'
const GEOREF_MAX_SUGGESTIONS = 5
const REQUEST_TIMEOUT_MS = 8000
/** The database accepts at most 200 characters in `address`. */
const ADDRESS_MAX = 200

/** GET + JSON with a timeout; no custom headers. `signal` lets the caller cancel (e.g. a newer keystroke). */
async function getJson(fetchFn: FetchFn, url: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), REQUEST_TIMEOUT_MS)
  const onAbort = () => timeout.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const response = await fetchFn(url, { signal: timeout.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

const georefEntry = z.object({
  nomenclatura: z.string().min(1),
  ubicacion: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }),
})

/** Georef answer → suggestions. Entries without a label or a point (e.g. a street without a number) are dropped. */
export function parseGeorefSuggestions(raw: unknown): AddressSuggestion[] {
  const list = z.object({ direcciones: z.array(z.unknown()) }).safeParse(raw)
  if (!list.success) return []
  return list.data.direcciones.flatMap((entry) => {
    const parsed = georefEntry.safeParse(entry)
    return parsed.success ? [{ label: parsed.data.nomenclatura, lat: parsed.data.ubicacion.lat, lng: parsed.data.ubicacion.lon }] : []
  })
}

const nominatimAnswer = z.object({
  display_name: z.string().optional(),
  address: z.record(z.string(), z.unknown()).optional(),
})

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** Nominatim answer → "street number, area, city", or its display_name, or null. */
export function parseNominatimAddress(raw: unknown): string | null {
  const parsed = nominatimAnswer.safeParse(raw)
  if (!parsed.success) return null
  const { address = {}, display_name } = parsed.data

  const road = text(address.road) ?? text(address.pedestrian) ?? text(address.footway) ?? text(address.path)
  const number = text(address.house_number)
  const street = road && number ? `${road} ${number}` : road
  const area = text(address.suburb) ?? text(address.neighbourhood) ?? text(address.quarter) ?? text(address.city_district)
  const city = text(address.city) ?? text(address.town) ?? text(address.village) ?? text(address.municipality)

  const parts = [street, area, city].filter((part): part is string => part !== null)
  const unique = parts.filter((part, index) => parts.indexOf(part) === index)
  const result = unique.length > 0 ? unique.join(', ') : text(display_name)
  return result ? result.slice(0, ADDRESS_MAX) : null
}

export function createGeorefSearch(fetchFn: FetchFn = (...args) => fetch(...args)): AddressSearch {
  return {
    async suggest(query, signal) {
      const url = `${GEOREF_URL}?${new URLSearchParams({ direccion: query, max: String(GEOREF_MAX_SUGGESTIONS) })}`
      return parseGeorefSuggestions(await getJson(fetchFn, url, signal))
    },
  }
}

export function createNominatimReverse(fetchFn: FetchFn = (...args) => fetch(...args)): ReverseGeocoder {
  return {
    async reverse({ lat, lng }) {
      const params = new URLSearchParams({
        format: 'jsonv2',
        lat: String(lat),
        lon: String(lng),
        zoom: '18',
        addressdetails: '1',
        'accept-language': 'es', // a query parameter, not a header: no CORS preflight
      })
      return parseNominatimAddress(await getJson(fetchFn, `${NOMINATIM_URL}?${params}`))
    },
  }
}

/** The suggestions nearest to `from` first. Nothing is dropped; equally distant ones keep the service's order. */
export function sortByProximity(items: AddressSuggestion[], from: LatLng | null | undefined): AddressSuggestion[] {
  if (!from) return items
  return items
    .map((item, index) => ({ item, index, distance: distanceMeters(from, item) }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .map(({ item }) => item)
}
