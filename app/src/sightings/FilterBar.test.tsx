import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FilterBar } from './FilterBar'
import { DEFAULT_FILTERS, type Filters } from './filters'

function setup(filters: Filters = DEFAULT_FILTERS) {
  const onChange = vi.fn()
  render(<FilterBar filters={filters} onChange={onChange} />)
  return { onChange, user: userEvent.setup() }
}

describe('FilterBar', () => {
  describe('one button on phones (C5)', () => {
    it('has a "Filtros" button, closed at first', () => {
      setup()
      const button = screen.getByRole('button', { name: 'Filtros' })
      expect(button).toHaveAttribute('aria-expanded', 'false')
      const sheet = document.getElementById(button.getAttribute('aria-controls')!)
      expect(sheet).toContainElement(screen.getByRole('group', { name: 'Especie' }))
      expect(sheet).toContainElement(screen.getByRole('group', { name: 'Estado' }))
      expect(sheet).toContainElement(screen.getByRole('group', { name: 'Antigüedad' }))
    })

    it('shows no badge without active filters', () => {
      setup()
      expect(screen.queryByTestId('filters-badge')).not.toBeInTheDocument()
    })

    it('shows how many filters are active in a badge, and says it in the accessible name', () => {
      setup({ species: 'cat', status: 'injured', age: 'all' })
      expect(screen.getByTestId('filters-badge')).toHaveTextContent('2')
      expect(screen.getByRole('button', { name: 'Filtros (2 activos)' })).toBeInTheDocument()
    })

    it('uses the singular for one active filter', () => {
      setup({ ...DEFAULT_FILTERS, age: '24h' })
      expect(screen.getByRole('button', { name: 'Filtros (1 activo)' })).toBeInTheDocument()
    })

    it('opens and closes the sheet with the button', async () => {
      const { user } = setup()
      const button = screen.getByRole('button', { name: 'Filtros' })
      await user.click(button)
      expect(button).toHaveAttribute('aria-expanded', 'true')
      await user.click(button)
      expect(button).toHaveAttribute('aria-expanded', 'false')
    })

    it('closes the sheet with "Listo" and with Escape', async () => {
      const { user } = setup()
      const button = screen.getByRole('button', { name: 'Filtros' })
      await user.click(button)
      await user.click(screen.getByRole('button', { name: 'Listo' }))
      expect(button).toHaveAttribute('aria-expanded', 'false')
      await user.click(button)
      await user.keyboard('{Escape}')
      expect(button).toHaveAttribute('aria-expanded', 'false')
    })

    it('keeps the sheet open while filters are changed, so several can be picked in one go', async () => {
      const { user } = setup()
      await user.click(screen.getByRole('button', { name: 'Filtros' }))
      await user.click(within(screen.getByRole('group', { name: 'Especie' })).getByRole('button', { name: 'Gatos' }))
      expect(screen.getByRole('button', { name: 'Filtros' })).toHaveAttribute('aria-expanded', 'true')
    })
  })

  describe('same filters and behavior', () => {
    it('offers the three groups with the same options', () => {
      setup()
      const names = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('button').map((b) => b.textContent)
      expect(names('Especie')).toEqual(['Todos', 'Perros', 'Gatos', 'Otros'])
      expect(names('Estado')).toEqual(['Cualquier estado', 'Perdido', 'Herido', 'Lo tiene alguien', 'Rescatado'])
      expect(names('Antigüedad')).toEqual(['Últimas 24 h', 'Últimas 72 h', 'Todas'])
    })

    it('marks the active option of each group as pressed', () => {
      setup({ species: 'dog', status: 'rescued', age: '72h' })
      const pressed = (group: string) => within(screen.getByRole('group', { name: group })).getByRole('button', { pressed: true }).textContent
      expect(pressed('Especie')).toBe('Perros')
      expect(pressed('Estado')).toBe('Rescatado')
      expect(pressed('Antigüedad')).toBe('Últimas 72 h')
    })

    it('reports one changed filter at a time, keeping the others', async () => {
      const { onChange, user } = setup({ species: 'dog', status: 'all', age: 'all' })
      await user.click(within(screen.getByRole('group', { name: 'Estado' })).getByRole('button', { name: 'Herido' }))
      expect(onChange).toHaveBeenCalledWith({ species: 'dog', status: 'injured', age: 'all' })
      await user.click(within(screen.getByRole('group', { name: 'Antigüedad' })).getByRole('button', { name: 'Últimas 24 h' }))
      expect(onChange).toHaveBeenLastCalledWith({ species: 'dog', status: 'all', age: '24h' })
    })
  })
})
