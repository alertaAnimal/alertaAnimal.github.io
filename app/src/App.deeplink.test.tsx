import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { SightingLookup } from './sightings/deepLink'
import { FakeSightingsSource, makeSighting } from './sightings/testing'
import { lastMap } from './test/fakeMaplibre'
import { locateAt } from './test/geolocation'

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  window.history.replaceState({}, '', '/')
})

function renderAt(search: string, find: SightingLookup['find'], rows: ReturnType<typeof makeSighting>[] = []) {
  window.history.replaceState({}, '', `/${search}`)
  const lookup: SightingLookup = { find: vi.fn(find) }
  const source = new FakeSightingsSource()
  source.rows = rows
  render(<App source={source} lookup={lookup} />)
  act(() => {
    lastMap().emit('style.load')
    lastMap().emit('moveend')
  })
  return lookup
}

describe('opening a sighting from a link (?avistamiento=<id>)', () => {
  it('opens that sighting in the detail and centers the map on its public point', async () => {
    const sighting = makeSighting({ id: ID, description: 'Gata gris en la plaza', lat: -34.61, lng: -58.39 })
    const lookup = renderAt(`?avistamiento=${ID}`, async () => sighting)
    const detail = await screen.findByRole('dialog', { name: 'Detalle del avistamiento' })
    expect(detail).toHaveTextContent('Gata gris en la plaza')
    expect(lookup.find).toHaveBeenCalledWith(ID)
    expect(lastMap().flyTo).toHaveBeenCalledWith({ center: [-58.39, -34.61], zoom: 16 })
    expect(screen.queryByText(/ya no está disponible/)).not.toBeInTheDocument()
  })

  it('says so, and opens nothing, when the sighting does not exist', async () => {
    renderAt(`?avistamiento=${ID}`, async () => null)
    expect(await screen.findByText('Ese avistamiento ya no está disponible.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Detalle del avistamiento' })).not.toBeInTheDocument()
    expect(lastMap().flyTo).not.toHaveBeenCalled()
  })

  it('says so, and opens nothing, when the sighting is already closed', async () => {
    renderAt(`?avistamiento=${ID}`, async () => makeSighting({ id: ID, closed_at: '2026-05-10T13:00:00.000Z' }))
    expect(await screen.findByText('Ese avistamiento ya no está disponible.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Detalle del avistamiento' })).not.toBeInTheDocument()
  })

  it('says it could not open the sighting when the lookup fails', async () => {
    renderAt(`?avistamiento=${ID}`, async () => {
      throw new Error('offline')
    })
    expect(await screen.findByText('No pudimos abrir el avistamiento. Probá de nuevo más tarde.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Detalle del avistamiento' })).not.toBeInTheDocument()
  })

  it('drops the message once the user opens another sighting', async () => {
    const other = makeSighting({ description: 'Perro marrón con collar rojo' })
    renderAt(`?avistamiento=${ID}`, async () => null, [other])
    await screen.findByText('Ese avistamiento ya no está disponible.')
    const user = userEvent.setup()
    await locateAt(user)
    await user.click(await screen.findByRole('button', { name: /Perro marrón con collar rojo/ }))
    expect(screen.getByRole('dialog', { name: 'Detalle del avistamiento' })).toBeInTheDocument()
    expect(screen.queryByText('Ese avistamiento ya no está disponible.')).not.toBeInTheDocument()
  })

  it('does not look anything up without the parameter', async () => {
    const lookup = renderAt('', async () => null)
    await screen.findByRole('main', { name: 'Mapa de avistamientos' })
    expect(lookup.find).not.toHaveBeenCalled()
    expect(screen.queryByText(/ya no está disponible/)).not.toBeInTheDocument()
  })
})
