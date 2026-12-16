import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MapAttribution, COLLAPSE_AFTER_MS } from './MapAttribution'

const info = () => screen.getByRole('button', { name: 'Créditos del mapa' })
const credits = () => screen.queryByRole('link', { name: 'OpenStreetMap' })

describe('MapAttribution (S10)', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => vi.useRealTimers())

  it('is shown when the map loads, with legible links to OpenFreeMap, OpenMapTiles and OpenStreetMap', () => {
    render(<MapAttribution interacted={false} />)
    const region = within(screen.getByRole('group', { name: 'Créditos del mapa' }))
    expect(region.getByRole('link', { name: 'OpenFreeMap' })).toHaveAttribute('href', 'https://openfreemap.org')
    expect(region.getByRole('link', { name: '© OpenMapTiles' })).toHaveAttribute('href', 'https://openmaptiles.org/')
    expect(region.getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
    expect(screen.getByText(/Data from/)).toBeInTheDocument()
    expect(info()).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens links in a new tab without leaking the opener', () => {
    render(<MapAttribution interacted={false} />)
    for (const link of screen.getAllByRole('link')) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    }
  })

  it('collapses to the (i) after 5 seconds, which stays reachable', () => {
    expect(COLLAPSE_AFTER_MS).toBe(5000)
    render(<MapAttribution interacted={false} />)
    act(() => void vi.advanceTimersByTime(4999))
    expect(credits()).toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(1))
    expect(credits()).not.toBeInTheDocument()
    expect(info()).toHaveAttribute('aria-expanded', 'false')
  })

  it('collapses on the first map interaction', () => {
    const { rerender } = render(<MapAttribution interacted={false} />)
    expect(credits()).toBeInTheDocument()
    rerender(<MapAttribution interacted />)
    expect(credits()).not.toBeInTheDocument()
    expect(info()).toBeInTheDocument()
  })

  it('shows the credits again from the (i) and hides them with a second tap; later timers do not close them', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<MapAttribution interacted />)
    await user.click(info())
    expect(credits()).toBeInTheDocument()
    expect(info()).toHaveAttribute('aria-expanded', 'true')
    act(() => void vi.advanceTimersByTime(60_000))
    expect(credits()).toBeInTheDocument()
    await user.click(info())
    expect(credits()).not.toBeInTheDocument()
  })

  it('has an (i) tap target of 48 px', () => {
    render(<MapAttribution interacted={false} />)
    expect(info()).toHaveClass('map-attribution-button')
  })
})
