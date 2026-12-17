import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AuthResult } from './auth'
import { FakeAuth } from './testing'
import { SignInDialog } from './SignInDialog'

function setup(configured = true) {
  const auth = new FakeAuth()
  const onClose = vi.fn()
  render(<SignInDialog auth={configured ? auth : null} onClose={onClose} />)
  return { auth, onClose, user: userEvent.setup() }
}

describe('SignInDialog', () => {
  it('follows the sign-in brief: name, Google, browse without an account, privacy line', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'Ingresar' })).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByLabelText('¿Cómo te llamamos?')).toHaveAttribute('placeholder', 'Tu nombre o apodo')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mirar el mapa sin cuenta' })).toBeInTheDocument()
    expect(screen.getByText('Solo mostramos tu nombre. Tu ubicación exacta se usa para el reporte, nunca se comparte en vivo.')).toBeInTheDocument()
  })

  it('puts the focus on the name field', () => {
    setup()
    expect(screen.getByLabelText('¿Cómo te llamamos?')).toHaveFocus()
  })

  it('closes with Escape and with "Mirar el mapa sin cuenta"', async () => {
    const first = setup()
    await first.user.keyboard('{Escape}')
    expect(first.onClose).toHaveBeenCalledTimes(1)

    const second = setup()
    await second.user.click(screen.getAllByRole('button', { name: 'Mirar el mapa sin cuenta' })[1])
    expect(second.onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps the focus inside the dialog when tabbing', async () => {
    const { user } = setup()
    const input = screen.getByLabelText('¿Cómo te llamamos?')
    const last = screen.getByRole('button', { name: 'Mirar el mapa sin cuenta' })

    await user.tab({ shift: true })
    expect(last).toHaveFocus()
    await user.tab()
    expect(input).toHaveFocus()
  })

  it('signs in with the trimmed name and closes', async () => {
    const { auth, onClose, user } = setup()
    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), '  Ana  ')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(auth.nameCalls).toEqual(['Ana'])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('also submits with Enter', async () => {
    const { auth, user } = setup()
    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), 'Luna{Enter}')
    expect(auth.nameCalls).toEqual(['Luna'])
  })

  it('refuses an invalid name before calling the server', async () => {
    const { auth, onClose, user } = setup()
    const input = screen.getByLabelText('¿Cómo te llamamos?')
    await user.type(input, ' a ')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un nombre de 2 a 40 caracteres.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(auth.nameCalls).toEqual([])
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each<[string, AuthResult & { ok: false }, string]>([
    ['network', { ok: false, error: 'network' }, 'No hay conexión. Revisá tu internet e intentá de nuevo.'],
    ['anonymous disabled', { ok: false, error: 'anonymous_disabled' }, 'El ingreso con nombre todavía no está disponible.'],
    ['rate limited', { ok: false, error: 'rate_limited' }, 'Hubo demasiados intentos. Esperá unos minutos e intentá de nuevo.'],
    ['unknown', { ok: false, error: 'unknown' }, 'No pudimos ingresar. Probá de nuevo en un rato.'],
  ])('shows a message and keeps the dialog open on %s', async (_label, result, message) => {
    const { auth, onClose, user } = setup()
    auth.result = result
    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('¿Cómo te llamamos?')).toHaveValue('Ana')
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('disables the actions while signing in', async () => {
    const { auth, user } = setup()
    let finish: (result: AuthResult) => void = () => {}
    auth.result = new Promise<AuthResult>((resolve) => (finish = resolve))
    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByRole('button', { name: 'Entrando…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeDisabled()

    await act(async () => finish({ ok: true }))
  })

  it('starts the Google flow', async () => {
    const { auth, user } = setup()
    await user.click(screen.getByRole('button', { name: 'Continuar con Google' }))
    expect(auth.googleCalls).toBe(1)
  })

  it('says so when Google is not configured', async () => {
    const { auth, onClose, user } = setup()
    auth.result = { ok: false, error: 'google_not_configured' }
    await user.click(screen.getByRole('button', { name: 'Continuar con Google' }))

    expect(screen.getByRole('alert')).toHaveTextContent('El ingreso con Google todavía no está configurado. Probá con tu nombre.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('explains that data is not configured when there is no auth service', async () => {
    const { onClose, user } = setup(false)

    expect(screen.getByRole('status')).toHaveTextContent('Datos no configurados')
    expect(screen.queryByLabelText('¿Cómo te llamamos?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continuar con Google' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mirar el mapa sin cuenta' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
