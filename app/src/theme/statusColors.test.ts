import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { STATUS_COLOR } from '../map/layers'
import type { Status } from '../sightings/source'

// Vitest runs from app/ (npm test); a ?raw import of CSS comes back empty under Vitest.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
const STATUSES: Status[] = ['lost', 'injured', 'with_me', 'rescued']

const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1].toLowerCase()

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('status colors in the UI (S11)', () => {
  it.each(STATUSES)('the %s tag uses the same color as its map pin', (status) => {
    expect(token(`--status-${status}`)).toBe(STATUS_COLOR[status])
    expect(css).toMatch(new RegExp(`\\.tag-${status}\\s*\\{[^}]*background:\\s*var\\(--status-${status}\\)[^}]*color:\\s*var\\(--on-status-${status}\\)`))
  })

  it.each(STATUSES)('the %s tag text has AA contrast (4.5:1) on its fill, in light and dark', (status) => {
    // The tag colors are not redefined for the dark theme, so one check covers both.
    expect(/:root\[data-theme='dark'\]\s*\{[^}]*\}/.exec(css)?.[0]).not.toContain(`--status-${status}`)
    expect(contrast(token(`--status-${status}`)!, token(`--on-status-${status}`)!)).toBeGreaterThanOrEqual(4.5)
  })
})
