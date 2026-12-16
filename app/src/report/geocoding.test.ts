import { describe, expect, it, vi } from 'vitest'
import { createGeorefSearch, createNominatimReverse, parseGeorefSuggestions, parseNominatimAddress } from './geocoding'

const georefResponse = {
  cantidad: 2,
  direcciones: [
    { nomenclatura: 'AV MITRE 1200, Avellaneda, Buenos Aires', ubicacion: { lat: -34.66, lon: -58.36 }, calle: { nombre: 'AV MITRE' } },
    { nomenclatura: 'AV MITRE 1200, La Capital, Santa Fe', ubicacion: { lat: -31.49, lon: -60.73 } },
  ],
}

describe('parseGeorefSuggestions', () => {
  it('maps the addresses to a label and a point', () => {
    expect(parseGeorefSuggestions(georefResponse)).toEqual([
      { label: 'AV MITRE 1200, Avellaneda, Buenos Aires', lat: -34.66, lng: -58.36 },
      { label: 'AV MITRE 1200, La Capital, Santa Fe', lat: -31.49, lng: -60.73 },
    ])
  })

  it('drops entries without a usable point or label', () => {
    expect(
      parseGeorefSuggestions({
        direcciones: [
          { nomenclatura: 'SIN ALTURA', ubicacion: { lat: null, lon: null } },
          { nomenclatura: '', ubicacion: { lat: -34, lon: -58 } },
          { nomenclatura: 'FUERA DE RANGO', ubicacion: { lat: 95, lon: -58 } },
          { ubicacion: { lat: -34, lon: -58 } },
          'basura',
          { nomenclatura: 'BUENA 1', ubicacion: { lat: -34, lon: -58 } },
        ],
      }),
    ).toEqual([{ label: 'BUENA 1', lat: -34, lng: -58 }])
  })

  it('returns nothing for a response that does not match', () => {
    expect(parseGeorefSuggestions(null)).toEqual([])
    expect(parseGeorefSuggestions({ error: 'x' })).toEqual([])
    expect(parseGeorefSuggestions({ direcciones: 'no' })).toEqual([])
  })
})

describe('parseNominatimAddress', () => {
  it('builds "street number, area, city" from the address parts', () => {
    expect(
      parseNominatimAddress({
        display_name: 'largo...',
        address: { road: 'Avenida Mitre', house_number: '1200', suburb: 'Piñeyro', city: 'Avellaneda', state: 'Buenos Aires' },
      }),
    ).toBe('Avenida Mitre 1200, Piñeyro, Avellaneda')
  })

  it('works without a house number and drops repeated parts', () => {
    expect(parseNominatimAddress({ address: { road: 'Defensa', suburb: 'San Telmo', city: 'San Telmo' } })).toBe('Defensa, San Telmo')
  })

  it('falls back to the quarter / town / village names', () => {
    expect(parseNominatimAddress({ address: { road: 'Ruta 5', neighbourhood: 'El Pino', town: 'Chivilcoy' } })).toBe('Ruta 5, El Pino, Chivilcoy')
    expect(parseNominatimAddress({ address: { village: 'Gorchs' } })).toBe('Gorchs')
  })

  it('uses display_name when there is no usable address part', () => {
    expect(parseNominatimAddress({ display_name: 'Microcentro, San Nicolás, Buenos Aires', address: { country: 'Argentina' } })).toBe(
      'Microcentro, San Nicolás, Buenos Aires',
    )
  })

  it('cuts the result to the 200 characters the database accepts', () => {
    const result = parseNominatimAddress({ display_name: 'x'.repeat(500) })
    expect(result).toHaveLength(200)
  })

  it('returns null for an error answer or an unexpected shape', () => {
    expect(parseNominatimAddress({ error: 'Unable to geocode' })).toBeNull()
    expect(parseNominatimAddress(null)).toBeNull()
    expect(parseNominatimAddress({ address: {} })).toBeNull()
    expect(parseNominatimAddress({ display_name: 42 })).toBeNull()
  })
})

const okJson = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }))

describe('createGeorefSearch', () => {
  it('queries the Georef AR addresses endpoint with a plain GET (no custom headers)', async () => {
    const fetchFn = vi.fn(() => okJson(georefResponse))
    const suggestions = await createGeorefSearch(fetchFn).suggest('Av Mitre 1200')
    expect(suggestions).toHaveLength(2)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit | undefined]
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://apis.datos.gob.ar/georef/api/direcciones')
    expect(parsed.searchParams.get('direccion')).toBe('Av Mitre 1200')
    expect(parsed.searchParams.get('max')).toBe('5')
    expect(init?.headers).toBeUndefined()
  })

  it('cancels the request when the caller aborts (a newer keystroke)', async () => {
    let sent: AbortSignal | undefined
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => {
      sent = init?.signal ?? undefined
      return okJson(georefResponse)
    })
    const controller = new AbortController()
    await createGeorefSearch(fetchFn as unknown as typeof fetch).suggest('Mitre 1', controller.signal)
    expect(sent?.aborted).toBe(false)
    controller.abort()
    // the listener is removed once the request finished; use a fresh pending request to see the abort
    let pending: AbortSignal | undefined
    const slow = vi.fn((_url: string, init?: RequestInit) => {
      pending = init?.signal ?? undefined
      return new Promise<Response>(() => {})
    })
    const second = new AbortController()
    void createGeorefSearch(slow as unknown as typeof fetch).suggest('Mitre 2', second.signal)
    second.abort()
    expect(pending?.aborted).toBe(true)
  })

  it('throws on an HTTP error so the UI can say the search failed', async () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response('', { status: 500 })))
    await expect(createGeorefSearch(fetchFn).suggest('Mitre 1')).rejects.toThrow()
  })
})

describe('createNominatimReverse', () => {
  it('makes one reverse request for the given point with no custom headers', async () => {
    const fetchFn = vi.fn(() => okJson({ address: { road: 'Av. Mitre', house_number: '1200', city: 'Avellaneda' } }))
    const address = await createNominatimReverse(fetchFn).reverse({ lat: -34.6035, lng: -58.3815 })
    expect(address).toBe('Av. Mitre 1200, Avellaneda')
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit | undefined]
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://nominatim.openstreetmap.org/reverse')
    expect(parsed.searchParams.get('lat')).toBe('-34.6035')
    expect(parsed.searchParams.get('lon')).toBe('-58.3815')
    expect(parsed.searchParams.get('format')).toBe('jsonv2')
    expect(parsed.searchParams.get('accept-language')).toBe('es')
    expect(init?.headers).toBeUndefined()
  })

  it('returns null when Nominatim finds nothing', async () => {
    const fetchFn = vi.fn(() => okJson({ error: 'Unable to geocode' }))
    expect(await createNominatimReverse(fetchFn).reverse({ lat: 0, lng: 0 })).toBeNull()
  })

  it('throws on an HTTP error', async () => {
    const fetchFn = vi.fn(() => Promise.resolve(new Response('', { status: 429 })))
    await expect(createNominatimReverse(fetchFn).reverse({ lat: 0, lng: 0 })).rejects.toThrow()
  })
})
