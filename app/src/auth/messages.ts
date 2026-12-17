import type { AuthErrorCode } from './auth'

export const AUTH_ERROR_MESSAGE: Record<AuthErrorCode, string> = {
  invalid_name: 'Escribí un nombre de 2 a 40 caracteres.',
  network: 'No hay conexión. Revisá tu internet e intentá de nuevo.',
  anonymous_disabled: 'El ingreso con nombre todavía no está disponible.',
  google_not_configured: 'El ingreso con Google todavía no está configurado. Probá con tu nombre.',
  rate_limited: 'Hubo demasiados intentos. Esperá unos minutos e intentá de nuevo.',
  unknown: 'No pudimos ingresar. Probá de nuevo en un rato.',
}
