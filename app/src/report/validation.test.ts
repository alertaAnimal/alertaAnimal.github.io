import { describe, expect, it } from 'vitest'
import { DESCRIPTION_MAX, validateReport, type ReportForm } from './validation'

const valid = (): ReportForm => ({
  species: 'dog',
  status: 'lost',
  description: '  Perro mediano, marrón, collar rojo.  ',
  location: { lat: -34.6037, lng: -58.3816 },
})

describe('validateReport', () => {
  it('accepts a complete report and trims the description', () => {
    expect(validateReport(valid())).toEqual({
      ok: true,
      data: { species: 'dog', status: 'lost', description: 'Perro mediano, marrón, collar rojo.', lat: -34.6037, lng: -58.3816 },
    })
  })

  it('accepts a description of exactly 1 and exactly 1000 characters', () => {
    expect(validateReport({ ...valid(), description: 'a' }).ok).toBe(true)
    expect(validateReport({ ...valid(), description: 'a'.repeat(DESCRIPTION_MAX) }).ok).toBe(true)
  })

  it('rejects a missing species with a clear message', () => {
    expect(validateReport({ ...valid(), species: null })).toEqual({ ok: false, errors: { species: 'Elegí qué animal viste.' } })
  })

  it('rejects a missing status', () => {
    expect(validateReport({ ...valid(), status: null })).toEqual({ ok: false, errors: { status: 'Elegí el estado del animal.' } })
  })

  it('rejects an empty or blank description', () => {
    for (const description of ['', '   \n ']) {
      expect(validateReport({ ...valid(), description })).toEqual({ ok: false, errors: { description: 'Escribí una descripción.' } })
    }
  })

  it('rejects a description over 1000 characters', () => {
    expect(validateReport({ ...valid(), description: 'a'.repeat(DESCRIPTION_MAX + 1) })).toEqual({
      ok: false,
      errors: { description: 'La descripción puede tener hasta 1000 caracteres.' },
    })
  })

  it('rejects a missing location', () => {
    expect(validateReport({ ...valid(), location: null })).toEqual({ ok: false, errors: { location: 'Marcá en el mapa dónde lo viste.' } })
  })

  it('rejects coordinates outside the world', () => {
    expect(validateReport({ ...valid(), location: { lat: 95, lng: 0 } }).ok).toBe(false)
    expect(validateReport({ ...valid(), location: { lat: 0, lng: -181 } }).ok).toBe(false)
    expect(validateReport({ ...valid(), location: { lat: Number.NaN, lng: 0 } }).ok).toBe(false)
  })

  it('reports every problem at once', () => {
    const result = validateReport({ species: null, status: null, description: '', location: null })
    expect(result).toEqual({
      ok: false,
      errors: {
        species: 'Elegí qué animal viste.',
        status: 'Elegí el estado del animal.',
        description: 'Escribí una descripción.',
        location: 'Marcá en el mapa dónde lo viste.',
      },
    })
  })
})
