export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'alertaanimal.theme'
export const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Browser UI color per theme; matches --color-surface in index.css. */
const THEME_COLOR: Record<ResolvedTheme, string> = {
  light: '#ffffff',
  dark: '#14171a',
}

const ORDER: ThemePreference[] = ['system', 'light', 'dark']

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

export function readPreference(storage: Storage): ThemePreference {
  const stored = storage.getItem(THEME_STORAGE_KEY)
  return ORDER.includes(stored as ThemePreference) ? (stored as ThemePreference) : 'system'
}

export function nextPreference(current: ThemePreference): ThemePreference {
  return ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]
}

export function applyTheme(doc: Document, theme: ResolvedTheme): void {
  doc.documentElement.dataset.theme = theme
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
}
