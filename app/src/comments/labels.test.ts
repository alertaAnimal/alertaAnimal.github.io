import { describe, expect, it } from 'vitest'
import { commentCountLabel } from './labels'

describe('commentCountLabel', () => {
  it.each([
    [0, 'Sin comentarios'],
    [1, '1 comentario'],
    [2, '2 comentarios'],
    [25, '25 comentarios'],
  ])('%i → %s', (count, label) => {
    expect(commentCountLabel(count)).toBe(label)
  })
})
