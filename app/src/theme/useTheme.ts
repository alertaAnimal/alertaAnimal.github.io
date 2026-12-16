import { useEffect, useState } from 'react'
import { THEME_STORAGE_KEY, applyTheme, readTheme, type ResolvedTheme } from './theme'

/** Theme (light or dark) persisted in localStorage. */
export function useTheme() {
  const [theme, setTheme] = useState<ResolvedTheme>(() => readTheme(localStorage))

  useEffect(() => {
    applyTheme(document, theme)
  }, [theme])

  const choose = (next: ResolvedTheme) => {
    localStorage.setItem(THEME_STORAGE_KEY, next)
    setTheme(next)
  }

  return { theme, choose }
}
