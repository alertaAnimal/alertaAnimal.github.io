import type { Species, Status } from './source'

export const STATUS_LABEL: Record<Status, string> = {
  lost: 'Perdido',
  injured: 'Herido',
  with_me: 'Lo tiene alguien',
  rescued: 'Rescatado',
}

export const SPECIES_LABEL: Record<Species, string> = {
  dog: 'Perro',
  cat: 'Gato',
  other: 'Otro',
}
