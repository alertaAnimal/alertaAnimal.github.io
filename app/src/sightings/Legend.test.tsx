import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { STATUS_COLOR } from '../map/layers'
import { SPECIES_ICON_PATH } from '../map/speciesIcons'
import { Legend } from './Legend'
import { SPECIES_LABEL, STATUS_LABEL } from './labels'

describe('Legend (C4)', () => {
  it('is a small "Referencias" button, closed at first', () => {
    render(<Legend />)
    expect(screen.getByRole('button', { name: 'Referencias' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Referencias del mapa' })).not.toBeInTheDocument()
  })

  it('opens and closes with the button', async () => {
    const user = userEvent.setup()
    render(<Legend />)
    const button = screen.getByRole('button', { name: 'Referencias' })
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('group', { name: 'Referencias del mapa' })).toBeInTheDocument()
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: 'Referencias del mapa' })).not.toBeInTheDocument()
  })

  it('closes with Escape', async () => {
    const user = userEvent.setup()
    render(<Legend />)
    await user.click(screen.getByRole('button', { name: 'Referencias' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'Referencias del mapa' })).not.toBeInTheDocument()
  })

  it('lists the four statuses with their labels and the exact pin color', async () => {
    const user = userEvent.setup()
    render(<Legend />)
    await user.click(screen.getByRole('button', { name: 'Referencias' }))
    const list = within(screen.getByRole('list', { name: 'Estado' }))
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Herido',
      'Perdido',
      'Lo tiene alguien',
      'Rescatado',
    ])
    expect(Object.values(STATUS_LABEL).sort()).toEqual(['Herido', 'Lo tiene alguien', 'Perdido', 'Rescatado'])
    for (const [status, label] of Object.entries(STATUS_LABEL)) {
      const swatch = list.getByText(label).parentElement!.querySelector('.legend-swatch') as HTMLElement
      expect(swatch.style.backgroundColor).toBe(hexToRgb(STATUS_COLOR[status as keyof typeof STATUS_COLOR]))
    }
  })

  it('lists the species icons with their labels', async () => {
    const user = userEvent.setup()
    render(<Legend />)
    await user.click(screen.getByRole('button', { name: 'Referencias' }))
    const list = within(screen.getByRole('list', { name: 'Especie' }))
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Perro', 'Gato', 'Otro'])
    for (const [species, label] of Object.entries(SPECIES_LABEL)) {
      const path = list.getByText(label).parentElement!.querySelector('svg path')
      expect(path).toHaveAttribute('d', SPECIES_ICON_PATH[species as keyof typeof SPECIES_ICON_PATH])
      expect(list.getByText(label).parentElement!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    }
  })
})

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`
}
