import type { SightingsActions } from '../sightings/actions'
import { createSupabaseActions, type ActionsClientLike } from '../sightings/supabaseActions'
import { getSupabaseClient } from '../supabaseClient'
import { createGeorefSearch, createNominatimReverse, type AddressSearch, type ReverseGeocoder } from './geocoding'
import { browserCodec, reencodePhoto, type PhotoResult } from './photos'
import type { OwnSightingsLookup } from './similar'
import { createSupabaseSimilarLookup } from './supabaseSimilar'

/** A photo is the biggest request of the report (up to 5 MB on a phone connection): it gets twice the usual 30 s. */
export const PHOTO_UPLOAD_TIMEOUT_MS = 60_000

/** Everything the report flow talks to outside the app. Tests pass fakes (see testing.ts). */
export type ReportServices = {
  actions: SightingsActions
  addressSearch: AddressSearch
  reverse: ReverseGeocoder
  encodePhoto: (file: Blob) => Promise<PhotoResult>
  /** The user's own open sightings, to warn about a report that looks like one of them. */
  similar: OwnSightingsLookup
}

/** The Supabase actions with the default timeout, except photo uploads, which get `PHOTO_UPLOAD_TIMEOUT_MS`. */
export function createReportActions(client: ActionsClientLike): SightingsActions {
  const actions = createSupabaseActions(client)
  const { uploadPhoto } = createSupabaseActions(client, undefined, PHOTO_UPLOAD_TIMEOUT_MS)
  return { ...actions, uploadPhoto }
}

/** The real services, or null when Supabase is not configured (the report flow needs an account). */
export function createReportServices(env: Record<string, string | undefined>): ReportServices | null {
  const client = getSupabaseClient(env)
  if (!client) return null
  return {
    actions: createReportActions(client),
    addressSearch: createGeorefSearch(),
    reverse: createNominatimReverse(),
    encodePhoto: (file) => reencodePhoto(file, browserCodec),
    similar: createSupabaseSimilarLookup(client),
  }
}
