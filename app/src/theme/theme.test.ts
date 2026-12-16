import { beforeEach, describe, expect, it } from 'vitest'
import {
  THEME_STORAGE_KEY,
  applyTheme,
  nextPreference,
  readPreference,
  resolveTheme,
} from './theme'

describe('resolveTheme', () => {
  it('follows the system when the preference is system', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('uses the explicit preference regardless of the system', () => {
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')
  })
})

describe('readPreference', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to system when nothing is stored', () => {
    expect(readPreference(localStorage)).toBe('system')
  })

  it('returns a stored valid preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    expect(readPreference(localStorage)).toBe('dark')
  })

  it('ignores an invalid stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'purple')
    expect(readPreference(localStorage)).toBe('system')
  })
})

describe('nextPreference', () => {
  it('cycles system → light → dark → system', () => {
    expect(nextPreference('system')).toBe('light')
    expect(nextPreference('light')).toBe('dark')
    expect(nextPreference('dark')).toBe('system')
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
