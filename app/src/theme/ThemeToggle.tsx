import { toggleTheme, type ResolvedTheme } from './theme'

const LABEL: Record<ResolvedTheme, string> = {
  light: 'claro',
  dark: 'oscuro',
}

const ICON: Record<ResolvedTheme, string> = {
  light: '☀',
  dark: '☾',
}

type Props = {
  theme: ResolvedTheme
  onChange: (next: ResolvedTheme) => void
}

export function ThemeToggle({ theme, onChange }: Props) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={`Tema: ${LABEL[theme]}`}
      title={`Tema: ${LABEL[theme]} (tocá para cambiar)`}
      onClick={() => onChange(toggleTheme(theme))}
    >
      <span aria-hidden="true">{ICON[theme]}</span>
    </button>
  )
}
