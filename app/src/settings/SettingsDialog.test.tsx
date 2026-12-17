import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import pkg from '../../package.json'
import type { AuthUser } from '../auth/auth'
import { FakeAuth } from '../auth/testing'
import { makeSighting } from '../sightings/testing'
import { HISTORY_LIMIT, type OwnComment } from './history'
import { SettingsDialog } from './SettingsDialog'
import { FakeHistorySource } from './testing'

const LUNA: AuthUser = { id: 'user-1', displayName: 'Luna', account: 'name', nicknameOffered: true }
const GABI: AuthUser = { id: 'user-2', displayName: 'Gabriela Gómez', account: 'google', nicknameOffered: true }

function setup({ user = LUNA as AuthUser | null, history = new FakeHistorySource(), auth = new FakeAuth(user) as FakeAuth | null } = {}) {
  const onClose = vi.fn()
  const onSignIn = vi.fn()
  const onOpenSighting = vi.fn()
  render(<SettingsDialog user={user} auth={auth} history={history} onClose={onClose} onSignIn={onSignIn} onOpenSighting={onOpenSighting} />)
  return { auth, history, onClose, onSignIn, onOpenSighting, user: userEvent.setup() }
}

const dialog = () => screen.getByRole('dialog', { name: 'Configuración' })
const tab = (name: string) => screen.getByRole('tab', { name })

describe('SettingsDialog shell', () => {
  it('is a modal dialog with three tabs and Perfil first', () => {
    setup()
    expect(dialog()).toHaveAttribute('aria-modal', 'true')
    expect(within(screen.getByRole('tablist')).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Perfil', 'Historial', 'Sobre la app'])
    expect(tab('Perfil')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Perfil' })).toBeInTheDocument()
  })

  it('switches tabs with a tap and with the arrow keys', async () => {
    const { user } = setup()
    await user.click(tab('Sobre la app'))
    expect(tab('Sobre la app')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Sobre la app' })).toBeInTheDocument()

    tab('Sobre la app').focus()
    await user.keyboard('{ArrowLeft}')
    expect(tab('Historial')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Historial')).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(tab('Perfil')).toHaveAttribute('aria-selected', 'true')
  })

  it('closes with the close button, Escape and a tap on the backdrop', async () => {
    const first = setup()
    await first.user.click(screen.getByRole('button', { name: 'Cerrar configuración' }))
    expect(first.onClose).toHaveBeenCalledTimes(1)

    await first.user.keyboard('{Escape}')
    expect(first.onClose).toHaveBeenCalledTimes(2)

    await first.user.pointer({ keys: '[MouseLeft]', target: dialog().parentElement! })
    expect(first.onClose).toHaveBeenCalledTimes(3)
  })

  it('moves the focus in, keeps Tab inside and gives the focus back on close', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const view = render(<SettingsDialog user={LUNA} auth={new FakeAuth(LUNA)} history={new FakeHistorySource()} onClose={() => {}} onSignIn={() => {}} onOpenSighting={() => {}} />)
    expect(dialog().contains(document.activeElement)).toBe(true)

    const user = userEvent.setup()
    for (let i = 0; i < 12; i++) {
      await user.tab()
      expect(dialog().contains(document.activeElement)).toBe(true)
    }
    await user.tab({ shift: true })
    expect(dialog().contains(document.activeElement)).toBe(true)

    view.unmount()
    expect(opener).toHaveFocus()
    opener.remove()
  })
})

describe('Perfil (signed in)', () => {
  it('shows the name in an editable field and the account type', () => {
    setup()
    expect(screen.getByLabelText('Nombre visible')).toHaveValue('Luna')
    expect(screen.getByText('Solo nombre')).toBeInTheDocument()
  })

  it('shows "Google" for a Google account', () => {
    setup({ user: GABI })
    expect(screen.getByText('Google')).toBeInTheDocument()
    expect(screen.getByText(/apodo/)).toBeInTheDocument()
  })

  it('saves the trimmed name and confirms it', async () => {
    const { user, auth } = setup()
    const input = screen.getByLabelText('Nombre visible')
    await user.clear(input)
    await user.type(input, '  Luna Nueva  ')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(auth!.nameUpdates).toEqual(['Luna Nueva'])
    expect(await screen.findByText('Nombre actualizado.')).toBeInTheDocument()
  })

  it.each([
    ['one character', 'a'],
    ['an empty name', '   '],
    ['41 characters', 'x'.repeat(41)],
  ])('refuses %s without calling the server', async (_label, text) => {
    const { user, auth } = setup()
    const input = screen.getByLabelText('Nombre visible')
    await user.clear(input)
    await user.type(input, text)
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un nombre de 2 a 40 caracteres.')
    expect(auth!.nameUpdates).toEqual([])
    expect(screen.queryByText('Nombre actualizado.')).not.toBeInTheDocument()
  })

  it('accepts the limits: 2 and 40 characters', async () => {
    const { user, auth } = setup()
    const input = screen.getByLabelText('Nombre visible')
    for (const name of ['Ab', 'x'.repeat(40)]) {
      await user.clear(input)
      await user.type(input, name)
      await user.click(screen.getByRole('button', { name: 'Guardar' }))
    }
    expect(auth!.nameUpdates).toEqual(['Ab', 'x'.repeat(40)])
  })

  it('says what went wrong when saving fails, and keeps what was typed', async () => {
    const { user, auth } = setup()
    auth!.updateResult = { ok: false, error: 'network' }
    const input = screen.getByLabelText('Nombre visible')
    await user.clear(input)
    await user.type(input, 'Otro')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión. Revisá tu internet e intentá de nuevo.')
    expect(input).toHaveValue('Otro')
    expect(screen.queryByText('Nombre actualizado.')).not.toBeInTheDocument()
  })

  it('signs out from here and closes', async () => {
    const { user, auth, onClose } = setup()
    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(auth!.signOutCalls).toBe(1)
    expect(onClose).toHaveBeenCalled()
  })

  it('warns a name-only account that signing out loses it', () => {
    setup()
    expect(screen.getByText(/no vas a poder recuperarla/)).toBeInTheDocument()
  })
})

describe('signed out', () => {
  it('invites to sign in from Perfil and Historial, and the button opens the sign-in sheet', async () => {
    const { user, onSignIn } = setup({ user: null })
    expect(screen.getByText('Ingresá para ver y cambiar tu perfil.')).toBeInTheDocument()
    await user.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'Ingresar' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)

    await user.click(tab('Historial'))
    expect(screen.getByText('Ingresá para ver tus avistamientos y comentarios.')).toBeInTheDocument()
  })

  it('does not read any history', async () => {
    const { user, history } = setup({ user: null })
    await user.click(tab('Historial'))
    expect(history.calls).toEqual([])
  })

  it('still shows "Sobre la app"', async () => {
    const { user } = setup({ user: null })
    await user.click(tab('Sobre la app'))
    expect(screen.getByRole('tabpanel', { name: 'Sobre la app' })).toHaveTextContent('AlertaAnimal')
  })
})

describe('Historial', () => {
  const mine = () => [
    makeSighting({ author_id: 'user-1', description: 'Perro en la plaza', status: 'lost', address: 'Av. Mitre 1200', created_at: '2026-05-10T12:00:00.000Z' }),
    makeSighting({ author_id: 'user-1', description: 'Gata herida', species: 'cat', status: 'rescued', address: null, created_at: '2026-05-02T12:00:00.000Z', closed_at: '2026-05-03T12:00:00.000Z' }),
  ]
  const comment = (overrides: Partial<OwnComment> = {}): OwnComment => ({
    id: 'c1',
    sighting_id: 's1',
    body: 'Lo vi hoy a la mañana cerca de la estación',
    created_at: '2026-05-11T12:00:00.000Z',
    deleted_at: null,
    sighting: makeSighting({ address: 'Calle Falsa 123' }),
    ...overrides,
  })

  async function open(configure: (history: FakeHistorySource) => void = () => {}) {
    const history = new FakeHistorySource()
    history.sightings = mine()
    history.comments = [comment()]
    configure(history)
    const result = setup({ history })
    await result.user.click(tab('Historial'))
    return { ...result, history }
  }

  it("reads the signed-in user's own sightings and comments, capped", async () => {
    const { history } = await open()
    await screen.findByText('Av. Mitre 1200')
    expect(history.calls).toEqual([
      { kind: 'sightings', userId: 'user-1', limit: HISTORY_LIMIT },
      { kind: 'comments', userId: 'user-1', limit: HISTORY_LIMIT },
    ])
  })

  it('shows "Cargando…" while it reads', async () => {
    let release: () => void = () => {}
    await open((history) => (history.gate = new Promise((resolve) => (release = resolve))))
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    release()
    await screen.findByText('Av. Mitre 1200')
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument()
  })

  it('lists sightings, open and closed, newest first, with status, date and address', async () => {
    await open()
    const section = within(await screen.findByRole('region', { name: 'Tus avistamientos' }))
    const items = section.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Perdido')
    expect(items[0]).toHaveTextContent('10 de may de 2026')
    expect(items[0]).toHaveTextContent('Av. Mitre 1200')
    expect(items[1]).toHaveTextContent('Rescatado')
    expect(items[1]).toHaveTextContent('Cerrado')
    expect(items[1]).toHaveTextContent('Gata herida')
  })

  it('opens an open sighting when tapped, and does not offer a closed one', async () => {
    const { user, onOpenSighting, history } = await open()
    const section = within(await screen.findByRole('region', { name: 'Tus avistamientos' }))
    expect(section.queryByRole('button', { name: /Gata herida/ })).not.toBeInTheDocument()
    await user.click(section.getByRole('button', { name: /Av\. Mitre 1200/ }))
    expect(onOpenSighting).toHaveBeenCalledWith(history.sightings[0])
  })

  it('lists comments with a snippet, the sighting and the date; a deleted one is shown as deleted', async () => {
    await open((history) => {
      history.comments = [
        comment({ id: 'a', created_at: '2026-05-11T12:00:00.000Z' }),
        comment({ id: 'b', created_at: '2026-05-05T12:00:00.000Z', body: '[comentario eliminado]', deleted_at: '2026-05-06T12:00:00.000Z' }),
      ]
    })
    const section = within(await screen.findByRole('region', { name: 'Tus comentarios' }))
    const items = section.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Lo vi hoy a la mañana cerca de la estación')
    expect(items[0]).toHaveTextContent('Perro · Calle Falsa 123')
    expect(items[0]).toHaveTextContent('11 de may de 2026')
    expect(items[1]).toHaveTextContent('Comentario eliminado')
    expect(items[1]).not.toHaveTextContent('[comentario eliminado]')
  })

  it('opens the sighting of a comment when it is still open', async () => {
    const { user, onOpenSighting, history } = await open()
    const section = within(await screen.findByRole('region', { name: 'Tus comentarios' }))
    await user.click(section.getByRole('button', { name: /Lo vi hoy/ }))
    expect(onOpenSighting).toHaveBeenCalledWith(history.comments[0].sighting)
  })

  it('does not offer a comment whose sighting is closed or unreadable', async () => {
    await open((history) => {
      history.comments = [
        comment({ id: 'a', body: 'En cerrado', sighting: makeSighting({ closed_at: '2026-05-10T13:00:00.000Z' }) }),
        comment({ id: 'b', body: 'Sin avistamiento', sighting: null }),
      ]
    })
    const section = within(await screen.findByRole('region', { name: 'Tus comentarios' }))
    expect(section.getByText('En cerrado')).toBeInTheDocument()
    expect(section.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says so when there is nothing yet', async () => {
    await open((history) => {
      history.sightings = []
      history.comments = []
    })
    expect(await screen.findByText('Todavía no reportaste avistamientos.')).toBeInTheDocument()
    expect(screen.getByText('Todavía no comentaste.')).toBeInTheDocument()
  })

  it('tells when only the latest ones are shown', async () => {
    await open((history) => {
      history.sightings = Array.from({ length: HISTORY_LIMIT }, (_, i) => makeSighting({ description: `Aviso ${i}`, created_at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() }))
    })
    expect(await screen.findByText(`Mostramos los últimos ${HISTORY_LIMIT}.`)).toBeInTheDocument()
  })

  it('shows an error with a retry when reading fails, and recovers', async () => {
    const { user, history } = await open((h) => (h.error = new Error('network')))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tu historial.')
    history.error = null
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Av. Mitre 1200')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says it is not available when data is not configured', async () => {
    render(<SettingsDialog user={LUNA} auth={null} history={null} onClose={() => {}} onSignIn={() => {}} onOpenSighting={() => {}} />)
    await userEvent.setup().click(tab('Historial'))
    expect(screen.getByText('El historial no está disponible: faltan los datos de conexión.')).toBeInTheDocument()
  })
})

describe('Sobre la app', () => {
  async function open() {
    const result = setup()
    await result.user.click(tab('Sobre la app'))
    return within(screen.getByRole('tabpanel', { name: 'Sobre la app' }))
  }

  it('says what the app is for', async () => {
    const about = await open()
    expect(about.getByText(/animales perdidos/)).toBeInTheDocument()
  })

  it('explains the location privacy', async () => {
    const about = await open()
    expect(about.getByText(/redondea a unos 50 m/)).toBeInTheDocument()
    expect(about.getByText(/punto exacto solo lo ve quien hizo el reporte/)).toBeInTheDocument()
    expect(about.getByText(/sin datos de GPS/)).toBeInTheDocument()
  })

  it('credits the map with links', async () => {
    const about = await open()
    expect(about.getByRole('link', { name: 'MapLibre' })).toHaveAttribute('href', 'https://maplibre.org/')
    expect(about.getByRole('link', { name: 'OpenFreeMap' })).toHaveAttribute('href', 'https://openfreemap.org')
    expect(about.getByRole('link', { name: '© OpenMapTiles' })).toHaveAttribute('href', 'https://openmaptiles.org/')
    expect(about.getByRole('link', { name: '© OpenStreetMap contributors' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
  })

  it('shows the app version from package.json', async () => {
    const about = await open()
    expect(about.getByText(`Versión ${pkg.version}`)).toBeInTheDocument()
  })
})

describe('Historial across tabs', () => {
  it('reads again each time the tab is opened', async () => {
    const history = new FakeHistorySource()
    const { user } = setup({ history })
    await user.click(tab('Historial'))
    await waitFor(() => expect(history.calls).toHaveLength(2))
    await user.click(tab('Perfil'))
    await user.click(tab('Historial'))
    await waitFor(() => expect(history.calls).toHaveLength(4))
  })
})
