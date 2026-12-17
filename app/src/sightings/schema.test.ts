import { describe, expect, it } from 'vitest'
import { parseDeletedId, parseSighting, parseSightings } from './schema'
import { makeSighting } from './testing'

describe('parseSighting', () => {
  it('accepts a valid row', () => {
    const row = makeSighting()
    expect(parseSighting(row)).toEqual(row)
  })

  it('accepts null address and a closed_at date', () => {
    const row = makeSighting({ address: null, closed_at: '2026-05-11T12:00:00+00:00' })
    expect(parseSighting(row)).toEqual(row)
  })

  it('accepts Postgres timestamps with microseconds and offset', () => {
    const row = makeSighting({ created_at: '2026-05-10T12:00:00.123456+00:00', updated_at: '2026-05-10T12:00:00.123456+00:00' })
    expect(parseSighting(row)).not.toBeNull()
  })

  it.each([
    ['unknown species', { species: 'bird' }],
    ['unknown status', { status: 'found' }],
    ['latitude out of range', { lat: 91 }],
    ['longitude out of range', { lng: -181 }],
    ['latitude as string', { lat: '-34.6' }],
    ['empty id', { id: '' }],
    ['unparseable created_at', { created_at: 'ayer' }],
    ['missing description', { description: undefined }],
  ])('rejects %s', (_name, patch) => {
    expect(parseSighting({ ...makeSighting(), ...patch })).toBeNull()
  })

  it('rejects things that are not objects', () => {
    expect(parseSighting(null)).toBeNull()
    expect(parseSighting('x')).toBeNull()
  })
})

describe('parseSightings', () => {
  it('keeps valid rows and drops invalid ones', () => {
    const good = makeSighting()
    expect(parseSightings([good, { id: 'x' }, null])).toEqual([good])
  })

  it('returns an empty list when the payload is not an array', () => {
    expect(parseSightings(null)).toEqual([])
    expect(parseSightings({ error: 'nope' })).toEqual([])
  })
})

describe('parseDeletedId', () => {
  it('reads the id of a delete payload (only the primary key is sent)', () => {
    expect(parseDeletedId({ id: 'abc' })).toBe('abc')
  })

  it('returns null without an id', () => {
    expect(parseDeletedId({})).toBeNull()
    expect(parseDeletedId(null)).toBeNull()
  })
})
