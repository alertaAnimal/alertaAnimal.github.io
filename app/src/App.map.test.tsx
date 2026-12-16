import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HOUR } from './sightings/filters'
import { FakeSightingsSource, makeSighting } from './sightings/testing'
import { lastMap } from './test/fakeMaplibre'

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

const ago = (ms: number) => new Date(Date.now() - ms).toISOString()

/** Renders the app with a fake source and makes the map report its first visible area. */
async function renderWith(rows = [makeSighting()]) {
  const source = new FakeSightingsSource()
  source.rows = rows
  render(<App source={source} />)
  act(() => {
    lastMap().emit('style.load')
    lastMap().emit('moveend')
    source.setStatus('connected')
  })
  if (rows.length) await screen.findByRole('button', { name: new RegExp(rows[0].description) })
  return { source, user: userEvent.setup() }
}

const pinCount = () => (lastMap().getSource('sightings')!.data as { features: unknown[] }).features.length

function stubGeolocation() {
  let ok: (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void = () => {}
  let fail: (e: { code: number }) => void = () => {}
  const geolocation = {
    watchPosition: vi.fn((success: typeof ok, error: typeof fail) => {
      ok = success
      fail = error
      return 1
    }),
    clearWatch: vi.fn(),
  }
  vi.stubGlobal('navigator', { geolocation })
  return {
    geolocation,
    fix: (latitude: number, longitude: number) => act(() => ok({ coords: { latitude, longitude, accuracy: 20 } })),
    deny: () => act(() => fail({ code: 1 })),
  }
}

describe('App without Supabase configured', () => {
  it('still renders the map and says that data is not configured', () => {
    render(<App source={null} />)
    expect(lastMap()).toBeDefined()
    expect(screen.getByRole('status')).toHaveTextContent('Datos no configurados')
    expect(screen.getByRole('status')).toHaveTextContent('VITE_SUPABASE_URL')
    expect(screen.queryByText(/En vivo/)).not.toBeInTheDocument()
  })

  it('uses no source when the env vars are empty (test environment)', () => {
    render(<App />)
    expect(screen.getByRole('status')).toHaveTextContent('Datos no configurados')
  })
})

describe('live indicator', () => {
  it('shows "En vivo" with the count when connected', async () => {
    await renderWith([makeSighting(), makeSighting({ description: 'Gata gris', species: 'cat' })])
    expect(screen.getByText('En vivo · 2 cerca')).toBeInTheDocument()
  })

  it('shows "Reconectando…" while disconnected and goes back to "En vivo"', async () => {
    const { source } = await renderWith()
    act(() => source.setStatus('disconnected'))
    expect(screen.getByText('Reconectando…')).toBeInTheDocument()
    expect(screen.queryByText(/En vivo/)).not.toBeInTheDocument()
    act(() => source.setStatus('connected'))
    expect(screen.getByText(/En vivo/)).toBeInTheDocument()
    expect(screen.queryByText('Reconectando…')).not.toBeInTheDocument()
  })

  it('warns when the visible area could not be loaded', async () => {
    const source = new FakeSightingsSource()
    source.error = new Error('network')
    render(<App source={source} />)
    act(() => lastMap().emit('moveend'))
    expect(await screen.findByText('No pudimos cargar los avistamientos.')).toBeInTheDocument()
  })
})

describe('"Cerca tuyo" list', () => {
  it('lists the loaded sightings with status tag and relative age', async () => {
    await renderWith([makeSighting({ status: 'injured', created_at: ago(8 * 60_000) })])
    const item = screen.getByRole('button', { name: /Perro marrón con collar rojo/ })
    expect(within(item).getByText('Herido')).toBeInTheDocument()
    expect(within(item).getByText('hace 8 min')).toBeInTheDocument()
  })

  it('shows the empty message when there is nothing in the area', async () => {
    await renderWith([])
    expect(screen.getByText('Todavía no hay avistamientos en esta zona.')).toBeInTheDocument()
  })

  it('only lists sightings inside the visible area', async () => {
    await renderWith([makeSighting(), makeSighting({ description: 'Lejos', lat: -35.5 })])
    expect(screen.queryByRole('button', { name: /Lejos/ })).not.toBeInTheDocument()
  })

  it('adds live inserts and removes closures and deletes', async () => {
    const { source } = await renderWith()
    const live = makeSighting({ description: 'Gato naranja' })
    act(() => source.insert(live))
    expect(screen.getByRole('button', { name: /Gato naranja/ })).toBeInTheDocument()
    act(() => source.update({ ...live, closed_at: new Date().toISOString() }))
    expect(screen.queryByRole('button', { name: /Gato naranja/ })).not.toBeInTheDocument()
    act(() => source.remove(source.rows[0].id))
    expect(screen.queryByRole('button', { name: /Perro marrón/ })).not.toBeInTheDocument()
  })

  it('sends the pins to the map', async () => {
    await renderWith()
    await waitFor(() => expect(pinCount()).toBe(1))
  })
})

describe('filters', () => {
  const rows = () => [
    makeSighting({ description: 'Perro reciente', species: 'dog', created_at: ago(2 * HOUR) }),
    makeSighting({ description: 'Gata de ayer', species: 'cat', status: 'injured', created_at: ago(30 * HOUR) }),
    makeSighting({ description: 'Otro viejo', species: 'other', status: 'rescued', created_at: ago(100 * HOUR) }),
  ]

  it('filters by species, for the list and the pins', async () => {
    const { user } = await renderWith(rows())
    await user.click(screen.getByRole('button', { name: 'Gatos' }))
    expect(screen.getByRole('button', { name: 'Gatos' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /Perro reciente/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Gata de ayer/ })).toBeInTheDocument()
    await waitFor(() => expect(pinCount()).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Todos' }))
    expect(screen.getByRole('button', { name: /Perro reciente/ })).toBeInTheDocument()
  })

  it('offers dogs, cats and others', async () => {
    await renderWith(rows())
    const group = screen.getByRole('group', { name: 'Especie' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todos', 'Perros', 'Gatos', 'Otros'])
  })

  it('filters by status', async () => {
    const { user } = await renderWith(rows())
    await user.click(within(screen.getByRole('group', { name: 'Estado' })).getByRole('button', { name: 'Rescatado' }))
    expect(screen.getByRole('button', { name: /Otro viejo/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Perro reciente/ })).not.toBeInTheDocument()
  })

  it('filters by age', async () => {
    const { user } = await renderWith(rows())
    await user.click(screen.getByRole('button', { name: 'Últimas 24 h' }))
    expect(screen.getByRole('button', { name: /Perro reciente/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Gata de ayer/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Últimas 72 h' }))
    expect(screen.getByRole('button', { name: /Gata de ayer/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Otro viejo/ })).not.toBeInTheDocument()
  })
})

describe('sighting detail', () => {
  const sighting = () =>
    makeSighting({
      species: 'cat',
      status: 'with_me',
      description: 'Gata gris, asustada',
      address: 'Av. Mitre 1200',
      created_at: ago(2 * HOUR),
    })

  it('opens from the list, flies the map to the sighting and shows its details', async () => {
    const s = sighting()
    const { user } = await renderWith([s])
    await user.click(screen.getByRole('button', { name: /Gata gris, asustada/ }))
    expect(lastMap().flyTo).toHaveBeenCalledWith({ center: [s.lng, s.lat], zoom: 16 })
    const dialog = screen.getByRole('dialog', { name: 'Detalle del avistamiento' })
    expect(within(dialog).getByText('Gato')).toBeInTheDocument()
    expect(within(dialog).getByText('Lo tiene alguien')).toBeInTheDocument()
    expect(within(dialog).getByText('Gata gris, asustada')).toBeInTheDocument()
    expect(within(dialog).getByText('Av. Mitre 1200')).toBeInTheDocument()
    expect(within(dialog).getByText('hace 2 h')).toBeInTheDocument()
  })

  it('opens when a pin is tapped', async () => {
    const s = sighting()
    await renderWith([s])
    act(() => lastMap().emitLayer('click', 'sightings-pins', { features: [{ properties: { id: s.id } }] }))
    expect(screen.getByRole('dialog', { name: 'Detalle del avistamiento' })).toBeInTheDocument()
  })

  it('closes with the close button', async () => {
    const { user } = await renderWith([sighting()])
    await user.click(screen.getByRole('button', { name: /Gata gris, asustada/ }))
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes by itself when the sighting is closed by someone else', async () => {
    const s = sighting()
    const { source, user } = await renderWith([s])
    await user.click(screen.getByRole('button', { name: /Gata gris, asustada/ }))
    act(() => source.update({ ...s, closed_at: new Date().toISOString() }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('omits the address line when there is none', async () => {
    const { user } = await renderWith([makeSighting({ address: null, description: 'Sin dirección' })])
    await user.click(screen.getByRole('button', { name: /Sin dirección/ }))
    expect(within(screen.getByRole('dialog')).queryByText(/Av\./)).not.toBeInTheDocument()
  })
})

describe('geolocation', () => {
  it('has a locate button of at least 48 px', async () => {
    await renderWith()
    expect(screen.getByRole('button', { name: 'Mi ubicación' })).toHaveClass('locate-button')
  })

  it('centers on the user, draws the dot, and sorts the list by distance', async () => {
    const geo = stubGeolocation()
    const far = makeSighting({ description: 'Lejos', lat: -34.59, lng: -58.37, created_at: ago(HOUR) })
    const near = makeSighting({ description: 'Cerca', lat: -34.61, lng: -58.39, created_at: ago(5 * HOUR) })
    const { user } = await renderWith([far, near])
    // Newest first until the position is known.
    let names = screen.getAllByRole('button', { name: /Lejos|Cerca/ }).map((b) => b.textContent)
    expect(names[0]).toContain('Lejos')

    await user.click(screen.getByRole('button', { name: 'Mi ubicación' }))
    expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
    geo.fix(-34.61, -58.39)

    names = screen.getAllByRole('button', { name: /Lejos|Cerca/ }).map((b) => b.textContent)
    expect(names[0]).toContain('Cerca')
    expect(names[0]).toContain('0 m')
    expect(names[1]).toMatch(/\d,\d km/)
    expect(lastMap().flyTo).toHaveBeenCalledWith({ center: [-58.39, -34.61], zoom: 16 })
    const dot = lastMap().getSource('user')!.data as { features: unknown[] }
    expect(dot.features).toHaveLength(1)
  })

  it('shows a short message when the permission is denied', async () => {
    const geo = stubGeolocation()
    const { user } = await renderWith()
    await user.click(screen.getByRole('button', { name: 'Mi ubicación' }))
    geo.deny()
    expect(screen.getByText(/Activá el permiso de ubicación/)).toBeInTheDocument()
  })
})

describe('theme', () => {
  it('restyles the map when the theme changes', async () => {
    const { user } = await renderWith()
    expect(lastMap().style).toBe('https://tiles.openfreemap.org/styles/liberty')
    await user.click(screen.getByRole('button', { name: 'Tema: según el sistema' })) // → light
    await user.click(screen.getByRole('button', { name: 'Tema: claro' })) // → dark
    await waitFor(() => expect(lastMap().style).toBe('https://tiles.openfreemap.org/styles/dark'))
  })
})
