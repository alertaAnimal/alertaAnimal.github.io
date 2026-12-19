import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AddressSearch, ADDRESS_DEBOUNCE_MS } from './AddressSearch'
import { makeServices } from './testing'

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => vi.useRealTimers())

const setup = () => {
  const services = makeServices()
  services.suggestions = [
    { label: 'AV MITRE 1200, Avellaneda, Buenos Aires', lat: -34.66, lng: -58.36 },
    { label: 'AV MITRE 1200, La Capital, Santa Fe', lat: -31.49, lng: -60.73 },
  ]
  const onPick = vi.fn()
  render(<AddressSearch search={services.addressSearch} onPick={onPick} />)
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  return { services, onPick, user, input: screen.getByLabelText('Buscar una dirección') }
}

describe('AddressSearch', () => {
  it('waits for the user to stop typing and then makes a single request', async () => {
    const { services, user, input } = setup()
    await user.type(input, 'Av Mitre 1200')
    expect(services.suggest).not.toHaveBeenCalled()
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    await waitFor(() => expect(services.suggest).toHaveBeenCalledTimes(1))
    expect(services.suggest.mock.calls[0][0]).toBe('Av Mitre 1200')
    expect(await screen.findByRole('button', { name: 'AV MITRE 1200, Avellaneda, Buenos Aires' })).toBeInTheDocument()
  })

  it('does not search for fewer than 3 characters', async () => {
    const { services, user, input } = setup()
    await user.type(input, 'Av')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS * 2)
    expect(services.suggest).not.toHaveBeenCalled()
  })

  it('hands the chosen suggestion to the form, fills the field and closes the list without searching again', async () => {
    const { services, onPick, user, input } = setup()
    await user.type(input, 'Av Mitre 1200')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    await user.click(await screen.findByRole('button', { name: 'AV MITRE 1200, Avellaneda, Buenos Aires' }))
    expect(onPick).toHaveBeenCalledWith({ label: 'AV MITRE 1200, Avellaneda, Buenos Aires', lat: -34.66, lng: -58.36 })
    expect(input).toHaveValue('AV MITRE 1200, Avellaneda, Buenos Aires')
    expect(screen.queryByRole('button', { name: /La Capital/ })).not.toBeInTheDocument()
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS * 2)
    expect(services.suggest).toHaveBeenCalledTimes(1)
  })

  it('suggests including a street number when nothing is found', async () => {
    const { services, user, input } = setup()
    services.suggestions = []
    await user.type(input, 'Calle Inventada')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    expect(await screen.findByText(/No encontramos esa dirección/)).toHaveTextContent('calle y altura')
  })

  it('says the search failed and that the map still works', async () => {
    const { services, user, input } = setup()
    services.suggestError = new Error('offline')
    await user.type(input, 'Av Mitre 1200')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    expect(await screen.findByText(/No pudimos buscar direcciones/)).toHaveTextContent('mover el mapa')
  })

  it('ignores a slow answer for text that was already replaced', async () => {
    const services = makeServices()
    const resolvers: ((s: { label: string; lat: number; lng: number }[]) => void)[] = []
    services.suggest.mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)))
    render(<AddressSearch search={services.addressSearch} onPick={vi.fn()} />)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const input = screen.getByLabelText('Buscar una dirección')
    await user.type(input, 'Mitre 100')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    await user.type(input, '0')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    await waitFor(() => expect(resolvers).toHaveLength(2))
    resolvers[1]([{ label: 'NUEVA 1000', lat: -34, lng: -58 }])
    resolvers[0]([{ label: 'VIEJA 100', lat: -35, lng: -59 }])
    expect(await screen.findByRole('button', { name: 'NUEVA 1000' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'VIEJA 100' })).not.toBeInTheDocument()
  })
})

describe('AddressSearch ordering by proximity (B7)', () => {
  const rosario = { label: 'AV MITRE 1200, Rosario, Santa Fe', lat: -32.95, lng: -60.65 }
  const avellaneda = { label: 'AV MITRE 1200, Avellaneda, Buenos Aires', lat: -34.66, lng: -58.36 }
  const sanMartin = { label: 'AV MITRE 1200, San Martín, Buenos Aires', lat: -34.58, lng: -58.54 }
  const buttons = () => within(screen.getByRole('list', { name: 'Direcciones sugeridas' })).getAllByRole('button').map((b) => b.textContent)

  async function search(near: { lat: number; lng: number } | null, suggestions = [rosario, avellaneda, sanMartin]) {
    const services = makeServices()
    services.suggestions = suggestions
    const view = render(<AddressSearch search={services.addressSearch} onPick={vi.fn()} near={near} />)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.type(screen.getByLabelText('Buscar una dirección'), 'Av Mitre 1200')
    vi.advanceTimersByTime(ADDRESS_DEBOUNCE_MS)
    await screen.findByRole('list', { name: 'Direcciones sugeridas' })
    return { services, view }
  }

  it('lists the nearest suggestion to the given center first, keeping every result', async () => {
    await search({ lat: -34.6, lng: -58.45 })
    expect(buttons()).toEqual([sanMartin.label, avellaneda.label, rosario.label])
  })

  it('keeps the order of the service when there is no center', async () => {
    await search(null)
    expect(buttons()).toEqual([rosario.label, avellaneda.label, sanMartin.label])
  })

  it('reorders without searching again when the center changes', async () => {
    const { services, view } = await search({ lat: -34.6, lng: -58.45 })
    view.rerender(<AddressSearch search={services.addressSearch} onPick={vi.fn()} near={{ lat: -32.9, lng: -60.7 }} />)
    expect(buttons()).toEqual([rosario.label, sanMartin.label, avellaneda.label])
    expect(services.suggest).toHaveBeenCalledTimes(1)
  })

  it('keeps the service order between equally distant suggestions', async () => {
    const twin = { ...avellaneda, label: 'GEMELA' }
    await search({ lat: -34.66, lng: -58.36 }, [twin, avellaneda])
    expect(buttons()).toEqual(['GEMELA', avellaneda.label])
  })
})
