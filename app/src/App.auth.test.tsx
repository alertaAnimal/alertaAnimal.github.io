import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FakeAuth } from './auth/testing'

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

describe('App sign-in', () => {
  it('offers "Ingresar" to visitors and opens the sign-in dialog', async () => {
    render(<App source={null} auth={new FakeAuth()} />)
    const user = userEvent.setup()
    expect(banner().queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument()

    await user.click(banner().getByRole('button', { name: 'Ingresar' }))
    expect(screen.getByRole('dialog', { name: 'Ingresar' })).toBeInTheDocument()
  })

  it('returns the focus to the button when the dialog closes', async () => {
    render(<App source={null} auth={new FakeAuth()} />)
    const user = userEvent.setup()
    const button = banner().getByRole('button', { name: 'Ingresar' })

    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Mirar el mapa sin cuenta' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('shows the initials and the name once signed in through the dialog; "Salir" now lives in Configuración', async () => {
    render(<App source={null} auth={new FakeAuth()} />)
    const user = userEvent.setup()

    await user.click(banner().getByRole('button', { name: 'Ingresar' }))
    await user.type(screen.getByLabelText('¿Cómo te llamamos?'), 'Ana Test')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(banner().getByText('Ana Test')).toBeInTheDocument()
    expect(banner().getByText('AT')).toBeInTheDocument()
    expect(banner().getByRole('button', { name: 'Configuración' })).toBeInTheDocument()
    expect(banner().queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument()
    expect(banner().queryByRole('button', { name: 'Ingresar' })).not.toBeInTheDocument()
  })

  it('shows a returning user (session restored) and signs out from Configuración', async () => {
    const auth = new FakeAuth({ id: 'u1', displayName: 'Luna' })
    render(<App source={null} auth={auth} />)
    const user = userEvent.setup()

    expect(banner().getByText('Luna')).toBeInTheDocument()
    await user.click(banner().getByRole('button', { name: 'Configuración' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Configuración' })).getByRole('button', { name: 'Salir' }))

    expect(auth.signOutCalls).toBe(1)
    expect(screen.queryByRole('dialog', { name: 'Configuración' })).not.toBeInTheDocument()
    expect(banner().getByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
  })

  it('explains that data is not configured when Supabase is missing', async () => {
    render(<App source={null} auth={null} />)
    const user = userEvent.setup()

    await user.click(banner().getByRole('button', { name: 'Ingresar' }))
    expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Datos no configurados')
  })
})
