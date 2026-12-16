/** Only two modes (S13). The default is light; the system setting is not followed. */
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'alertaanimal.theme'

/** Browser UI color per theme; matches --color-surface in index.css. */
const THEME_COLOR: Record<ResolvedTheme, string> = {
  light: '#ffffff',
  dark: '#14171a',
}

/** The saved theme. Anything but "dark" (nothing, the old "system" value, garbage) is light. */
export function readTheme(storage: Storage): ResolvedTheme {
  return storage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
}

export function toggleTheme(current: ResolvedTheme): ResolvedTheme {
  return current === 'dark' ? 'light' : 'dark'
}

export function applyTheme(doc: Document, theme: ResolvedTheme): void {
  doc.documentElement.dataset.theme = theme
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
}
