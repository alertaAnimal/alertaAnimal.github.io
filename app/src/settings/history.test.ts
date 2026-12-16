import { describe, expect, it } from 'vitest'
import { makeSighting } from '../sightings/testing'
import { COMMENT_SNIPPET_MAX, DELETED_LABEL, commentEntries, formatDate, sightingEntries, snippet, type OwnComment } from './history'

const comment = (overrides: Partial<OwnComment> = {}): OwnComment => ({
  id: 'c1',
  sighting_id: 's1',
  body: 'Lo vi en la plaza',
  created_at: '2026-05-10T12:00:00.000Z',
  deleted_at: null,
  sighting: makeSighting({ id: 's1' }),
  ...overrides,
})

describe('formatDate', () => {
  it('writes the date in es-AR, short month', () => {
    expect(formatDate('2026-05-10T12:00:00.000Z')).toBe('10 de may de 2026')
  })
})

describe('snippet', () => {
  it('keeps short text as is, collapsing whitespace', () => {
    expect(snippet('  hola\n  mundo ', 20)).toBe('hola mundo')
  })

  it('cuts long text at the limit and adds an ellipsis', () => {
    const text = 'a'.repeat(100)
    const result = snippet(text, COMMENT_SNIPPET_MAX)
    expect(result).toBe(`${'a'.repeat(COMMENT_SNIPPET_MAX)}…`)
  })
})

describe('sightingEntries', () => {
  it('lists open and closed sightings, newest first', () => {
    const old = makeSighting({ description: 'Viejo', created_at: '2026-05-01T12:00:00.000Z' })
    const recent = makeSighting({ description: 'Nuevo', created_at: '2026-05-09T12:00:00.000Z', closed_at: '2026-05-10T12:00:00.000Z', status: 'rescued' })
    const entries = sightingEntries([old, recent])
    expect(entries.map((entry) => entry.sighting.description)).toEqual(['Nuevo', 'Viejo'])
    expect(entries.map((entry) => entry.closed)).toEqual([true, false])
  })

  it('carries what the list shows: status, date and address', () => {
    const [entry] = sightingEntries([makeSighting({ status: 'injured', address: 'Av. Mitre 1200', created_at: '2026-05-10T12:00:00.000Z' })])
    expect(entry.sighting.status).toBe('injured')
    expect(entry.date).toBe('10 de may de 2026')
    expect(entry.place).toBe('Av. Mitre 1200')
  })

  it('falls back to the description when there is no address', () => {
    const [entry] = sightingEntries([makeSighting({ address: null, description: 'Perro marrón con collar rojo' })])
    expect(entry.place).toBe('Perro marrón con collar rojo')
  })
})

describe('commentEntries', () => {
  it('lists comments newest first with a snippet, the date and the sighting they belong to', () => {
    const entries = commentEntries([
      comment({ id: 'a', created_at: '2026-05-01T12:00:00.000Z', body: 'x'.repeat(200) }),
      comment({ id: 'b', created_at: '2026-05-09T12:00:00.000Z' }),
    ])
    expect(entries.map((entry) => entry.id)).toEqual(['b', 'a'])
    expect(entries[1].text).toBe(`${'x'.repeat(COMMENT_SNIPPET_MAX)}…`)
    expect(entries[0].date).toBe('9 de may de 2026')
    expect(entries[0].sightingLabel).toBe('Perro · Av. Mitre 1200')
  })

  it('shows a deleted comment as deleted, not its placeholder text', () => {
    const [entry] = commentEntries([comment({ body: '[comentario eliminado]', deleted_at: '2026-05-10T13:00:00.000Z' })])
    expect(entry.deleted).toBe(true)
    expect(entry.text).toBe(DELETED_LABEL)
    expect(DELETED_LABEL).toBe('Comentario eliminado')
  })

  it('opens only comments whose sighting is open', () => {
    const open = comment({ id: 'o' })
    const closed = comment({ id: 'c', sighting: makeSighting({ closed_at: '2026-05-10T13:00:00.000Z' }) })
    const missing = comment({ id: 'm', sighting: null })
    const byId = Object.fromEntries(commentEntries([open, closed, missing]).map((entry) => [entry.id, entry]))
    expect(byId.o.openable).toBe(open.sighting)
    expect(byId.c.openable).toBeNull()
    expect(byId.m.openable).toBeNull()
  })

  it('names a sighting without address by its description', () => {
    const [entry] = commentEntries([comment({ sighting: makeSighting({ address: null, description: 'Gata gris' , species: 'cat' }) })])
    expect(entry.sightingLabel).toBe('Gato · Gata gris')
  })

  it('has a label for a comment whose sighting cannot be read', () => {
    const [entry] = commentEntries([comment({ sighting: null })])
    expect(entry.sightingLabel).toBe('Avistamiento no disponible')
  })
})
