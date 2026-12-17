import { beforeEach, describe, expect, it, vi } from 'vitest'
import html from '../../index.html?raw'
import { THEME_STORAGE_KEY } from './theme'

/** The inline script in index.html that applies the theme before the first paint. */
function runPrepaintScript() {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]
  if (!script) throw new Error('pre-paint script not found in index.html')
  new Function(script)()
}

const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')

describe('pre-paint theme script (index.html)', () => {
  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff">'
    // The phone is in dark mode: the script must not care.
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('dark'), media: query }))
  })

  it('is light by default, even when the system is dark', () => {
    runPrepaintScript()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(themeColor()).toBe('#ffffff')
  })

  it('applies a saved dark theme with its browser color', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    runPrepaintScript()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(themeColor()).toBe('#14171a')
  })

  it.each(['system', 'purple', 'light'])('resolves a stored %s to light', (stored) => {
    localStorage.setItem(THEME_STORAGE_KEY, stored)
    runPrepaintScript()
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})
