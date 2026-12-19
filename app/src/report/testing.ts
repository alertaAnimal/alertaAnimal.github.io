// Test helpers for the report flow (no test runner imports besides vi).
import { vi } from 'vitest'
import { FakeActions } from '../sightings/testing'
import type { AddressSearch, AddressSuggestion, ReverseGeocoder } from './geocoding'
import type { PhotoResult } from './photos'
import type { ReportServices } from './services'
import type { Sighting } from '../sightings/source'
import type { OwnSightingsLookup, SimilarQuery } from './similar'

export const okPhoto = (over: Partial<Extract<PhotoResult, { ok: true }>> = {}): PhotoResult => ({
  ok: true,
  blob: new Blob(['photo'], { type: 'image/webp' }),
  mime: 'image/webp',
  ext: 'webp',
  width: 1600,
  height: 1200,
  ...over,
})

export type FakeServices = ReportServices & {
  actions: FakeActions
  suggestions: AddressSuggestion[]
  suggestError: Error | null
  suggest: ReturnType<typeof vi.fn>
  reverseAddress: string | null
  reverseCalls: { lat: number; lng: number }[]
  encodePhoto: ReturnType<typeof vi.fn>
  /** What the own-sightings lookup answers; it records each query and can fail or never answer. */
  similarRows: Sighting[]
  similarError: Error | null
  similarHangs: boolean
  similarCalls: SimilarQuery[]
}

/** Fake services: Georef answers `suggestions`, Nominatim answers `reverseAddress`, photos encode instantly. */
export function makeServices(): FakeServices {
  const services = {
    actions: new FakeActions(),
    suggestions: [] as AddressSuggestion[],
    suggestError: null as Error | null,
    reverseAddress: 'Av. Mitre 1200, Avellaneda' as string | null,
    reverseCalls: [] as { lat: number; lng: number }[],
    similarRows: [] as Sighting[],
    similarError: null as Error | null,
    similarHangs: false,
    similarCalls: [] as SimilarQuery[],
  } as FakeServices
  const addressSearch: AddressSearch = {
    suggest: services.suggest = vi.fn(async () => {
      if (services.suggestError) throw services.suggestError
      return services.suggestions
    }),
  }
  const reverse: ReverseGeocoder = {
    reverse: async (point) => {
      services.reverseCalls.push(point)
      return services.reverseAddress
    },
  }
  const similar: OwnSightingsLookup = {
    findOwnOpen: async (query) => {
      services.similarCalls.push(query)
      if (services.similarHangs) return new Promise<Sighting[]>(() => {})
      if (services.similarError) throw services.similarError
      return services.similarRows
    },
  }
  services.addressSearch = addressSearch
  services.reverse = reverse
  services.similar = similar
  services.encodePhoto = vi.fn(async () => okPhoto())
  return services
}

type GpsReply = { latitude: number; longitude: number; accuracy: number }

/** Stubs navigator.geolocation.getCurrentPosition: answers `fix`, or fails with `errorCode`. */
export function stubGps(reply: GpsReply | { errorCode: number }) {
  const getCurrentPosition = vi.fn((ok: (p: unknown) => void, fail: (e: unknown) => void) => {
    if ('errorCode' in reply) fail({ code: reply.errorCode })
    else ok({ coords: reply })
  })
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
  return getCurrentPosition
}
