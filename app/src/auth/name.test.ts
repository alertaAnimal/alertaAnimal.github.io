import { describe, expect, it } from 'vitest'
import { initialsOf, parseDisplayName } from './name'

describe('parseDisplayName', () => {
  it('trims the name', () => {
    expect(parseDisplayName('  Ana Pérez  ')).toEqual({ ok: true, name: 'Ana Pérez' })
  })

  it('accepts the 2 and 40 character limits', () => {
    expect(parseDisplayName('Jo')).toEqual({ ok: true, name: 'Jo' })
    expect(parseDisplayName('a'.repeat(40))).toEqual({ ok: true, name: 'a'.repeat(40) })
  })

  it('rejects empty, blank and one-character names', () => {
    for (const input of ['', '   ', 'a', '  a  ']) {
      expect(parseDisplayName(input)).toEqual({ ok: false, message: 'Escribí un nombre de 2 a 40 caracteres.' })
    }
  })

  it('rejects names over 40 characters after trimming', () => {
    expect(parseDisplayName('a'.repeat(41)).ok).toBe(false)
    expect(parseDisplayName(`  ${'a'.repeat(40)}  `).ok).toBe(true)
  })
})

describe('initialsOf', () => {
  it('uses the first letter of the first two words, uppercased', () => {
    expect(initialsOf('ana test')).toBe('AT')
    expect(initialsOf('Juan Carlos Pérez')).toBe('JC')
    expect(initialsOf('  luna ')).toBe('L')
  })

  it('falls back to a question mark when there is nothing to show', () => {
    expect(initialsOf('   ')).toBe('?')
  })
})
