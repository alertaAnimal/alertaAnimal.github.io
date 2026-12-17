import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FakeAuth } from './auth/testing'
import { makeServices, stubGps, type FakeServices } from './report/testing'
import { FakeSightingsSource, makeSighting } from './sightings/testing'
import { FakeMap } from './test/fakeMaplibre'
import { locateAt } from './test/geolocation'

function stubMedia(desktop: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desktop && query === '(min-width: 900px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

beforeEach(() => {
  localStorage.clear()
  stubMedia(false)
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`)
  URL.revokeObjectURL = vi.fn()
})

type Options = { auth?: FakeAuth; services?: FakeServices; rows?: ReturnType<typeof makeSighting>[] }

/** The app map is the first map created; the report form creates a second one. */
const appMap = () => FakeMap.instances[0]
const pinIds = () => (appMap().getSource('sightings')!.data as { features: { properties: { id: string } }[] }).features.map((f) => f.properties.id)

async function renderApp({ auth = new FakeAuth(), services = makeServices(), rows = [] }: Options = {}) {
  const source = new FakeSightingsSource()
  source.rows = rows
  render(<App source={source} auth={auth} report={services} />)
  act(() => {
    appMap().emit('style.load')
    appMap().emit('moveend')
    source.setStatus('connected')
  })
  return { source, auth, services, user: userEvent.setup() }
}

const reportButton = () => screen.getByRole('button', { name: 'Reportar avistamiento' })

async function fillAndPublish(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText('Usando tu ubicación')
  await user.click(screen.getByRole('radio', { name: 'Gato' }))
  await user.type(screen.getByLabelText('Descripción'), 'Gata gris, asustada')
  await user.click(screen.getByRole('button', { name: 'Publicar en el mapa' }))
}

describe('the report action', () => {
  it('is a floating button over the map on phones', async () => {
    await renderApp()
    expect(within(screen.getByRole('main')).getByRole('button', { name: 'Reportar avistamiento' })).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: 'Reportar avistamiento' })).not.toBeInTheDocument()
  })

  it('is in the top bar on desktop', async () => {
    stubMedia(true)
    await renderApp()
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Reportar avistamiento' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'Reportar avistamiento' })).not.toBeInTheDocument()
  })

  it('opens the form straight away for a signed-in user', async () => {
    stubGps({ errorCode: 1 })
    const { user } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    await user.click(reportButton())
    expect(screen.getByRole('dialog', { name: 'Nuevo avistamiento' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Ingresar' })).not.toBeInTheDocument()
  })

  it('shows the sign-in sheet first to a signed-out user, then continues to the form once signed in', async () => {
    stubGps({ errorCode: 1 })
    const { user } = await renderApp()
    await user.click(reportButton())
    expect(screen.getByRole('dialog', { name: 'Ingresar' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Nuevo avistamiento' })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), 'Ana Test')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('dialog', { name: 'Nuevo avistamiento' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Ingresar' })).not.toBeInTheDocument()
  })

  it('does not open the form when the visitor dismisses the sign-in sheet', async () => {
    const { user } = await renderApp()
    await user.click(reportButton())
    await user.click(screen.getByRole('button', { name: 'Mirar el mapa sin cuenta' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not open the form later if the visitor dismissed the sheet and then signs in from the top bar', async () => {
    const { user } = await renderApp()
    await user.click(reportButton())
    await user.click(screen.getByRole('button', { name: 'Mirar el mapa sin cuenta' }))
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Ingresar' }))
    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), 'Ana Test')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('explains that data is not configured when there is no Supabase', async () => {
    const source = new FakeSightingsSource()
    render(<App source={source} auth={null} report={null} />)
    const user = userEvent.setup()
    await user.click(reportButton())
    expect(within(screen.getByRole('dialog', { name: 'Ingresar' })).getByRole('status')).toHaveTextContent('Datos no configurados')
  })

  it('closes the form with the back button and leaves the map as it was', async () => {
    stubGps({ errorCode: 1 })
    const { user } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    await user.click(reportButton())
    await user.click(screen.getByRole('button', { name: 'Volver' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(reportButton()).toHaveFocus()
  })
})

describe('publishing from the app', () => {
  it('puts the new pin on the map right away and opens its detail', async () => {
    stubGps({ latitude: -34.60371, longitude: -58.38162, accuracy: 10 })
    const { user, services } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    await user.click(reportButton())
    await fillAndPublish(user)

    const detail = await screen.findByRole('dialog', { name: 'Detalle del avistamiento' })
    expect(within(detail).getByText('Gata gris, asustada')).toBeInTheDocument()
    expect(within(detail).getByText('Gato')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Nuevo avistamiento' })).not.toBeInTheDocument()
    await waitFor(() => expect(pinIds()).toHaveLength(1))
    expect(services.actions.created).toHaveLength(1)
    // the map flies to the rounded location of the new sighting
    expect(appMap().flyTo).toHaveBeenCalledWith({ center: [-58.3815, -34.6035], zoom: 16 })
  })

  it('shows the photos in the detail of the published sighting', async () => {
    stubGps({ latitude: -34.60371, longitude: -58.38162, accuracy: 10 })
    const { user, services } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    services.actions.listPhotos = async () => [{ id: 'p1', url: 'https://files.test/p1.webp', position: 0 }]
    await user.click(reportButton())
    await fillAndPublish(user)
    expect(await screen.findByRole('img', { name: 'Foto 1 del avistamiento' })).toHaveAttribute('src', 'https://files.test/p1.webp')
  })

  it('shows the pin even while a photo upload is still to be retried', async () => {
    stubGps({ latitude: -34.60371, longitude: -58.38162, accuracy: 10 })
    const { user, services } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    services.actions.uploadFails = () => true
    await user.click(reportButton())
    await user.upload(screen.getByLabelText('Cámara'), new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(1))
    await fillAndPublish(user)
    await screen.findByText('Tu reporte ya está en el mapa')
    expect(pinIds()).toHaveLength(1)
    expect(screen.queryByRole('dialog', { name: 'Detalle del avistamiento' })).not.toBeInTheDocument()

    services.actions.uploadFails = () => false
    await user.click(screen.getByRole('button', { name: 'Reintentar subida' }))
    expect(await screen.findByRole('dialog', { name: 'Detalle del avistamiento' })).toBeInTheDocument()
  })
})

describe('closing your own sighting', () => {
  const own = () => makeSighting({ author_id: 'user-1', description: 'Mi perro visto', species: 'dog' })

  it('removes the pin and the list entry and closes the detail', async () => {
    const mine = own()
    const { user, services } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }), rows: [mine, makeSighting({ description: 'De otra persona' })] })
    await locateAt(user)
    await user.click(await screen.findByRole('button', { name: /Mi perro visto/ }))
    await user.click(screen.getByRole('button', { name: 'Cerrar avistamiento' }))
    await user.click(screen.getByRole('button', { name: 'Sí, cerrar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(services.actions.closed).toEqual([mine.id])
    expect(screen.queryByRole('button', { name: /Mi perro visto/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /De otra persona/ })).toBeInTheDocument()
    expect(pinIds()).not.toContain(mine.id)
  })

  it("does not offer it on someone else's sighting", async () => {
    const { user } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }), rows: [makeSighting({ description: 'De otra persona' })] })
    await locateAt(user)
    await user.click(await screen.findByRole('button', { name: /De otra persona/ }))
    expect(screen.queryByRole('button', { name: 'Cerrar avistamiento' })).not.toBeInTheDocument()
  })
})
