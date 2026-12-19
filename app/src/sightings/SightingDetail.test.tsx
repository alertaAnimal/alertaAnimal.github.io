import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SightingDetail } from './SightingDetail'
import { FakeCommentsSource, makeComment } from '../comments/testing'
import { FakeActions, makeSighting } from './testing'

const now = Date.parse('2026-05-10T14:00:00.000Z')
const AUTHOR = 'author-1'

function setup({ currentUserId = AUTHOR, actions = new FakeActions() as FakeActions | null } = {}) {
  const sighting = makeSighting({ author_id: AUTHOR, description: 'Gata gris' })
  const onClose = vi.fn()
  const onSightingClosed = vi.fn()
  render(<SightingDetail sighting={sighting} now={now} onClose={onClose} actions={actions} currentUserId={currentUserId} onSightingClosed={onSightingClosed} />)
  return { sighting, actions, onClose, onSightingClosed, user: userEvent.setup() }
}

describe('photos', () => {
  it('shows the photos of the sighting, in order, with accessible names', async () => {
    const actions = new FakeActions()
    const sighting = makeSighting()
    actions.photos.set(sighting.id, [
      { id: 'a', url: 'https://files.test/a.webp', position: 0 },
      { id: 'b', url: 'https://files.test/b.webp', position: 1 },
    ])
    render(<SightingDetail sighting={sighting} now={now} onClose={vi.fn()} actions={actions} currentUserId={null} onSightingClosed={vi.fn()} />)
    const images = await screen.findAllByRole('img')
    expect(images.map((img) => img.getAttribute('src'))).toEqual(['https://files.test/a.webp', 'https://files.test/b.webp'])
    expect(images.map((img) => img.getAttribute('alt'))).toEqual(['Foto 1 del avistamiento', 'Foto 2 del avistamiento'])
  })

  it('shows no gallery when there are no photos', async () => {
    const actions = new FakeActions()
    setup({ actions })
    await waitFor(() => expect(screen.queryByRole('img')).not.toBeInTheDocument())
    expect(screen.queryByText(/No pudimos cargar las fotos/)).not.toBeInTheDocument()
  })

  it('says so when the photos cannot be loaded, and keeps the rest of the detail', async () => {
    const actions = new FakeActions()
    actions.listError = new Error('offline')
    setup({ actions })
    expect(await screen.findByText('No pudimos cargar las fotos.')).toBeInTheDocument()
    expect(screen.getByText('Gata gris')).toBeInTheDocument()
  })

  it('works without actions (Supabase not configured)', () => {
    setup({ actions: null })
    expect(screen.getByText('Gata gris')).toBeInTheDocument()
  })
})

describe('closing your own sighting', () => {
  it('does not carry the confirmation over to another sighting opened afterwards', async () => {
    const actions = new FakeActions()
    const first = makeSighting({ author_id: AUTHOR, description: 'Primera' })
    const second = makeSighting({ author_id: AUTHOR, description: 'Segunda' })
    const props = { now, onClose: vi.fn(), actions, currentUserId: AUTHOR, onSightingClosed: vi.fn() }
    const { rerender } = render(<SightingDetail sighting={first} {...props} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Cerrar avistamiento' }))
    expect(screen.getByRole('button', { name: 'Sí, cerrar' })).toBeInTheDocument()

    rerender(<SightingDetail sighting={second} {...props} />)
    expect(screen.queryByRole('button', { name: 'Sí, cerrar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar avistamiento' })).toBeInTheDocument()
    expect(actions.closed).toEqual([])
  })

  it('offers it to the author only', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Cerrar avistamiento' })).toBeInTheDocument()
  })

  it.each([
    ['another user', 'someone-else'],
    ['a signed-out visitor', null],
  ])('does not offer it to %s', (_, currentUserId) => {
    setup({ currentUserId: currentUserId as string })
    expect(screen.queryByRole('button', { name: 'Cerrar avistamiento' })).not.toBeInTheDocument()
  })

  it('has no way to delete the sighting', () => {
    setup()
    expect(screen.queryByRole('button', { name: /eliminar|borrar/i })).not.toBeInTheDocument()
  })

  it('asks for confirmation first and does nothing if the user cancels', async () => {
    const { actions, user, onSightingClosed } = setup()
    await user.click(screen.getByRole('button', { name: 'Cerrar avistamiento' }))
    expect(screen.getByText('¿Cerrar este avistamiento? Va a salir del mapa para todos.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText(/¿Cerrar este avistamiento/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar avistamiento' })).toBeInTheDocument()
    expect((actions as FakeActions).closed).toEqual([])
    expect(onSightingClosed).not.toHaveBeenCalled()
  })

  it('closes it once confirmed and tells the app', async () => {
    const { actions, sighting, user, onSightingClosed } = setup()
    await user.click(screen.getByRole('button', { name: 'Cerrar avistamiento' }))
    await user.click(screen.getByRole('button', { name: 'Sí, cerrar' }))
    await waitFor(() => expect(onSightingClosed).toHaveBeenCalledTimes(1))
    expect((actions as FakeActions).closed).toEqual([sighting.id])
    expect(onSightingClosed).toHaveBeenCalledWith(sighting)
  })

  it('keeps the sighting open and says so when closing fails', async () => {
    const actions = new FakeActions()
    actions.closeError = new Error('denied')
    const { user, onSightingClosed } = setup({ actions })
    await user.click(screen.getByRole('button', { name: 'Cerrar avistamiento' }))
    await user.click(screen.getByRole('button', { name: 'Sí, cerrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cerrar el avistamiento. Probá de nuevo.')
    expect(onSightingClosed).not.toHaveBeenCalled()
    // can try again
    actions.closeError = null
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, cerrar' }))
    await waitFor(() => expect(onSightingClosed).toHaveBeenCalledTimes(1))
  })
})

describe('comments', () => {
  const render2 = (props: Partial<Parameters<typeof SightingDetail>[0]> = {}) => {
    const sighting = makeSighting({ author_id: AUTHOR })
    const comments = new FakeCommentsSource({ id: 'user-1', name: 'Luna' })
    comments.rows = [makeComment({ sighting_id: sighting.id, body: 'Lo vi recién' })]
    const onSignIn = vi.fn()
    render(
      <SightingDetail
        sighting={sighting}
        now={now}
        onClose={vi.fn()}
        actions={new FakeActions()}
        currentUserId="user-1"
        onSightingClosed={vi.fn()}
        comments={comments}
        onSignIn={onSignIn}
        {...props}
      />,
    )
    return { sighting, comments, onSignIn, user: userEvent.setup() }
  }

  it('shows the thread of the sighting with its count', async () => {
    const { comments, sighting } = render2()
    expect(await screen.findByText('Lo vi recién')).toBeInTheDocument()
    expect(screen.getByText('1 comentario')).toBeInTheDocument()
    expect(comments.listCalls).toEqual([sighting.id])
  })

  it('shows no thread when comments are not available (Supabase not configured)', () => {
    render2({ comments: null })
    expect(screen.queryByText('Comentarios')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Escribí un comentario')).not.toBeInTheDocument()
  })

  it('starts the thread of another sighting from scratch when one is opened after the other', async () => {
    const first = makeSighting({ description: 'Primera' })
    const second = makeSighting({ description: 'Segunda' })
    const comments = new FakeCommentsSource()
    comments.rows = [makeComment({ sighting_id: first.id, body: 'Del primero' }), makeComment({ sighting_id: second.id, body: 'Del segundo' })]
    const props = { now, onClose: vi.fn(), actions: null, currentUserId: 'user-1', onSightingClosed: vi.fn(), comments, onSignIn: vi.fn() }
    const { rerender } = render(<SightingDetail sighting={first} {...props} />)
    await screen.findByText('Del primero')
    rerender(<SightingDetail sighting={second} {...props} />)
    expect(await screen.findByText('Del segundo')).toBeInTheDocument()
    expect(screen.queryByText('Del primero')).not.toBeInTheDocument()
  })

  it('asks a signed-out visitor to sign in through the app', async () => {
    const { user, onSignIn } = render2({ currentUserId: null })
    await user.click(await screen.findByRole('button', { name: 'Ingresar para comentar' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })

  it('expands to full height and back (phones)', async () => {
    const { user } = render2()
    const dialog = screen.getByRole('dialog', { name: 'Detalle del avistamiento' })
    const toggle = screen.getByRole('button', { name: 'Expandir detalle' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(dialog).not.toHaveClass('detail-expanded')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Contraer detalle' })).toHaveAttribute('aria-expanded', 'true')
    expect(dialog).toHaveClass('detail-expanded')
    await user.click(screen.getByRole('button', { name: 'Contraer detalle' }))
    expect(dialog).not.toHaveClass('detail-expanded')
  })

  it('keeps the previous behaviour: the close button still closes the detail', async () => {
    const onClose = vi.fn()
    const { user } = render2({ onClose })
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('lifts itself above the on-screen keyboard', () => {
    const viewport = { height: 500, offsetTop: 0, scale: 1, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('innerHeight', 800)
    render2()
    expect(screen.getByRole('dialog', { name: 'Detalle del avistamiento' }).style.getPropertyValue('--keyboard-inset')).toBe('300px')
  })
})

describe('sharing and directions', () => {
  const sighting = makeSighting({ status: 'injured', species: 'dog', address: 'Av. Mitre 1200', author_id: 'secret-author-id', lat: -34.6035, lng: -58.3815 })
  const draw = () => {
    render(<SightingDetail sighting={sighting} now={now} onClose={vi.fn()} actions={null} currentUserId={null} onSightingClosed={vi.fn()} />)
    return userEvent.setup()
  }
  const link = () => `${window.location.origin}/?avistamiento=${sighting.id}`

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share')
    vi.restoreAllMocks()
  })

  it('shares through the Web Share API when the browser has it', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { configurable: true, value: share })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const user = draw()
    await user.click(screen.getByRole('button', { name: 'Compartir' }))
    expect(share).toHaveBeenCalledWith({ title: 'AlertaAnimal', text: 'Herido · Perro\nCerca de Av. Mitre 1200', url: link() })
    expect(open).not.toHaveBeenCalled()
  })

  it('opens WhatsApp with the message and the link of the sighting when it cannot share', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const user = draw()
    await user.click(screen.getByRole('button', { name: 'Compartir' }))
    expect(open).toHaveBeenCalledTimes(1)
    const [url, target, features] = open.mock.calls[0]
    expect(target).toBe('_blank')
    expect(features).toContain('noopener')
    const text = new URL(String(url)).searchParams.get('text')
    expect(String(url).startsWith('https://wa.me/?text=')).toBe(true)
    expect(text).toBe(`Herido · Perro\nCerca de Av. Mitre 1200\n${link()}`)
    expect(String(url)).not.toContain('secret-author-id')
  })

  it('offers "Cómo llegar" as a new-tab link to the public point', () => {
    draw()
    const directions = screen.getByRole('link', { name: 'Cómo llegar' })
    expect(directions).toHaveAttribute('href', 'https://www.google.com/maps/dir/?api=1&destination=-34.6035,-58.3815')
    expect(directions).toHaveAttribute('target', '_blank')
    expect(directions.getAttribute('rel')).toContain('noopener')
  })
})
