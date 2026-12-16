import { beforeEach, describe, expect, it } from 'vitest'
import { THEME_STORAGE_KEY, applyTheme, readTheme, toggleTheme } from './theme'

describe('readTheme', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to light when nothing is stored', () => {
    expect(readTheme(localStorage)).toBe('light')
  })

  it('returns a stored light or dark', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    expect(readTheme(localStorage)).toBe('dark')
    localStorage.setItem(THEME_STORAGE_KEY, 'light')
    expect(readTheme(localStorage)).toBe('light')
  })

  it('resolves a stored "system" (the removed third mode) to light', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'system')
    expect(readTheme(localStorage)).toBe('light')
  })

  it('resolves an invalid stored value to light', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'purple')
    expect(readTheme(localStorage)).toBe('light')
  })
})

describe('toggleTheme', () => {
  it('switches between light and dark', () => {
    expect(toggleTheme('light')).toBe('dark')
    expect(toggleTheme('dark')).toBe('light')
  })
})

describe('applyTheme', () => {
  it('sets data-theme and the browser theme color', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff">'
    applyTheme(document, 'dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#14171a')

    applyTheme(document, 'light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#ffffff')
  })
})
