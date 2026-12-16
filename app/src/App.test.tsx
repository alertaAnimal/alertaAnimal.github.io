import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { THEME_STORAGE_KEY } from './theme/theme'

function mockSystemDark(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-color-scheme: dark)' ? dark : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

describe('App shell', () => {
  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  it('shows the brand and the main regions', () => {
    mockSystemDark(false)
    render(<App />)
    expect(screen.getByRole('banner')).toHaveTextContent('AlertaAnimal')
    expect(screen.getByRole('main', { name: 'Mapa de avistamientos' })).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Avistamientos cercanos' })).toBeInTheDocument()
  })

  it('shows the map credits when the app opens, with the (i) to bring them back (S10)', () => {
    mockSystemDark(false)
    render(<App />)
    expect(screen.getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '© OpenMapTiles' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Créditos del mapa' })).toBeInTheDocument()
  })

  it('starts light by default, even when the system is dark (S13)', () => {
    mockSystemDark(true)
    render(<App />)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(screen.getByRole('button', { name: 'Tema: claro' })).toBeInTheDocument()
  })

  it('has only two modes: the toggle goes light → dark → light and remembers it', async () => {
    mockSystemDark(false)
    render(<App />)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Tema: claro' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    await user.click(screen.getByRole('button', { name: 'Tema: oscuro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(screen.queryByRole('button', { name: /según el sistema/ })).not.toBeInTheDocument()
  })

  it('keeps the theme toggle in the top bar', () => {
    mockSystemDark(false)
    render(<App />)
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Tema: claro' })).toBeInTheDocument()
  })

  it('no longer follows OS theme changes', () => {
    const listeners = new Set<(event: { matches: boolean }) => void>()
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
    }))
    render(<App />)
    expect(document.documentElement.dataset.theme).toBe('light')

    act(() => listeners.forEach((listener) => listener({ matches: true })))
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('resolves a stored "system" value to light', () => {
    mockSystemDark(true)
    localStorage.setItem(THEME_STORAGE_KEY, 'system')
    render(<App />)
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('restores a saved theme on start', () => {
    mockSystemDark(false)
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    render(<App />)
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
