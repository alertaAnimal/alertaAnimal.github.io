import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FakeAuth } from './auth/testing'
import { FakeHistorySource } from './settings/testing'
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

const banner = () => within(screen.getByRole('banner'))
const settings = () => within(screen.getByRole('dialog', { name: 'Configuración' }))

function renderApp({ auth = new FakeAuth(), history = new FakeHistorySource(), source = new FakeSightingsSource() } = {}) {
  render(<App source={source} auth={auth} history={history} />)
  act(() => {
    lastMap().emit('style.load')
    lastMap().emit('moveend')
    source.setStatus('connected')
  })
  return { auth, history, source, user: userEvent.setup() }
}

describe('opening the settings (S10)', () => {
  it('signed-out visitors get a small menu button next to "Ingresar"', async () => {
    const { user } = renderApp()
    expect(banner().getByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    expect(screen.getByRole('dialog', { name: 'Configuración' })).toBeInTheDocument()
  })

  it('signed-in users open it from their avatar and name', async () => {
    const { user } = renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    const button = banner().getByRole('button', { name: 'Configuración' })
    expect(button).toHaveTextContent('Luna')
    expect(button).toHaveTextContent('L')
    await user.click(button)
    expect(settings().getByLabelText('Nombre visible')).toHaveValue('Luna')
  })

  it('keeps the theme toggle in the top bar', () => {
    renderApp()
    expect(banner().getByRole('button', { name: 'Tema: claro' })).toBeInTheDocument()
  })

  it('"Ingresar" from the settings closes them and opens the sign-in sheet', async () => {
    const { user } = renderApp()
    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    await user.click(settings().getByRole('button', { name: 'Ingresar' }))
    expect(screen.queryByRole('dialog', { name: 'Configuración' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Ingresar' })).toBeInTheDocument()
  })

  it('gives the focus back to the button that opened them', async () => {
    const { user } = renderApp()
    const button = banner().getByRole('button', { name: 'Configuración' })
    await user.click(button)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Configuración' })).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })
})

describe('Perfil from the top bar', () => {
  it('a rename shows up in the top bar, which follows the name in the profile', async () => {
    const { user, auth } = renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    const input = settings().getByLabelText('Nombre visible')
    await user.clear(input)
    await user.type(input, 'Luna Nueva')
    await user.click(settings().getByRole('button', { name: 'Guardar' }))
    expect(auth.nameUpdates).toEqual(['Luna Nueva'])
    await waitFor(() => expect(banner().getByRole('button', { name: 'Configuración' })).toHaveTextContent('Luna Nueva'))
  })

  it('signs out from there and the top bar goes back to "Ingresar"', async () => {
    const { user, auth } = renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    await user.click(settings().getByRole('button', { name: 'Salir' }))
    expect(auth.signOutCalls).toBe(1)
    expect(banner().getByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
  })
})

describe('Historial from the top bar', () => {
  it('opens one of my open sightings on the map and in the detail', async () => {
    const mine = makeSighting({ author_id: 'user-1', description: 'Mi perro visto', address: 'Av. Mitre 1200', lat: -34.61, lng: -58.39 })
    const closed = makeSighting({ author_id: 'user-1', description: 'Ya cerrado', closed_at: '2026-05-10T13:00:00.000Z', status: 'rescued', address: 'Calle Cerrada 1' })
    const history = new FakeHistorySource()
    history.sightings = [mine, closed]
    const { user } = renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }), history })
    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    await user.click(settings().getByRole('tab', { name: 'Historial' }))
    expect(history.calls.every((call) => call.userId === 'user-1')).toBe(true)

    const section = within(await screen.findByRole('region', { name: 'Tus avistamientos' }))
    expect(section.queryByRole('button', { name: /Calle Cerrada 1/ })).not.toBeInTheDocument()
    await user.click(section.getByRole('button', { name: /Av\. Mitre 1200/ }))

    expect(screen.queryByRole('dialog', { name: 'Configuración' })).not.toBeInTheDocument()
    const detail = screen.getByRole('dialog', { name: 'Detalle del avistamiento' })
    expect(within(detail).getByText('Mi perro visto')).toBeInTheDocument()
    expect(lastMap().flyTo).toHaveBeenCalledWith({ center: [-58.39, -34.61], zoom: 16 })
  })
})

describe('Google nickname offer (L20 D)', () => {
  const google = (nicknameOffered: boolean) => ({ id: 'g1', displayName: 'Gabriela Gómez', account: 'google' as const, nicknameOffered })

  it('appears right after the first Google sign-in', async () => {
    const { auth } = renderApp()
    expect(screen.queryByRole('dialog', { name: '¿Querés usar un apodo?' })).not.toBeInTheDocument()
    act(() => auth.setUser(google(false)))
    expect(screen.getByRole('dialog', { name: '¿Querés usar un apodo?' })).toBeInTheDocument()
  })

  it('saves the nickname: the top bar shows it and the offer is gone for good', async () => {
    const { auth, user } = renderApp({ auth: new FakeAuth(google(false)) })
    await user.type(screen.getByLabelText('Apodo'), 'Gata Voladora')
    await user.click(screen.getByRole('button', { name: 'Guardar apodo' }))
    expect(screen.queryByRole('dialog', { name: '¿Querés usar un apodo?' })).not.toBeInTheDocument()
    expect(banner().getByRole('button', { name: 'Configuración' })).toHaveTextContent('Gata Voladora')
    expect(auth.nameUpdates).toEqual(['Gata Voladora'])
  })

  it('can be skipped, and it can still be edited later in Perfil', async () => {
    const { auth, user } = renderApp({ auth: new FakeAuth(google(false)) })
    await user.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(screen.queryByRole('dialog', { name: '¿Querés usar un apodo?' })).not.toBeInTheDocument()
    expect(auth.offerMarks).toBe(1)
    expect(banner().getByRole('button', { name: 'Configuración' })).toHaveTextContent('Gabriela Gómez')

    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    expect(settings().getByLabelText('Nombre visible')).toHaveValue('Gabriela Gómez')
  })

  it('is not offered again once it was answered', () => {
    renderApp({ auth: new FakeAuth(google(true)) })
    expect(screen.queryByRole('dialog', { name: '¿Querés usar un apodo?' })).not.toBeInTheDocument()
  })

  it('is not offered to a name-only account', () => {
    renderApp({ auth: new FakeAuth({ id: 'a1', displayName: 'Ana', account: 'name', nicknameOffered: false }) })
    expect(screen.queryByRole('dialog', { name: '¿Querés usar un apodo?' })).not.toBeInTheDocument()
  })
})
