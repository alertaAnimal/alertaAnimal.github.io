import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CommentSection } from './CommentSection'
import { DELETED_PLACEHOLDER } from './schema'
import { FakeCommentsSource, SIGHTING_ID, makeComment } from './testing'

const now = Date.parse('2026-05-10T14:00:00.000Z')
const ME = { id: 'user-1', name: 'Luna' }
const at = (minute: number) => `2026-05-10T13:${String(minute).padStart(2, '0')}:00.000Z`

type Options = { rows?: ReturnType<typeof makeComment>[]; signedIn?: boolean; source?: FakeCommentsSource }

function setup({ rows, signedIn = true, source = new FakeCommentsSource(ME) }: Options = {}) {
  if (rows) source.rows = rows
  const onSignIn = vi.fn()
  const view = render(
    <CommentSection source={source} sightingId={SIGHTING_ID} currentUserId={signedIn ? ME.id : null} onSignIn={onSignIn} now={now} />,
  )
  return { source, onSignIn, view, user: userEvent.setup() }
}

const composer = () => screen.getByLabelText('Escribí un comentario')
const send = () => screen.getByRole('button', { name: 'Enviar comentario' })
const articleOf = (text: string) => screen.getByText(text).closest('article') as HTMLElement

async function write(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(composer())
  await user.paste(text)
}

describe('author names', () => {
  it('shows "Rescatista" for an author without a name, in comments and replies', async () => {
    const top = makeComment({ body: 'Lo vi en la plaza', author_name: 'Rescatista', created_at: at(50) })
    setup({ rows: [top, makeComment({ body: 'Yo también', parent_id: top.id, author_name: 'Rescatista', created_at: at(52) })] })
    await screen.findByText('Yo también')
    expect(within(articleOf('Lo vi en la plaza')).getByText('Rescatista')).toBeInTheDocument()
    expect(within(articleOf('Yo también')).getByText('Rescatista')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Responder a Rescatista' })).toBeInTheDocument()
    expect(screen.queryByText('Alguien')).not.toBeInTheDocument()
  })
})

describe('reading the thread', () => {
  it('shows the comments in chronological order with author name and relative time', async () => {
    const rows = [
      makeComment({ body: 'Tercero', author_name: 'Carla', created_at: at(55) }),
      makeComment({ body: 'Primero', author_name: 'Martín', created_at: at(50) }),
      makeComment({ body: 'Segundo', author_name: 'Lucía', created_at: at(52) }),
    ]
    setup({ rows })
    await screen.findByText('Primero')
    const articles = screen.getAllByRole('article')
    expect(articles.map((a) => within(a).getByText(/^(Primero|Segundo|Tercero)$/).textContent)).toEqual(['Primero', 'Segundo', 'Tercero'])
    expect(within(articles[0]).getByText('Martín')).toBeInTheDocument()
    expect(within(articles[0]).getByText('hace 10 min')).toBeInTheDocument()
    expect(within(articles[2]).getByText('Carla')).toBeInTheDocument()
    expect(within(articles[2]).getByText('hace 5 min')).toBeInTheDocument()
  })

  it('shows the replies under their parent, one level, in order', async () => {
    const parent = makeComment({ body: 'Lo vi en la plaza', author_name: 'Martín', created_at: at(50) })
    const other = makeComment({ body: 'Creo que es Toby', author_name: 'Carla', created_at: at(56) })
    const reply2 = makeComment({ body: 'Segunda respuesta', parent_id: parent.id, author_name: 'Lucía', created_at: at(58) })
    const reply1 = makeComment({ body: 'Primera respuesta', parent_id: parent.id, author_name: 'Lucía', created_at: at(53) })
    setup({ rows: [reply2, other, reply1, parent] })
    await screen.findByText('Lo vi en la plaza')
    const parentArticle = articleOf('Lo vi en la plaza')
    const replies = within(parentArticle.closest('li') as HTMLElement)
      .getAllByRole('article')
      .map((a) => a.textContent)
    expect(replies).toHaveLength(3)
    expect(within(parentArticle.closest('li') as HTMLElement).getByRole('list', { name: 'Respuestas a Martín' })).toBeInTheDocument()
    const order = screen.getAllByRole('article').map((a) => within(a).getByText(/^(Lo vi en la plaza|Creo que es Toby|Primera respuesta|Segunda respuesta)$/).textContent)
    expect(order).toEqual(['Lo vi en la plaza', 'Primera respuesta', 'Segunda respuesta', 'Creo que es Toby'])
  })

  it('shows the count of comments, replies included, and not the deleted ones', async () => {
    const parent = makeComment({ body: 'Uno' })
    const reply = makeComment({ body: 'Dos', parent_id: parent.id })
    const gone = makeComment({ body: 'x', deleted_at: at(55) })
    setup({ rows: [parent, reply, gone] })
    expect(await screen.findByText('2 comentarios')).toBeInTheDocument()
  })

  it('says there are no comments yet', async () => {
    setup()
    expect(await screen.findByText('Sin comentarios')).toBeInTheDocument()
    expect(screen.getByText('Todavía no hay comentarios. ¡Escribí el primero!')).toBeInTheDocument()
  })

  it('uses the singular for one comment', async () => {
    setup({ rows: [makeComment()] })
    expect(await screen.findByText('1 comentario')).toBeInTheDocument()
  })

  it('shows a loading note until the thread arrives', async () => {
    const source = new FakeCommentsSource(ME)
    source.rows = [makeComment({ body: 'Hola' })]
    setup({ source })
    expect(screen.getByText('Cargando comentarios…')).toBeInTheDocument()
    await screen.findByText('Hola')
    expect(screen.queryByText('Cargando comentarios…')).not.toBeInTheDocument()
  })

  it('says so when the thread cannot be loaded and lets the user retry', async () => {
    const source = new FakeCommentsSource(ME)
    source.listError = new Error('offline')
    const { user } = setup({ source, rows: [makeComment({ body: 'Hola' })] })
    expect(await screen.findByText('No pudimos cargar los comentarios.')).toBeInTheDocument()
    source.listError = null
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Hola')).toBeInTheDocument()
    expect(screen.queryByText('No pudimos cargar los comentarios.')).not.toBeInTheDocument()
  })

  it('asks the source for the comments of this sighting and listens to it', async () => {
    const { source } = setup()
    await screen.findByText('Sin comentarios')
    expect(source.listCalls).toEqual([SIGHTING_ID])
    expect(source.subscribedTo).toBe(SIGHTING_ID)
  })

  it('stops listening when it closes', async () => {
    const { source, view } = setup()
    await screen.findByText('Sin comentarios')
    view.unmount()
    expect(source.unsubscribed).toBe(true)
  })

  it('keeps the line breaks of a comment', async () => {
    setup({ rows: [makeComment({ body: 'Línea 1\nLínea 2' })] })
    const body = await screen.findByText(/Línea 1/)
    expect(body.textContent).toBe('Línea 1\nLínea 2')
  })
})

describe('signed-out visitors', () => {
  it('read the thread, get no composer and no reply or delete buttons', async () => {
    setup({ signedIn: false, rows: [makeComment({ body: 'Hola', author_id: ME.id })] })
    await screen.findByText('Hola')
    expect(screen.queryByLabelText('Escribí un comentario')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Responder/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument()
  })

  it('are invited to sign in, which opens the sign-in sheet', async () => {
    const { onSignIn, user } = setup({ signedIn: false })
    await screen.findByText('Sin comentarios')
    expect(screen.getByText('Ingresá para comentar y responder.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ingresar para comentar' }))
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })
})

describe('commenting', () => {
  it('sends the trimmed text, shows the comment right away and clears the box', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await write(user, '  Lo vi cerca de la plaza  ')
    await user.click(send())
    expect(source.added).toEqual([{ sightingId: SIGHTING_ID, parentId: null, body: 'Lo vi cerca de la plaza' }])
    const article = (await screen.findByText('Lo vi cerca de la plaza')).closest('article') as HTMLElement
    expect(within(article).getByText('Luna')).toBeInTheDocument()
    expect(composer()).toHaveValue('')
    expect(screen.getByText('1 comentario')).toBeInTheDocument()
  })

  it.each(['', '   '])('refuses an empty comment (%j) without sending it', async (text) => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    if (text) await write(user, text)
    await user.click(send())
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un comentario.')
    expect(source.added).toEqual([])
  })

  it('refuses more than 1000 characters, keeping the text', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    const long = 'a'.repeat(1001)
    await write(user, long)
    await user.click(send())
    expect(screen.getByRole('alert')).toHaveTextContent('El comentario puede tener hasta 1000 caracteres.')
    expect(composer()).toHaveValue(long)
    expect(source.added).toEqual([])
  })

  it('accepts exactly 1000 characters', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await write(user, 'a'.repeat(1000))
    await user.click(send())
    await waitFor(() => expect(source.added).toHaveLength(1))
    expect(source.added[0].body).toHaveLength(1000)
  })

  it('shows how many characters are left to use', async () => {
    const { user } = setup()
    await screen.findByText('Sin comentarios')
    expect(screen.getByText('0/1000')).toBeInTheDocument()
    await write(user, 'Hola')
    expect(screen.getByText('4/1000')).toBeInTheDocument()
  })

  it('clears the validation message as soon as the user types again', async () => {
    const { user } = setup()
    await screen.findByText('Sin comentarios')
    await user.click(send())
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await user.type(composer(), 'a')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('blocks a second send while one is on the way', async () => {
    const source = new FakeCommentsSource(ME)
    let release: () => void = () => {}
    source.addGate = new Promise((resolve) => (release = resolve))
    const { user } = setup({ source })
    await screen.findByText('Sin comentarios')
    await write(user, 'Hola')
    await user.click(send())
    expect(send()).toBeDisabled()
    await user.click(send())
    release()
    await screen.findByText('Hola')
    expect(source.added).toHaveLength(1)
    expect(send()).toBeEnabled()
  })

  it('says so when sending fails, keeps the text and lets the user try again', async () => {
    const source = new FakeCommentsSource(ME)
    source.addError = new Error('offline')
    const { user } = setup({ source })
    await screen.findByText('Sin comentarios')
    await write(user, 'Hola')
    await user.click(send())
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos enviar tu comentario. Probá de nuevo.')
    expect(composer()).toHaveValue('Hola')
    expect(screen.queryByText('Hola', { selector: 'p' })).not.toBeInTheDocument()
    source.addError = null
    await user.click(send())
    expect(await screen.findByText('Hola', { selector: 'p' })).toBeInTheDocument()
    expect(source.added).toHaveLength(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('sending with the keyboard', () => {
  it.each([
    ['Ctrl+Enter', '{Control>}{Enter}{/Control}'],
    ['Cmd+Enter', '{Meta>}{Enter}{/Meta}'],
  ])('%s sends the comment, like the button', async (_, keys) => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await write(user, 'Lo vi en la plaza')
    await user.keyboard(keys)
    expect(source.added).toEqual([{ sightingId: SIGHTING_ID, parentId: null, body: 'Lo vi en la plaza' }])
    expect(await screen.findByText('Lo vi en la plaza', { selector: 'p' })).toBeInTheDocument()
    expect(composer()).toHaveValue('')
  })

  it('plain Enter inserts a newline and sends nothing', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await write(user, 'Primera línea')
    await user.keyboard('{Enter}Segunda')
    expect(composer()).toHaveValue('Primera línea\nSegunda')
    expect(source.added).toEqual([])
  })

  it('Ctrl+Enter validates like the button: an empty comment shows the message and sends nothing', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await user.click(composer())
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un comentario.')
    expect(source.added).toEqual([])
    expect(composer()).toHaveValue('')
  })

  it('Ctrl+Enter sends a reply under the comment it answers', async () => {
    const top = makeComment({ body: 'Lo vi en la plaza', author_name: 'Martín', created_at: at(50) })
    const { source, user } = setup({ rows: [top] })
    await screen.findByText('Lo vi en la plaza')
    await user.click(screen.getByRole('button', { name: 'Responder a Martín' }))
    await user.type(composer(), 'Voy para allá')
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(source.added).toEqual([{ sightingId: SIGHTING_ID, parentId: top.id, body: 'Voy para allá' }])
  })

  it('does not send twice while a send is in flight', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await write(user, 'Una vez')
    await user.keyboard('{Control>}{Enter}{Enter}{/Control}')
    await screen.findByText('Una vez', { selector: 'p' })
    expect(source.added).toHaveLength(1)
  })
})

describe('replying', () => {
  const parent = () => makeComment({ body: 'Lo vi en la plaza', author_name: 'Martín', created_at: at(50) })

  it('offers "Responder" on top-level comments only', async () => {
    const top = parent()
    setup({ rows: [top, makeComment({ body: 'Una respuesta', parent_id: top.id, author_name: 'Lucía', created_at: at(52) })] })
    await screen.findByText('Una respuesta')
    expect(screen.getAllByRole('button', { name: /^Responder/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Responder a Martín' })).toBeInTheDocument()
  })

  it('does not offer it on a deleted comment', async () => {
    setup({ rows: [makeComment({ deleted_at: at(51), body: DELETED_PLACEHOLDER })] })
    await screen.findByText(DELETED_PLACEHOLDER)
    expect(screen.queryByRole('button', { name: /^Responder/ })).not.toBeInTheDocument()
  })

  it('shows "Respondiendo a X ×" and sends the reply under that comment', async () => {
    const top = parent()
    const { source, user } = setup({ rows: [top] })
    await screen.findByText('Lo vi en la plaza')
    await user.click(screen.getByRole('button', { name: 'Responder a Martín' }))
    expect(screen.getByRole('button', { name: 'Cancelar respuesta a Martín' })).toHaveTextContent('Respondiendo a Martín')
    expect(composer()).toHaveFocus()

    await user.type(composer(), 'Gracias, voy para allá')
    await user.click(send())
    expect(source.added).toEqual([{ sightingId: SIGHTING_ID, parentId: top.id, body: 'Gracias, voy para allá' }])
    const reply = (await screen.findByText('Gracias, voy para allá')).closest('article') as HTMLElement
    expect(within(articleOf('Lo vi en la plaza').closest('li') as HTMLElement).getAllByRole('article')).toContain(reply)
    expect(screen.queryByRole('button', { name: /Cancelar respuesta/ })).not.toBeInTheDocument()
  })

  it('cancels the reply with the chip: the next comment is top-level and the text stays', async () => {
    const { source, user } = setup({ rows: [parent()] })
    await screen.findByText('Lo vi en la plaza')
    await user.click(screen.getByRole('button', { name: 'Responder a Martín' }))
    await user.type(composer(), 'Hola')
    await user.click(screen.getByRole('button', { name: 'Cancelar respuesta a Martín' }))
    expect(screen.queryByRole('button', { name: /Cancelar respuesta/ })).not.toBeInTheDocument()
    expect(composer()).toHaveValue('Hola')
    await user.click(send())
    await waitFor(() => expect(source.added).toEqual([{ sightingId: SIGHTING_ID, parentId: null, body: 'Hola' }]))
  })

  it('keeps the reply target when sending fails', async () => {
    const top = parent()
    const source = new FakeCommentsSource(ME)
    source.addError = new Error('offline')
    const { user } = setup({ source, rows: [top] })
    await screen.findByText('Lo vi en la plaza')
    await user.click(screen.getByRole('button', { name: 'Responder a Martín' }))
    await user.type(composer(), 'Hola')
    await user.click(send())
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Cancelar respuesta a Martín' })).toBeInTheDocument()
  })

  it('answering a different comment moves the target', async () => {
    const a = parent()
    const b = makeComment({ body: 'Creo que es Toby', author_name: 'Carla', created_at: at(55) })
    const { user } = setup({ rows: [a, b] })
    await screen.findByText('Creo que es Toby')
    await user.click(screen.getByRole('button', { name: 'Responder a Martín' }))
    await user.click(screen.getByRole('button', { name: 'Responder a Carla' }))
    expect(screen.getAllByRole('button', { name: /^Cancelar respuesta/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Cancelar respuesta a Carla' })).toBeInTheDocument()
  })
})

describe('live updates', () => {
  it('adds a comment that arrives live without loading the thread again', async () => {
    const { source } = setup({ rows: [makeComment({ body: 'Primero', created_at: at(50) })] })
    await screen.findByText('Primero')
    act(() => source.emit(makeComment({ body: 'Llegó en vivo', author_name: 'Carla', created_at: at(58) })))
    expect(screen.getByText('Llegó en vivo')).toBeInTheDocument()
    expect(screen.getByText('Carla')).toBeInTheDocument()
    expect(screen.getByText('2 comentarios')).toBeInTheDocument()
    expect(source.listCalls).toHaveLength(1)
  })

  it('places a live comment in chronological order and a live reply under its parent', async () => {
    const top = makeComment({ body: 'Padre', created_at: at(50) })
    const later = makeComment({ body: 'Posterior', created_at: at(55) })
    const { source } = setup({ rows: [top, later] })
    await screen.findByText('Padre')
    act(() => source.emit(makeComment({ body: 'Respuesta viva', parent_id: top.id, created_at: at(57) })))
    act(() => source.emit(makeComment({ body: 'Intermedio', created_at: at(52) })))
    const order = screen.getAllByRole('article').map((a) => within(a).getByText(/^(Padre|Posterior|Respuesta viva|Intermedio)$/).textContent)
    expect(order).toEqual(['Padre', 'Respuesta viva', 'Intermedio', 'Posterior'])
  })

  it('does not duplicate a comment that arrives twice', async () => {
    const { source } = setup({ rows: [makeComment({ body: 'Primero' })] })
    await screen.findByText('Primero')
    const live = makeComment({ body: 'Una vez', created_at: at(58) })
    act(() => source.emit(live))
    act(() => source.emit(live))
    expect(screen.getAllByText('Una vez')).toHaveLength(1)
  })

  it('does not duplicate my own comment when its live echo arrives', async () => {
    const { source, user } = setup()
    await screen.findByText('Sin comentarios')
    await write(user, 'Mío')
    await user.click(send())
    await screen.findByText('Mío', { selector: 'p' })
    act(() => source.emit(source.rows[0]))
    expect(screen.getAllByText('Mío', { selector: 'p' })).toHaveLength(1)
    expect(screen.getByText('1 comentario')).toBeInTheDocument()
  })

  it('shows a live soft delete as the placeholder, keeps the replies and lowers the count', async () => {
    const top = makeComment({ body: 'Texto original', created_at: at(50) })
    const reply = makeComment({ body: 'Mi respuesta', parent_id: top.id, created_at: at(52) })
    const { source } = setup({ rows: [top, reply] })
    await screen.findByText('Texto original')
    act(() => source.emit({ ...top, body: DELETED_PLACEHOLDER, deleted_at: at(59) }))
    expect(screen.queryByText('Texto original')).not.toBeInTheDocument()
    expect(screen.getByText(DELETED_PLACEHOLDER)).toBeInTheDocument()
    expect(screen.getByText('Mi respuesta')).toBeInTheDocument()
    expect(screen.getByText('1 comentario')).toBeInTheDocument()
  })

  it('reloads the thread after the connection came back, keeping what was already shown', async () => {
    const first = makeComment({ body: 'Primero', created_at: at(50) })
    const { source } = setup({ rows: [first] })
    await screen.findByText('Primero')
    act(() => source.setStatus('connected'))
    expect(source.listCalls).toHaveLength(1)
    source.rows.push(makeComment({ body: 'Perdido mientras estaba offline', created_at: at(57) }))
    act(() => source.setStatus('disconnected'))
    act(() => source.setStatus('connected'))
    expect(await screen.findByText('Perdido mientras estaba offline')).toBeInTheDocument()
    expect(source.listCalls).toHaveLength(2)
    expect(screen.getAllByText('Primero')).toHaveLength(1)
  })

  it('shows a comment that arrived while the first load was still on the way', async () => {
    const source = new FakeCommentsSource(ME)
    source.rows = [makeComment({ body: 'Del servidor', created_at: at(50) })]
    setup({ source })
    act(() => source.emit(makeComment({ body: 'En vivo temprano', created_at: at(51) })))
    expect(await screen.findByText('Del servidor')).toBeInTheDocument()
    expect(screen.getByText('En vivo temprano')).toBeInTheDocument()
  })
})

describe('deleting my own comment', () => {
  const mine = () => makeComment({ body: 'Se me escapó', author_id: ME.id, author_name: 'Luna', created_at: at(50) })

  it('offers it only on my own, not deleted comments', async () => {
    const own = mine()
    const gone = makeComment({ author_id: ME.id, deleted_at: at(51), body: DELETED_PLACEHOLDER, created_at: at(51) })
    setup({ rows: [own, makeComment({ body: 'De otra persona', created_at: at(52) }), gone] })
    await screen.findByText('De otra persona')
    expect(screen.getAllByRole('button', { name: 'Eliminar comentario' })).toHaveLength(1)
    expect(within(articleOf('Se me escapó')).getByRole('button', { name: 'Eliminar comentario' })).toBeInTheDocument()
  })

  it('asks for confirmation first and does nothing if the user cancels', async () => {
    const { source, user } = setup({ rows: [mine()] })
    await screen.findByText('Se me escapó')
    await user.click(screen.getByRole('button', { name: 'Eliminar comentario' }))
    expect(screen.getByText('¿Eliminar este comentario?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText('¿Eliminar este comentario?')).not.toBeInTheDocument()
    expect(screen.getByText('Se me escapó')).toBeInTheDocument()
    expect(source.deleted).toEqual([])
  })

  it('soft-deletes it once confirmed: the placeholder shows and the replies stay', async () => {
    const own = mine()
    const reply = makeComment({ body: 'Una respuesta', parent_id: own.id, created_at: at(52) })
    const { source, user } = setup({ rows: [own, reply] })
    await screen.findByText('Se me escapó')
    await user.click(screen.getByRole('button', { name: 'Eliminar comentario' }))
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    expect(await screen.findByText(DELETED_PLACEHOLDER)).toBeInTheDocument()
    expect(source.deleted).toEqual([own.id])
    expect(screen.queryByText('Se me escapó')).not.toBeInTheDocument()
    expect(screen.getByText('Una respuesta')).toBeInTheDocument()
    expect(screen.getByText('1 comentario')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar comentario' })).not.toBeInTheDocument()
    expect(screen.queryByText('¿Eliminar este comentario?')).not.toBeInTheDocument()
  })

  it('says so and keeps the comment when deleting fails', async () => {
    const source = new FakeCommentsSource(ME)
    source.deleteError = new Error('denied')
    const { user } = setup({ source, rows: [mine()] })
    await screen.findByText('Se me escapó')
    await user.click(screen.getByRole('button', { name: 'Eliminar comentario' }))
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos eliminar el comentario. Probá de nuevo.')
    expect(screen.getByText('Se me escapó')).toBeInTheDocument()
    source.deleteError = null
    await user.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
    expect(await screen.findByText(DELETED_PLACEHOLDER)).toBeInTheDocument()
  })
})
