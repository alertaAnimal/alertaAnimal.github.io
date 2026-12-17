import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FakeAuth } from './auth/testing'
import { FakeCommentsSource, makeComment } from './comments/testing'
import { FakeSightingsSource, makeSighting } from './sightings/testing'
import { lastMap } from './test/fakeMaplibre'
import { locateAt } from './test/geolocation'

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

async function renderApp({ auth = new FakeAuth() } = {}) {
  const sighting = makeSighting({ description: 'Perro marrón con collar rojo' })
  const source = new FakeSightingsSource()
  source.rows = [sighting]
  const comments = new FakeCommentsSource({ id: 'user-1', name: 'Luna' })
  comments.rows = [makeComment({ sighting_id: sighting.id, body: 'Lo vi en la plaza', author_name: 'Martín' })]
  render(<App source={source} auth={auth} comments={comments} />)
  act(() => {
    lastMap().emit('style.load')
    lastMap().emit('moveend')
    source.setStatus('connected')
  })
  const user = userEvent.setup()
  await locateAt(user) // "Cerca tuyo" lists sightings around the user
  await user.click(await screen.findByRole('button', { name: /Perro marrón con collar rojo/ }))
  return { sighting, comments, auth, user }
}

const detail = () => within(screen.getByRole('dialog', { name: 'Detalle del avistamiento' }))

describe('the comment thread in the sighting detail', () => {
  it('shows the thread of the opened sighting to a signed-out visitor, with an invitation to sign in', async () => {
    const { comments, sighting } = await renderApp()
    expect(await detail().findByText('Lo vi en la plaza')).toBeInTheDocument()
    expect(detail().getByText('1 comentario')).toBeInTheDocument()
    expect(comments.listCalls).toEqual([sighting.id])
    expect(detail().queryByLabelText('Escribí un comentario')).not.toBeInTheDocument()
    expect(detail().getByText('Ingresá para comentar y responder.')).toBeInTheDocument()
  })

  it('opens the existing sign-in sheet from the invitation, and offers the composer once signed in', async () => {
    const { user } = await renderApp()
    await detail().findByText('Lo vi en la plaza')
    await user.click(detail().getByRole('button', { name: 'Ingresar para comentar' }))
    const sheet = screen.getByRole('dialog', { name: 'Ingresar' })
    await user.type(within(sheet).getByLabelText('¿Cómo te llamamos?'), 'Luna')
    await user.click(within(sheet).getByRole('button', { name: 'Entrar' }))
    expect(screen.queryByRole('dialog', { name: 'Ingresar' })).not.toBeInTheDocument()
    // The detail stayed open and now offers the composer.
    expect(detail().getByLabelText('Escribí un comentario')).toBeInTheDocument()
    expect(detail().queryByText('Ingresá para comentar y responder.')).not.toBeInTheDocument()
  })

  it('lets a signed-in user comment and see it in the thread', async () => {
    const { user, comments, sighting } = await renderApp({ auth: new FakeAuth({ id: 'user-1', displayName: 'Luna' }) })
    await detail().findByText('Lo vi en la plaza')
    await user.type(detail().getByLabelText('Escribí un comentario'), 'Voy para allá')
    await user.click(detail().getByRole('button', { name: 'Enviar comentario' }))
    expect(await detail().findByText('Voy para allá')).toBeInTheDocument()
    expect(comments.added).toEqual([{ sightingId: sighting.id, parentId: null, body: 'Voy para allá' }])
    expect(detail().getByText('2 comentarios')).toBeInTheDocument()
  })

  it('shows a comment that arrives live while the detail is open', async () => {
    const { comments, sighting } = await renderApp()
    await detail().findByText('Lo vi en la plaza')
    act(() => comments.emit(makeComment({ sighting_id: sighting.id, body: 'Nuevo en vivo', author_name: 'Carla' })))
    expect(detail().getByText('Nuevo en vivo')).toBeInTheDocument()
  })

  it('stops listening when the detail closes', async () => {
    const { comments, user } = await renderApp()
    await detail().findByText('Lo vi en la plaza')
    await user.click(detail().getByRole('button', { name: 'Cerrar' }))
    expect(comments.unsubscribed).toBe(true)
  })
})
