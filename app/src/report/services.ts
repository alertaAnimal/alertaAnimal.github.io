import { createSightingsActions } from '../sightings/supabaseActions'
import type { SightingsActions } from '../sightings/actions'
import { createGeorefSearch, createNominatimReverse, type AddressSearch, type ReverseGeocoder } from './geocoding'
import { browserCodec, reencodePhoto, type PhotoResult } from './photos'

/** Everything the report flow talks to outside the app. Tests pass fakes (see testing.ts). */
export type ReportServices = {
  actions: SightingsActions
  addressSearch: AddressSearch
  reverse: ReverseGeocoder
  encodePhoto: (file: Blob) => Promise<PhotoResult>
}

/** The real services, or null when Supabase is not configured (the report flow needs an account). */
export function createReportServices(env: Record<string, string | undefined>): ReportServices | null {
  const actions = createSightingsActions(env)
  if (!actions) return null
  return {
    actions,
    addressSearch: createGeorefSearch(),
    reverse: createNominatimReverse(),
    encodePhoto: (file) => reencodePhoto(file, browserCodec),
  }
}
