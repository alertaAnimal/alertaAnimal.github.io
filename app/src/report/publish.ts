import type { SightingsActions } from '../sightings/actions'
import type { Sighting } from '../sightings/source'
import type { ReverseGeocoder } from './geocoding'
import type { PhotoExt } from './photos'
import { roundPoint } from './rounding'
import type { ReportData } from './validation'

// The publish sequence: address (once) → create_sighting → upload each photo → sighting_photos row.
// The report is created BEFORE the photos so a failed upload never loses it. The state lives with
// the caller, so a retry picks up exactly where the last pass stopped (nothing is done twice).

export type PhotoJob = {
  /** Also the file name: `<uid>/<sightingId>/<id>.<ext>`. */
  id: string
  blob: Blob
  contentType: string
  ext: PhotoExt
  uploaded: boolean
  recorded: boolean
}

export type PublishState = {
  data: ReportData
  /** undefined: not looked up yet. null: looked up, none found. Never looked up twice per report. */
  address: string | null | undefined
  sighting: Sighting | null
  photos: PhotoJob[]
}

export type PublishOutcome =
  | { kind: 'done'; state: PublishState }
  | { kind: 'create_failed'; state: PublishState }
  | { kind: 'photos_failed'; state: PublishState; failed: number }

export type PublishDeps = { actions: SightingsActions; reverse: ReverseGeocoder }

export type ReadyPhoto = { id: string; blob: Blob; contentType: string; ext: PhotoExt }

/**
 * A fresh draft from what the form holds NOW. `previous` is an earlier attempt whose sighting was never
 * created: only its address lookup is kept, and only while the rounded point is the same (one lookup per spot).
 */
export function startPublish(data: ReportData, photos: ReadyPhoto[], previous?: PublishState): PublishState {
  const sameSpot = previous !== undefined && sameCell(previous.data, data)
  return {
    data,
    address: sameSpot ? previous.address : undefined,
    sighting: null,
    photos: photos.map((photo) => ({ ...photo, uploaded: false, recorded: false })),
  }
}

const sameCell = (a: ReportData, b: ReportData) => {
  const [x, y] = [roundPoint(a), roundPoint(b)]
  return x.lat === y.lat && x.lng === y.lng
}

/** One pass over what is still pending. Never throws; says what happened. */
export async function runPublish({ actions, reverse }: PublishDeps, start: PublishState): Promise<PublishOutcome> {
  let { address, sighting } = start
  const photos = start.photos.map((photo) => ({ ...photo }))
  const state = (): PublishState => ({ data: start.data, address, sighting, photos })

  if (address === undefined) {
    // Public street numbers must not reveal the exact spot (L12): look up the ROUNDED point, once.
    address = await reverse.reverse(roundPoint(start.data)).catch(() => null)
  }

  if (!sighting) {
    try {
      sighting = await actions.createSighting({ ...start.data, address })
    } catch {
      return { kind: 'create_failed', state: state() }
    }
  }

  const { id, author_id } = sighting
  let failed = 0
  for (const [position, photo] of photos.entries()) {
    const path = `${author_id}/${id}/${photo.id}.${photo.ext}`
    try {
      if (!photo.uploaded) {
        await actions.uploadPhoto({ path, blob: photo.blob, contentType: photo.contentType })
        photo.uploaded = true
      }
      if (!photo.recorded) {
        await actions.addPhotoRow({ sightingId: id, path, position })
        photo.recorded = true
      }
    } catch {
      failed += 1
    }
  }

  return failed > 0 ? { kind: 'photos_failed', state: state(), failed } : { kind: 'done', state: state() }
}
