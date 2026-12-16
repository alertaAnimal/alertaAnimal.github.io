import { describe, expect, it, vi } from 'vitest'
import { FakeActions } from '../sightings/testing'
import type { ReverseGeocoder } from './geocoding'
import { runPublish, startPublish, type PublishDeps } from './publish'
import type { ReportData } from './validation'

const data: ReportData = { species: 'cat', status: 'injured', description: 'Gata gris, herida', lat: -34.60371, lng: -58.38162 }
const blob = (name: string) => new Blob([name], { type: 'image/webp' })
const photos = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `photo-${i + 1}`, blob: blob(`p${i + 1}`), contentType: 'image/webp', ext: 'webp' as const }))

function setup(reverse: ReverseGeocoder['reverse'] = async () => 'Av. Mitre 1200, Avellaneda') {
  const actions = new FakeActions()
  const reverseSpy = vi.fn(reverse)
  const deps: PublishDeps = { actions, reverse: { reverse: reverseSpy } }
  return { actions, reverseSpy, deps }
}

describe('startPublish', () => {
  it('starts clean without a previous attempt', () => {
    const state = startPublish(data, photos(1))
    expect(state).toMatchObject({ data, address: undefined, sighting: null })
  })

  it('keeps the looked-up address of a failed attempt while the rounded point is the same', () => {
    const previous = { ...startPublish(data, []), address: 'Av. Mitre 1200' }
    // 0.0001 degrees away: still the same ~50 m cell
    const next = startPublish({ ...data, lat: data.lat + 0.0001 }, photos(1), previous)
    expect(next.address).toBe('Av. Mitre 1200')
    expect(next.photos).toHaveLength(1)
    expect(next.data.lat).toBe(data.lat + 0.0001)
  })

  it('keeps a looked-up "no address" too (one lookup per spot)', () => {
    const previous = { ...startPublish(data, []), address: null }
    expect(startPublish(data, [], previous).address).toBeNull()
  })

  it('looks up again when the rounded point changed', () => {
    const previous = { ...startPublish(data, []), address: 'Av. Mitre 1200' }
    expect(startPublish({ ...data, lat: -34.7 }, [], previous).address).toBeUndefined()
  })

  it('never reuses the old data, photos or sighting', () => {
    const previous = { ...startPublish(data, photos(2)), address: 'x' }
    const next = startPublish({ ...data, description: 'nueva' }, [], previous)
    expect(next.data.description).toBe('nueva')
    expect(next.photos).toEqual([])
    expect(next.sighting).toBeNull()
  })
})

describe('runPublish', () => {
  it('geocodes the ROUNDED point once, creates the sighting with the exact point, uploads and records the photos', async () => {
    const { actions, reverseSpy, deps } = setup()
    const outcome = await runPublish(deps, startPublish(data, photos(2)))

    expect(outcome.kind).toBe('done')
    expect(reverseSpy).toHaveBeenCalledTimes(1)
    expect(reverseSpy).toHaveBeenCalledWith({ lat: -34.6035, lng: -58.3815 })

    expect(actions.created).toEqual([{ ...data, address: 'Av. Mitre 1200, Avellaneda' }])
    const sighting = outcome.state.sighting!
    expect(actions.uploads.map((u) => u.path)).toEqual([
      `${sighting.author_id}/${sighting.id}/photo-1.webp`,
      `${sighting.author_id}/${sighting.id}/photo-2.webp`,
    ])
    expect(actions.uploads.every((u) => u.contentType === 'image/webp')).toBe(true)
    expect(actions.rows).toEqual([
      { sightingId: sighting.id, path: actions.uploads[0].path, position: 0 },
      { sightingId: sighting.id, path: actions.uploads[1].path, position: 1 },
    ])
  })

  it('uses the jpg extension for JPEG photos', async () => {
    const { actions, deps } = setup()
    await runPublish(deps, startPublish(data, [{ id: 'p', blob: blob('p'), contentType: 'image/jpeg', ext: 'jpg' }]))
    expect(actions.uploads[0].path).toMatch(/\/p\.jpg$/)
    expect(actions.uploads[0].contentType).toBe('image/jpeg')
  })

  it('publishes without photos', async () => {
    const { actions, deps } = setup()
    const outcome = await runPublish(deps, startPublish(data, []))
    expect(outcome.kind).toBe('done')
    expect(actions.uploads).toEqual([])
    expect(actions.rows).toEqual([])
  })

  it('publishes without an address when the reverse lookup fails', async () => {
    const { actions, deps } = setup(async () => {
      throw new Error('429')
    })
    const outcome = await runPublish(deps, startPublish(data, []))
    expect(outcome.kind).toBe('done')
    expect(actions.created[0].address).toBeNull()
  })

  it('publishes without an address when there is none for that point', async () => {
    const { actions, deps } = setup(async () => null)
    await runPublish(deps, startPublish(data, []))
    expect(actions.created[0].address).toBeNull()
  })

  it('keeps the draft when the sighting cannot be created, and a retry reuses the address (one lookup per report)', async () => {
    const { actions, reverseSpy, deps } = setup()
    actions.createError = new Error('offline')
    const first = await runPublish(deps, startPublish(data, photos(1)))
    expect(first.kind).toBe('create_failed')
    expect(first.state.sighting).toBeNull()
    expect(actions.uploads).toEqual([])

    actions.createError = null
    const second = await runPublish(deps, first.state)
    expect(second.kind).toBe('done')
    expect(actions.created).toHaveLength(1)
    expect(reverseSpy).toHaveBeenCalledTimes(1)
    expect(actions.created[0].address).toBe('Av. Mitre 1200, Avellaneda')
    expect(actions.uploads).toHaveLength(1)
  })

  it('does not look the address up again on retry even when there was none', async () => {
    const { actions, reverseSpy, deps } = setup(async () => null)
    actions.createError = new Error('offline')
    const first = await runPublish(deps, startPublish(data, []))
    actions.createError = null
    await runPublish(deps, first.state)
    expect(reverseSpy).toHaveBeenCalledTimes(1)
  })

  it('never loses the report when an upload fails: reports it, keeps going, and a retry sends only what is missing', async () => {
    const { actions, deps } = setup()
    actions.uploadFails = (upload) => upload.path.endsWith('photo-2.webp')
    const first = await runPublish(deps, startPublish(data, photos(3)))

    expect(first.kind).toBe('photos_failed')
    expect(first.kind === 'photos_failed' && first.failed).toBe(1)
    expect(first.state.sighting).not.toBeNull()
    expect(actions.created).toHaveLength(1)
    expect(actions.rows.map((r) => r.position)).toEqual([0, 2])

    actions.uploadFails = () => false
    const uploadsBefore = actions.uploads.length
    const second = await runPublish(deps, first.state)
    expect(second.kind).toBe('done')
    expect(actions.created).toHaveLength(1)
    expect(actions.uploads.length).toBe(uploadsBefore + 1)
    expect(actions.uploads.at(-1)!.path).toMatch(/photo-2\.webp$/)
    expect(actions.rows.map((r) => r.position)).toEqual([0, 2, 1])
  })

  it('retries only the row when the file was uploaded but its row failed', async () => {
    const { actions, deps } = setup()
    actions.rowFails = () => true
    const first = await runPublish(deps, startPublish(data, photos(1)))
    expect(first.kind).toBe('photos_failed')
    expect(actions.uploads).toHaveLength(1)

    actions.rowFails = () => false
    const second = await runPublish(deps, first.state)
    expect(second.kind).toBe('done')
    expect(actions.uploads).toHaveLength(1)
    expect(actions.rows).toHaveLength(1)
  })

  it('keeps failing honestly: a second failed retry is still photos_failed with the same count', async () => {
    const { actions, deps } = setup()
    actions.uploadFails = () => true
    const first = await runPublish(deps, startPublish(data, photos(2)))
    const second = await runPublish(deps, first.state)
    expect(second.kind).toBe('photos_failed')
    expect(second.kind === 'photos_failed' && second.failed).toBe(2)
    expect(actions.created).toHaveLength(1)
  })

  it('does not change the state it was given', async () => {
    const { deps } = setup()
    const state = startPublish(data, photos(1))
    await runPublish(deps, state)
    expect(state.sighting).toBeNull()
    expect(state.photos[0].uploaded).toBe(false)
  })
})
