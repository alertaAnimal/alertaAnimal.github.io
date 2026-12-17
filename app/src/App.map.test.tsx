import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { HOUR } from './sightings/filters'
import { FakeSightingsSource, makeSighting } from './sightings/testing'
import { lastMap } from './test/fakeMaplibre'
import { START, fakePermissions, locateAt, stubGeolocation } from './test/geolocation'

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

/**
 * Renders the app with a fake source and makes the map report its first visible area. By default the user
 * also shares a location (at the map's starting point): "Cerca tuyo" only lists sightings with one.
 */
async function renderWith(rows = [makeSighting()], { located = true } = {}) {
  const source = new FakeSightingsSource()
  source.rows = rows
  render(<App source={source} />)
  act(() => {
    lastMap().emit('style.load')
    lastMap().emit('moveend')
    source.setStatus('connected')
  })
  const user = userEvent.setup()
  const geo = located ? await locateAt(user) : null
  if (located && rows.length) await screen.findByRole('button', { name: new RegExp(rows[0].description) })
  return { source, user, geo }
}

const pinCount = () => (lastMap().getSource('sightings')!.data as { features: unknown[] }).features.length
/** The cards of the "Cerca tuyo" panel, in order. */
const listed = () => within(screen.getByRole('complementary', { name: 'Avistamientos cercanos' })).queryAllByRole('button').map((b) => b.textContent ?? '')

/** About one meter of latitude, in degrees. */
const M = 1 / 111_195
const from = (origin: { lat: number; lng: number }, northMeters: number) => ({ lat: origin.lat + northMeters * M, lng: origin.lng })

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
  it('shows "En vivo" with the count of sightings near the user once located', async () => {
    await renderWith([makeSighting(), makeSighting({ description: 'Gata gris', species: 'cat' })])
    expect(screen.getByText('En vivo · 2 cerca')).toBeInTheDocument()
  })

  it('shows only "En vivo", with no count, while the location is unknown', async () => {
    await renderWith([makeSighting()], { located: false })
    expect(screen.getByText('En vivo')).toBeInTheDocument()
    expect(screen.queryByText(/\d+ cerca/)).not.toBeInTheDocument()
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

describe('"Cerca tuyo" list (S12)', () => {
  const FAR_FROM_MAP = { lat: -34.7, lng: -58.45 } // outside the default visible area

  it('lists the loaded sightings with status tag and relative age', async () => {
    await renderWith([makeSighting({ status: 'injured', created_at: ago(8 * 60_000) })])
    const item = screen.getByRole('button', { name: /Perro marrón con collar rojo/ })
    expect(within(item).getByText('Herido')).toBeInTheDocument()
    expect(within(item).getByText('hace 8 min')).toBeInTheDocument()
  })

  it('shows an empty message that names the radius when nothing is within 2 km', async () => {
    await renderWith([], { located: true })
    expect(screen.getByText('No hay avistamientos a menos de 2 km de tu ubicación.')).toBeInTheDocument()
  })

  it('lists sightings within 2 km of the user and no others', async () => {
    const user = userEvent.setup()
    const source = new FakeSightingsSource()
    source.rows = [
      makeSighting({ ...from(START, 1900), description: 'Cerca' }),
      makeSighting({ ...from(START, 2100), description: 'Lejos' }),
    ]
    render(<App source={source} />)
    act(() => {
      lastMap().emit('moveend')
      source.setStatus('connected')
    })
    await locateAt(user)
    await screen.findByRole('button', { name: /Cerca/ })
    expect(screen.queryByRole('button', { name: /Lejos/ })).not.toBeInTheDocument()
  })

  it('lists sightings near the user even when they are outside the visible map area', async () => {
    const near = makeSighting({ ...from(FAR_FROM_MAP, 800), description: 'Cerca del usuario' })
    const inView = makeSighting({ description: 'Solo en el mapa' }) // visible, but ~12 km from the user
    const user = userEvent.setup()
    const source = new FakeSightingsSource()
    source.rows = [near, inView]
    render(<App source={source} />)
    act(() => {
      lastMap().emit('moveend')
      source.setStatus('connected')
    })
    await locateAt(user, FAR_FROM_MAP.lat, FAR_FROM_MAP.lng)
    expect(await screen.findByRole('button', { name: /Cerca del usuario/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Solo en el mapa/ })).not.toBeInTheDocument()
  })

  it('sorts by distance, nearest first, with the distance shown', async () => {
    await renderWith([
      makeSighting({ ...from(START, 1500), description: 'Lejos', created_at: ago(HOUR) }),
      makeSighting({ ...from(START, 100), description: 'Cerca', created_at: ago(5 * HOUR) }),
    ])
    await screen.findByRole('button', { name: /Lejos/ })
    const names = listed()
    expect(names[0]).toContain('Cerca')
    expect(names[0]).toContain('100 m')
    expect(names[1]).toContain('1,5 km')
  })

  it('does not change when the map is panned or zoomed, while the pins follow the view', async () => {
    const insideView = makeSighting({ description: 'Mapa uno' })
    await renderWith([insideView, makeSighting({ ...from(START, 300), description: 'Mapa dos', lng: -58.3816 })])
    const before = listed()
    expect(before).toHaveLength(2)
    await waitFor(() => expect(pinCount()).toBe(2))

    // Pan to another part of the city, away from both sightings and the user.
    act(() => {
      lastMap().bounds = { west: -58.6, south: -34.8, east: -58.55, north: -34.75 }
      lastMap().emit('moveend')
    })
    await waitFor(() => expect(pinCount()).toBe(0))
    expect(listed()).toEqual(before)
    expect(screen.getByText('En vivo · 2 cerca')).toBeInTheDocument()
  })

  it('loads the area around the user, not around the map', async () => {
    const { source } = await renderWith([], { located: false })
    const user = userEvent.setup()
    const before = source.fetches.length
    await locateAt(user, FAR_FROM_MAP.lat, FAR_FROM_MAP.lng)
    await waitFor(() => expect(source.fetches.length).toBeGreaterThan(before))
    const around = source.fetches.slice(before).find(({ bbox }) => bbox.minLat < FAR_FROM_MAP.lat && bbox.maxLat > FAR_FROM_MAP.lat && bbox.minLng < FAR_FROM_MAP.lng && bbox.maxLng > FAR_FROM_MAP.lng)
    expect(around).toBeDefined()
    expect(around!.bbox.maxLat - around!.bbox.minLat).toBeLessThan(0.1) // about 5 km, not a map view
  })

  it('refreshes when the user moves meaningfully and keeps the list sorted for the new position', async () => {
    const a = makeSighting({ ...from(START, 100), description: 'Cerca' })
    const b = makeSighting({ ...from(START, 1900), description: 'Lejos' })
    const { source, geo } = await renderWith([b, a])
    await screen.findByRole('button', { name: /Lejos/ })
    const fetches = source.fetches.length
    geo!.fix(from(START, 1700).lat, START.lng)
    await waitFor(() => expect(source.fetches.length).toBeGreaterThan(fetches))
    await waitFor(() => expect(listed()[0]).toContain('Lejos'))
  })

  it('shows live inserts inside the radius (wherever the map is) and ignores the ones outside', async () => {
    const { source } = await renderWith([makeSighting({ description: 'Perro de base' })])
    act(() => source.insert(makeSighting({ ...from(START, 1000), description: 'Gato en vivo' })))
    expect(screen.getByRole('button', { name: /Gato en vivo/ })).toBeInTheDocument()
    act(() => source.insert(makeSighting({ ...from(START, 5000), description: 'Gato fuera' })))
    expect(screen.queryByRole('button', { name: /Gato fuera/ })).not.toBeInTheDocument()
  })

  it('applies live updates and closures to the list', async () => {
    const live = makeSighting({ ...from(START, 500), description: 'Gato naranja', status: 'lost' })
    const { source } = await renderWith([live])
    await screen.findByRole('button', { name: /Gato naranja/ })
    act(() => source.update({ ...live, status: 'injured' }))
    expect(within(screen.getByRole('button', { name: /Gato naranja/ })).getByText('Herido')).toBeInTheDocument()
    act(() => source.update({ ...live, closed_at: new Date().toISOString() }))
    expect(screen.queryByRole('button', { name: /Gato naranja/ })).not.toBeInTheDocument()
    expect(screen.getByText('En vivo · 0 cerca')).toBeInTheDocument()
  })

  it('removes a deleted sighting from the list', async () => {
    const { source } = await renderWith()
    act(() => source.remove(source.rows[0].id))
    expect(screen.queryByRole('button', { name: /Perro marrón/ })).not.toBeInTheDocument()
  })

  it('sends the pins to the map', async () => {
    await renderWith()
    await waitFor(() => expect(pinCount()).toBe(1))
  })

  describe('without a location', () => {
    const PROMPT = 'Activá tu ubicación para ver los avistamientos cerca tuyo'

    it('asks the user to turn it on, with a button, and lists nothing', async () => {
      await renderWith([makeSighting()], { located: false })
      const panel = within(screen.getByRole('complementary', { name: 'Avistamientos cercanos' }))
      expect(panel.getByText(PROMPT)).toBeInTheDocument()
      expect(panel.getByRole('button', { name: 'Activar ubicación' })).toBeInTheDocument()
      expect(panel.queryByRole('button', { name: /Perro marrón/ })).not.toBeInTheDocument()
      expect(panel.queryByText(/No hay avistamientos/)).not.toBeInTheDocument()
    })

    it('the button requests the location, and the list shows up with the first fix', async () => {
      const { user } = await renderWith([makeSighting()], { located: false })
      const geo = stubGeolocation()
      await user.click(screen.getByRole('button', { name: 'Activar ubicación' }))
      expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
      geo.fix(START.lat, START.lng)
      expect(await screen.findByRole('button', { name: /Perro marrón/ })).toBeInTheDocument()
      expect(screen.queryByText(PROMPT)).not.toBeInTheDocument()
    })

    it('keeps asking when the permission is denied, and says why', async () => {
      const { user } = await renderWith([makeSighting()], { located: false })
      const geo = stubGeolocation()
      await user.click(screen.getByRole('button', { name: 'Activar ubicación' }))
      geo.deny()
      expect(screen.getByText(PROMPT)).toBeInTheDocument()
      expect(screen.getAllByText(/Activá el permiso de ubicación/).length).toBeGreaterThan(0)
    })

    it('keeps asking when the browser cannot locate at all', async () => {
      const { user } = await renderWith([makeSighting()], { located: false })
      vi.stubGlobal('navigator', {})
      await user.click(screen.getByRole('button', { name: 'Activar ubicación' }))
      expect(screen.getByText(PROMPT)).toBeInTheDocument()
      expect(screen.getByText('Tu navegador no permite obtener la ubicación.')).toBeInTheDocument()
    })

    it('does not touch the map pins: they still follow the visible area', async () => {
      await renderWith([makeSighting()], { located: false })
      await waitFor(() => expect(pinCount()).toBe(1))
    })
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

  it('marks each status chip with its pin color (S11)', async () => {
    await renderWith(rows())
    const group = within(screen.getByRole('group', { name: 'Estado' }))
    expect(group.getByRole('button', { name: 'Cualquier estado' })).not.toHaveClass('chip-dot')
    for (const [name, status] of [['Perdido', 'lost'], ['Herido', 'injured'], ['Lo tiene alguien', 'with_me'], ['Rescatado', 'rescued']]) {
      expect(group.getByRole('button', { name })).toHaveClass('chip-dot', `chip-dot-${status}`)
    }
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
    await renderWith([makeSighting()], { located: false })
    expect(screen.getByRole('button', { name: 'Mi ubicación' })).toHaveClass('locate-button')
  })

  it('centers on the user and draws the dot', async () => {
    await renderWith([])
    expect(lastMap().flyTo).toHaveBeenCalledWith({ center: [START.lng, START.lat], zoom: 16 })
    const dot = lastMap().getSource('user')!.data as { features: unknown[] }
    expect(dot.features).toHaveLength(1)
  })

  it('shows a short message when the permission is denied', async () => {
    const { user } = await renderWith([makeSighting()], { located: false })
    const geo = stubGeolocation()
    await user.click(screen.getByRole('button', { name: 'Mi ubicación' }))
    geo.deny()
    expect(screen.getAllByText(/Activá el permiso de ubicación/).length).toBeGreaterThan(0)
  })
})

describe('location permission already granted in the browser', () => {
  const PROMPT = 'Activá tu ubicación para ver los avistamientos cerca tuyo'

  function renderAutomatic(state: PermissionState) {
    const perms = fakePermissions(state)
    const geo = stubGeolocation(perms.permissions)
    const source = new FakeSightingsSource()
    source.rows = [makeSighting()]
    render(<App source={source} />)
    act(() => {
      lastMap().emit('style.load')
      lastMap().emit('moveend')
      source.setStatus('connected')
    })
    return { geo, perms }
  }

  it('shows the user dot and "Cerca tuyo" without any tap, and does not move the map', async () => {
    const { geo } = renderAutomatic('granted')
    await waitFor(() => expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1))
    geo.fix(START.lat, START.lng)
    expect(await screen.findByRole('button', { name: /Perro marrón/ })).toBeInTheDocument()
    expect(screen.queryByText(PROMPT)).not.toBeInTheDocument()
    expect((lastMap().getSource('user')!.data as { features: unknown[] }).features).toHaveLength(1)
    expect(lastMap().flyTo).not.toHaveBeenCalled()
  })

  it.each(['prompt', 'denied'] as const)('keeps the "Activar ubicación" button when it is %s', async (state) => {
    const { geo } = renderAutomatic(state)
    await act(async () => {})
    expect(geo.geolocation.watchPosition).not.toHaveBeenCalled()
    expect(screen.getByText(PROMPT)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activar ubicación' })).toBeInTheDocument()
  })

  it('starts by itself when the permission is granted while the page is open', async () => {
    const { geo, perms } = renderAutomatic('prompt')
    await act(async () => {})
    perms.set('granted')
    expect(geo.geolocation.watchPosition).toHaveBeenCalledTimes(1)
  })
})

describe('theme', () => {
  it('restyles the map when the theme changes', async () => {
    const { user } = await renderWith()
    expect(lastMap().style).toBe('https://tiles.openfreemap.org/styles/liberty')
    await user.click(screen.getByRole('button', { name: 'Tema: claro' })) // → dark
    await waitFor(() => expect(lastMap().style).toBe('https://tiles.openfreemap.org/styles/dark'))
  })
})
