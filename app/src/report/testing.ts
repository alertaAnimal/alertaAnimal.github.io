// Test helpers for the report flow (no test runner imports besides vi).
import { vi } from 'vitest'
import { FakeActions } from '../sightings/testing'
import type { AddressSearch, AddressSuggestion, ReverseGeocoder } from './geocoding'
import type { PhotoResult } from './photos'
import type { ReportServices } from './services'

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
}

/** Fake services: Georef answers `suggestions`, Nominatim answers `reverseAddress`, photos encode instantly. */
export function makeServices(): FakeServices {
  const services = {
    actions: new FakeActions(),
    suggestions: [] as AddressSuggestion[],
    suggestError: null as Error | null,
    reverseAddress: 'Av. Mitre 1200, Avellaneda' as string | null,
    reverseCalls: [] as { lat: number; lng: number }[],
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
  services.addressSearch = addressSearch
  services.reverse = reverse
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
