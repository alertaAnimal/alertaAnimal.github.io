import { describe, expect, it } from 'vitest'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'

describe('labels (es-AR)', () => {
  it('names every status', () => {
    expect(STATUS_LABEL).toEqual({ lost: 'Perdido', injured: 'Herido', with_me: 'Lo tiene alguien', rescued: 'Rescatado' })
  })
  it('names every species', () => {
    expect(SPECIES_LABEL).toEqual({ dog: 'Perro', cat: 'Gato', other: 'Otro' })
  })
})
