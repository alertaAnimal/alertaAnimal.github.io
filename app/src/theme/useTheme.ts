import { useEffect, useState } from 'react'
import {
  DARK_QUERY,
  THEME_STORAGE_KEY,
  applyTheme,
  readPreference,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from './theme'

/** Theme preference persisted in localStorage, following the OS while set to "system". */
export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(() => readPreference(localStorage))
  const [systemDark, setSystemDark] = useState(() => matchMedia(DARK_QUERY).matches)
  const theme: ResolvedTheme = resolveTheme(preference, systemDark)

  useEffect(() => {
    const query = matchMedia(DARK_QUERY)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyTheme(document, theme)
  }, [theme])

  const choose = (next: ThemePreference) => {
    localStorage.setItem(THEME_STORAGE_KEY, next)
    setPreference(next)
  }

  return { preference, theme, choose }
}
