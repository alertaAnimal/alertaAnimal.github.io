import { nextPreference, type ThemePreference } from './theme'

const LABEL: Record<ThemePreference, string> = {
  system: 'según el sistema',
  light: 'claro',
  dark: 'oscuro',
}

const ICON: Record<ThemePreference, string> = {
  system: 'A',
  light: '☀',
  dark: '☾',
}

type Props = {
  preference: ThemePreference
  onChange: (next: ThemePreference) => void
}

export function ThemeToggle({ preference, onChange }: Props) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={`Tema: ${LABEL[preference]}`}
      title={`Tema: ${LABEL[preference]} (tocá para cambiar)`}
      onClick={() => onChange(nextPreference(preference))}
    >
      <span aria-hidden="true">{ICON[preference]}</span>
    </button>
  )
}
