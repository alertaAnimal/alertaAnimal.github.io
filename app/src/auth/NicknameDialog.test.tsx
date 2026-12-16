import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FakeAuth } from './testing'
import { NicknameDialog } from './NicknameDialog'

function setup() {
  const auth = new FakeAuth({ id: 'g1', displayName: 'Gabriela Gómez', account: 'google', nicknameOffered: false })
  const onDone = vi.fn()
  render(<NicknameDialog auth={auth} onDone={onDone} />)
  return { auth, onDone, user: userEvent.setup() }
}

const input = () => screen.getByLabelText('Apodo')

describe('NicknameDialog (L20 D)', () => {
  it('offers a nickname for anonymity, with an empty field and the focus in it', () => {
    setup()
    expect(screen.getByRole('dialog', { name: '¿Querés usar un apodo?' })).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText(/nombre de Google/)).toBeInTheDocument()
    expect(screen.getByText(/Configuración/)).toBeInTheDocument()
    expect(input()).toHaveValue('')
    expect(input()).toHaveFocus()
  })

  it('saves the nickname as the display name, marks the offer as answered and finishes', async () => {
    const { auth, onDone, user } = setup()
    await user.type(input(), '  Gata Voladora ')
    await user.click(screen.getByRole('button', { name: 'Guardar apodo' }))
    expect(auth.nameUpdates).toEqual(['Gata Voladora'])
    expect(auth.offerMarks).toBe(1)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('can be skipped: keeps the name, marks the offer as answered', async () => {
    const { auth, onDone, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(auth.nameUpdates).toEqual([])
    expect(auth.offerMarks).toBe(1)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('skips with Escape too', async () => {
    const { auth, onDone, user } = setup()
    await user.keyboard('{Escape}')
    expect(auth.offerMarks).toBe(1)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it.each([['an empty nickname', ''], ['one character', 'a'], ['41 characters', 'x'.repeat(41)]])('refuses %s, with the same message as the profile', async (_label, text) => {
    const { auth, onDone, user } = setup()
    if (text) await user.type(input(), text)
    await user.click(screen.getByRole('button', { name: 'Guardar apodo' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un nombre de 2 a 40 caracteres.')
    expect(auth.nameUpdates).toEqual([])
    expect(auth.offerMarks).toBe(0)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('stays open and says why when saving fails, so the user can retry or skip', async () => {
    const { auth, onDone, user } = setup()
    auth.updateResult = { ok: false, error: 'network' }
    await user.type(input(), 'Gata')
    await user.click(screen.getByRole('button', { name: 'Guardar apodo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión. Revisá tu internet e intentá de nuevo.')
    expect(auth.offerMarks).toBe(0)
    expect(onDone).not.toHaveBeenCalled()
    expect(input()).toHaveValue('Gata')
  })
})
