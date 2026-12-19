import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_PHOTOS, type PhotoResult } from './photos'
import { ReportDialog } from './ReportDialog'
import { FakeMap } from '../test/fakeMaplibre'
import { makeSighting } from '../sightings/testing'
import { SIMILAR_LOOKUP_TIMEOUT_MS } from './similar'
import { makeServices, okPhoto, stubGps } from './testing'

const fallback = { lat: -34.6037, lng: -58.3816 }

beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
  URL.revokeObjectURL = vi.fn()
  stubGps({ latitude: -34.60371, longitude: -58.38162, accuracy: 12 })
})

async function open() {
  const services = makeServices()
  const onClose = vi.fn()
  const onCreated = vi.fn()
  const onDone = vi.fn()
  render(<ReportDialog services={services} theme="light" fallbackCenter={fallback} onClose={onClose} onCreated={onCreated} onDone={onDone} />)
  const user = userEvent.setup()
  await screen.findByText('Usando tu ubicación')
  return { services, onClose, onCreated, onDone, user }
}

const publish = () => screen.getByRole('button', { name: 'Publicar en el mapa' })
const describe_ = async (user: ReturnType<typeof userEvent.setup>, text = 'Perro marrón, collar rojo') =>
  user.type(screen.getByLabelText('Descripción'), text)
const species = (name: string) => screen.getByRole('radio', { name })
const jpg = (name = 'foto.jpg') => new File(['x'], name, { type: 'image/jpeg' })

describe('form', () => {
  it('is a dialog with every field of the design, labelled', async () => {
    await open()
    expect(screen.getByRole('dialog', { name: 'Nuevo avistamiento' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Especie' })).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['Perro', 'Gato', 'Otro'])
    expect(within(screen.getByRole('group', { name: 'Estado' })).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual([
      'Perdido',
      'Herido',
      'Lo tiene alguien',
      'Rescatado',
    ])
    expect(screen.getByLabelText('Descripción')).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar una dirección')).toBeInTheDocument()
  })

  it('offers the camera and the gallery as separate inputs', async () => {
    await open()
    const camera = screen.getByLabelText('Cámara') as HTMLInputElement
    const gallery = screen.getByLabelText('Galería') as HTMLInputElement
    expect(camera).toHaveAttribute('type', 'file')
    expect(camera).toHaveAttribute('accept', 'image/*')
    expect(camera).toHaveAttribute('capture', 'environment')
    expect(gallery).toHaveAttribute('accept', 'image/*')
    expect(gallery).toHaveAttribute('multiple')
    expect(gallery).not.toHaveAttribute('capture')
  })

  it('starts with the status "Perdido" and no species chosen', async () => {
    await open()
    expect(screen.getByRole('radio', { name: 'Perdido' })).toBeChecked()
    for (const name of ['Perro', 'Gato', 'Otro']) expect(species(name)).not.toBeChecked()
  })

  it('counts the description characters', async () => {
    const { user } = await open()
    await describe_(user, 'Gato')
    expect(screen.getByText('4/1000')).toBeInTheDocument()
  })
})

describe('validation', () => {
  it('shows a clear error under each empty field and sends nothing', async () => {
    const { services, user, onCreated } = await open()
    await user.click(publish())
    expect(screen.getByText('Elegí qué animal viste.')).toBeInTheDocument()
    expect(screen.getByText('Escribí una descripción.')).toBeInTheDocument()
    expect(screen.queryByText('Elegí el estado del animal.')).not.toBeInTheDocument() // status has a default
    expect(screen.getByLabelText('Descripción')).toHaveAttribute('aria-invalid', 'true')
    expect(services.actions.created).toEqual([])
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('asks to mark the spot when there is no location', async () => {
    stubGps({ errorCode: 1 })
    const services = makeServices()
    render(<ReportDialog services={services} theme="light" fallbackCenter={fallback} onClose={vi.fn()} onCreated={vi.fn()} onDone={vi.fn()} />)
    const user = userEvent.setup()
    await screen.findByText('No pudimos usar tu ubicación')
    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    expect(screen.getByText('Marcá en el mapa dónde lo viste.')).toBeInTheDocument()
    expect(services.actions.created).toEqual([])
  })

  it('does not accept an unconfirmed (inaccurate) GPS location', async () => {
    stubGps({ latitude: -34.6, longitude: -58.4, accuracy: 300 })
    const services = makeServices()
    render(<ReportDialog services={services} theme="light" fallbackCenter={fallback} onClose={vi.fn()} onCreated={vi.fn()} onDone={vi.fn()} />)
    const user = userEvent.setup()
    await screen.findByText('Ubicación poco precisa')
    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    expect(screen.getByText('Marcá en el mapa dónde lo viste.')).toBeInTheDocument()
    expect(services.actions.created).toEqual([])
  })

  it('rejects a description over 1000 characters', async () => {
    const { user } = await open()
    await user.click(species('Perro'))
    await user.click(screen.getByLabelText('Descripción'))
    await user.paste('a'.repeat(1001))
    await user.click(publish())
    expect(screen.getByText('La descripción puede tener hasta 1000 caracteres.')).toBeInTheDocument()
  })

  it('clears an error once the field is fixed and published again', async () => {
    const { user, onDone } = await open()
    await user.click(publish())
    await user.click(species('Gato'))
    await describe_(user)
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(screen.queryByText('Escribí una descripción.')).not.toBeInTheDocument()
  })
})

describe('"Usar mi ubicación" with a poor fix', () => {
  /** GPS that answers from `reply`, which the test can change between presses. */
  function movingGps(reply: { latitude: number; longitude: number; accuracy: number }) {
    const state = { reply }
    vi.stubGlobal('navigator', {
      geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: state.reply }) },
    })
    return state
  }

  it('does not publish the previous spot while the map shows the new, unconfirmed one', async () => {
    const gps = movingGps({ latitude: -34.60371, longitude: -58.38162, accuracy: 10 })
    const { services, user, onDone } = await open()
    await user.click(species('Perro'))
    await describe_(user)

    gps.reply = { latitude: -34.7, longitude: -58.5, accuracy: 400 }
    await user.click(screen.getByRole('button', { name: 'Usar mi ubicación' }))
    await screen.findByText('Ubicación poco precisa')
    await user.click(publish())
    expect(screen.getByText('Marcá en el mapa dónde lo viste.')).toBeInTheDocument()
    expect(services.actions.created).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Usar esta ubicación' }))
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created[0]).toMatchObject({ lat: -34.7, lng: -58.5 })
  })

  it('publishes where the user moved the map instead, once they adjust it', async () => {
    const gps = movingGps({ latitude: -34.60371, longitude: -58.38162, accuracy: 10 })
    const { services, user, onDone } = await open()
    await user.click(species('Perro'))
    await describe_(user)
    gps.reply = { latitude: -34.7, longitude: -58.5, accuracy: 400 }
    await user.click(screen.getByRole('button', { name: 'Usar mi ubicación' }))
    await screen.findByText('Ubicación poco precisa')
    const map = FakeMap.instances[0]
    map.center = { lng: -58.51, lat: -34.71 }
    act(() => map.emit('moveend', { originalEvent: {} }))
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created[0]).toMatchObject({ lat: -34.71, lng: -58.51 })
  })
})

describe('publishing', () => {
  it('creates the sighting with the exact point and the address of the ROUNDED point, then closes the flow', async () => {
    const { services, user, onCreated, onDone } = await open()
    await user.click(species('Gato'))
    await user.click(screen.getByRole('radio', { name: 'Herido' }))
    await describe_(user, '  Gata gris, herida  ')
    await user.click(publish())

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toEqual([
      { species: 'cat', status: 'injured', description: 'Gata gris, herida', address: 'Av. Mitre 1200, Avellaneda', lat: -34.60371, lng: -58.38162 },
    ])
    expect(services.reverseCalls).toEqual([{ lat: -34.6035, lng: -58.3815 }])
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalledWith(onCreated.mock.calls[0][0])
  })

  it('uploads the re-encoded photos after creating the sighting and records them', async () => {
    const { services, user, onDone } = await open()
    await user.upload(screen.getByLabelText('Cámara'), jpg('a.jpg'))
    await user.upload(screen.getByLabelText('Galería'), [jpg('b.jpg'), jpg('c.jpg')])
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(3))
    expect(services.encodePhoto).toHaveBeenCalledTimes(3)

    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalled())

    expect(services.actions.uploads).toHaveLength(3)
    expect(services.actions.uploads.every((u) => /^user-1\/[^/]+\/[0-9a-f-]{36}\.webp$/.test(u.path) && u.contentType === 'image/webp')).toBe(true)
    expect(services.actions.rows.map((r) => r.position)).toEqual([0, 1, 2])
  })

  it('removes a photo before publishing', async () => {
    const { services, user, onDone } = await open()
    await user.upload(screen.getByLabelText('Galería'), [jpg('a.jpg'), jpg('b.jpg')])
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2))
    await user.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    expect(screen.getAllByRole('img')).toHaveLength(1)
    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(services.actions.uploads).toHaveLength(1)
  })

  it(`keeps ${MAX_PHOTOS} photos at most and says so`, async () => {
    const { user } = await open()
    await user.upload(screen.getByLabelText('Galería'), Array.from({ length: MAX_PHOTOS + 1 }, (_, i) => jpg(`f${i}.jpg`)))
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(MAX_PHOTOS))
    expect(screen.getByText(`Podés subir hasta ${MAX_PHOTOS} fotos por reporte.`)).toBeInTheDocument()
    expect(screen.getByLabelText('Cámara')).toBeDisabled()
    expect(screen.getByLabelText('Galería')).toBeDisabled()
  })

  it('tells why a photo was left out', async () => {
    const { services, user } = await open()
    services.encodePhoto.mockImplementationOnce(async (): Promise<PhotoResult> => ({ ok: false, reason: 'not_an_image' }))
    await user.upload(screen.getByLabelText('Galería'), jpg('rota.jpg'))
    expect(await screen.findByText('No pudimos leer "rota.jpg". Probá con otra foto.')).toBeInTheDocument()
    expect(screen.queryAllByRole('img')).toHaveLength(0)
  })

  it('waits for photos that are still being prepared instead of publishing without them', async () => {
    const { services, user } = await open()
    let finish: (r: PhotoResult) => void = () => {}
    services.encodePhoto.mockImplementationOnce(() => new Promise<PhotoResult>((resolve) => (finish = resolve)))
    await user.upload(screen.getByLabelText('Cámara'), jpg())
    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    expect(screen.getByText('Esperá un momento: todavía estamos preparando las fotos.')).toBeInTheDocument()
    expect(services.actions.created).toEqual([])
    await act(async () => finish(okPhoto()))
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(1))
  })

  it('disables the actions while publishing and does not publish twice', async () => {
    const { services, user, onDone } = await open()
    let release: () => void = () => {}
    services.actions.createGate = new Promise<void>((resolve) => (release = resolve))
    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    const busy = screen.getByRole('button', { name: 'Publicando…' })
    expect(busy).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Volver' })).toBeDisabled()
    await user.click(busy)
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    release()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
  })
})

describe('failures never lose the report', () => {
  it('when the sighting cannot be created it keeps the form and lets the user try again, with one address lookup', async () => {
    const { services, user, onCreated, onDone } = await open()
    services.actions.createError = new Error('offline')
    await user.upload(screen.getByLabelText('Cámara'), jpg())
    await user.click(species('Perro'))
    await describe_(user, 'Perro con collar')
    await user.click(publish())

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos publicar el reporte. Revisá tu conexión e intentá de nuevo. Tu descripción y tus fotos siguen acá.')
    expect(screen.getByLabelText('Descripción')).toHaveValue('Perro con collar')
    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(onCreated).not.toHaveBeenCalled()
    expect(publish()).toBeEnabled()

    services.actions.createError = null
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
    expect(services.reverseCalls).toHaveLength(1)
    expect(services.actions.uploads).toHaveLength(1)
  })

  it('publishes the edits made after a failed create (location, photos, species, status, description)', async () => {
    const { services, user, onDone } = await open()
    services.actions.createError = new Error('offline')
    await user.click(species('Perro'))
    await describe_(user, 'primera')
    await user.click(publish())
    await screen.findByRole('alert')

    services.actions.createError = null
    await user.clear(screen.getByLabelText('Descripción'))
    await describe_(user, 'corregida')
    await user.click(species('Gato'))
    await user.click(screen.getByRole('radio', { name: 'Herido' }))
    await user.upload(screen.getByLabelText('Galería'), [jpg('a.jpg')])
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(1))
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
    expect(services.actions.created[0]).toMatchObject({ description: 'corregida', species: 'cat', status: 'injured' })
    expect(services.actions.uploads).toHaveLength(1)
  })

  it('looks the address up again when the spot moved to another ~50 m cell after a failed create', async () => {
    const { services, user, onDone } = await open()
    services.actions.createError = new Error('offline')
    await user.click(species('Perro'))
    await describe_(user)
    await user.click(publish())
    await screen.findByRole('alert')
    expect(services.reverseCalls).toEqual([{ lat: -34.6035, lng: -58.3815 }])

    services.actions.createError = null
    services.reverseAddress = 'Otra calle 10'
    const map = FakeMap.instances[0]
    map.center = { lng: -58.45, lat: -34.7 }
    act(() => map.emit('moveend', { originalEvent: {} }))
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.reverseCalls).toEqual([
      { lat: -34.6035, lng: -58.3815 },
      { lat: -34.7, lng: -58.45 },
    ])
    expect(services.actions.created[0]).toMatchObject({ lat: -34.7, lng: -58.45, address: 'Otra calle 10' })
  })

  async function publishWithFailingUpload() {
    const ctx = await open()
    ctx.services.actions.uploadFails = () => true
    await ctx.user.upload(screen.getByLabelText('Galería'), [jpg('a.jpg'), jpg('b.jpg')])
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2))
    await ctx.user.click(species('Perro'))
    await describe_(ctx.user)
    await ctx.user.click(publish())
    await screen.findByText('Tu reporte ya está en el mapa')
    return ctx
  }

  it('when photos fail to upload it says the report is published, counts what failed and offers a retry', async () => {
    const { services, onCreated, onDone } = await publishWithFailingUpload()
    expect(screen.getByText('No pudimos subir 2 fotos. Probá de nuevo cuando tengas mejor conexión.')).toBeInTheDocument()
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
    expect(services.actions.created).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Reintentar subida' })).toBeInTheDocument()
  })

  it('retrying uploads only what is missing and then finishes', async () => {
    const { services, user, onCreated, onDone } = await publishWithFailingUpload()
    services.actions.uploadFails = () => false
    await user.click(screen.getByRole('button', { name: 'Reintentar subida' }))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
    expect(services.actions.uploads).toHaveLength(2)
    expect(services.actions.rows).toHaveLength(2)
    expect(onCreated).toHaveBeenCalledTimes(1)
  })

  it('a retry that fails again keeps the panel and the remaining count', async () => {
    const { services, user, onDone } = await publishWithFailingUpload()
    services.actions.uploadFails = () => services.actions.uploads.length >= 1
    await user.click(screen.getByRole('button', { name: 'Reintentar subida' }))
    expect(await screen.findByText('No pudimos subir 1 foto. Probá de nuevo cuando tengas mejor conexión.')).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('"Seguir sin esas fotos" leaves the published report as it is', async () => {
    const { user, onDone } = await publishWithFailingUpload()
    await user.click(screen.getByRole('button', { name: 'Seguir sin esas fotos' }))
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})

describe('closing', () => {
  it('goes back with the back button and with Escape', async () => {
    const { user, onClose } = await open()
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('moves the focus into the dialog on open', async () => {
    await open()
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
  })
})

describe('own similar reports (T12)', () => {
  const HOUR = 3_600_000
  const own = (over: Parameters<typeof makeSighting>[0] = {}) =>
    makeSighting({ author_id: 'user-1', species: 'dog', lat: -34.6035, lng: -58.3815, created_at: new Date(Date.now() - 2 * HOUR).toISOString(), ...over })

  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.click(species('Perro'))
    await describe_(user)
  }

  it('asks the lookup for own open sightings of the same species in the last 24 h within 300 m of the point', async () => {
    const { services, user, onDone } = await open()
    await fill(user)
    const before = Date.now()
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(services.similarCalls).toHaveLength(1)
    const [query] = services.similarCalls
    expect(query).toMatchObject({ species: 'dog', lat: -34.60371, lng: -58.38162, radiusM: 300 })
    expect(Math.abs(Date.parse(query.since) - (before - 24 * HOUR))).toBeLessThan(5_000)
  })

  it('shows each similar report with photo, status, age and distance and publishes nothing yet', async () => {
    const { services, user, onCreated, onDone } = await open()
    const similar = own({ status: 'injured' })
    services.similarRows = [similar]
    services.actions.photos.set(similar.id, [{ id: 'p1', url: 'https://files.test/foto.webp', position: 0 }])
    await fill(user)
    await user.click(publish())

    const panel = await screen.findByRole('region', { name: 'Ya tenés reportes parecidos' })
    expect(panel).toHaveTextContent('Herido')
    expect(panel).toHaveTextContent('hace 2 h')
    expect(panel).toHaveTextContent('a 30 m')
    expect(await within(panel).findByRole('img')).toHaveAttribute('src', 'https://files.test/foto.webp')
    expect(services.actions.created).toEqual([])
    expect(onCreated).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('publishes once every similar report is confirmed as "Es otro animal"', async () => {
    const { services, user, onDone } = await open()
    services.similarRows = [own({ status: 'lost' }), own({ status: 'injured', lat: -34.6045 })]
    await fill(user)
    await user.click(publish())
    await screen.findByRole('region', { name: 'Ya tenés reportes parecidos' })

    await user.click(screen.getAllByRole('button', { name: 'Es otro animal' })[0])
    expect(services.actions.created).toEqual([])
    expect(screen.getAllByRole('button', { name: 'Es otro animal' })).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Es otro animal' }))

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
    expect(services.similarCalls).toHaveLength(1)
  })

  it('"Es el mismo → ver ese reporte" opens that sighting, discards the draft and publishes nothing', async () => {
    const { services, user, onCreated, onDone } = await open()
    const similar = own()
    services.similarRows = [similar]
    await fill(user)
    await user.click(publish())
    expect(await screen.findByText(/descartamos este borrador/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Es el mismo → ver ese reporte' }))

    expect(onCreated).toHaveBeenCalledWith(similar)
    expect(onDone).toHaveBeenCalledWith(similar)
    expect(services.actions.created).toEqual([])
    expect(services.reverseCalls).toEqual([])
  })

  it('"Volver al formulario" keeps what was typed and never blocks publishing again', async () => {
    const { services, user, onDone } = await open()
    services.similarRows = [own()]
    await fill(user)
    await user.click(publish())
    await screen.findByRole('region', { name: 'Ya tenés reportes parecidos' })
    await user.click(screen.getByRole('button', { name: 'Volver al formulario' }))

    expect(screen.getByLabelText('Descripción')).toHaveValue('Perro marrón, collar rojo')
    expect(screen.queryByRole('region', { name: 'Ya tenés reportes parecidos' })).not.toBeInTheDocument()
    services.similarRows = []
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
  })

  it('ignores closed, other-species, older than 24 h and farther than 300 m sightings', async () => {
    const { services, user, onDone } = await open()
    services.similarRows = [
      own({ closed_at: new Date().toISOString() }),
      own({ species: 'cat' }),
      own({ created_at: new Date(Date.now() - 25 * HOUR).toISOString() }),
      own({ lat: -34.6035 + 0.004 }), // ~445 m
    ]
    await fill(user)
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
  })

  it('lists the nearest first', async () => {
    const { services, user } = await open()
    services.similarRows = [own({ description: 'lejos', lat: -34.6035 + 0.002 }), own({ description: 'cerca', lat: -34.6035 + 0.0005 })]
    await fill(user)
    await user.click(publish())
    const panel = await screen.findByRole('region', { name: 'Ya tenés reportes parecidos' })
    const distances = within(panel).getAllByText(/^a \d+ m$/).map((node) => node.textContent)
    expect(distances).toEqual(['a 80 m', 'a 250 m'])
  })

  it('publishes as today when the lookup fails', async () => {
    const { services, user, onDone } = await open()
    services.similarError = new Error('offline')
    await fill(user)
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.actions.created).toHaveLength(1)
  })

  it('publishes as today when the lookup never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { services, user, onDone } = await open()
      services.similarHangs = true
      await fill(user)
      await user.click(publish())
      expect(onDone).not.toHaveBeenCalled()
      await act(async () => vi.advanceTimersByTime(SIMILAR_LOOKUP_TIMEOUT_MS))
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
      expect(services.actions.created).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not ask again after the user confirmed and the create failed', async () => {
    const { services, user, onDone } = await open()
    services.similarRows = [own()]
    services.actions.createError = new Error('offline')
    await fill(user)
    await user.click(publish())
    await user.click(await screen.findByRole('button', { name: 'Es otro animal' }))
    await screen.findByText(/No pudimos publicar el reporte/)

    services.actions.createError = null
    await user.click(publish())
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(services.similarCalls).toHaveLength(1)
    expect(services.actions.created).toHaveLength(1)
  })
})

describe('leaving with unsaved work (B9)', () => {
  it.each([
    ['Volver', (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Volver' }))],
    ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('asks before discarding typed text (%s)', async (_name, leaveWith) => {
    const { user, onClose } = await open()
    await describe_(user, 'Perro')
    await leaveWith(user)

    const confirm = screen.getByRole('alertdialog', { name: '¿Descartar el reporte?' })
    expect(within(confirm).getByRole('button', { name: 'Seguir editando' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()

    await user.click(within(confirm).getByRole('button', { name: 'Seguir editando' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Descripción')).toHaveValue('Perro')
    expect(onClose).not.toHaveBeenCalled()

    await leaveWith(user)
    await user.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('asks before discarding photos', async () => {
    const { user, onClose } = await open()
    await user.upload(screen.getByLabelText('Galería'), jpg())
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(1))
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    expect(screen.getByRole('alertdialog', { name: '¿Descartar el reporte?' })).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('Escape on the question means "Seguir editando"', async () => {
    const { user, onClose } = await open()
    await describe_(user, 'Perro')
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('leaves without asking when the form is empty again', async () => {
    const { user, onClose } = await open()
    await describe_(user, 'Perro')
    await user.clear(screen.getByLabelText('Descripción'))
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('address suggestions by proximity (B7), through the form', () => {
  it('lists the suggestion nearest to the spot of the report first', async () => {
    const { services, user } = await open() // the GPS fix is in Buenos Aires
    services.suggestions = [
      { label: 'AV MITRE 1200, La Capital, Santa Fe', lat: -31.49, lng: -60.73 },
      { label: 'AV MITRE 1200, Avellaneda, Buenos Aires', lat: -34.66, lng: -58.36 },
    ]
    await user.type(screen.getByLabelText('Buscar una dirección'), 'Av Mitre 1200')
    const list = await screen.findByRole('list', { name: 'Direcciones sugeridas' })
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'AV MITRE 1200, Avellaneda, Buenos Aires',
      'AV MITRE 1200, La Capital, Santa Fe',
    ])
  })
})
