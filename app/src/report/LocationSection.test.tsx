import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lastMap } from '../test/fakeMaplibre'
import { LocationSection, type ReportLocation } from './LocationSection'
import { makeServices, stubGps } from './testing'

const fallback = { lat: -34.6037, lng: -58.3816 }

function setup(location: ReportLocation | null = null) {
  const services = makeServices()
  const onLocation = vi.fn()
  const view = render(<LocationSection search={services.addressSearch} theme="light" fallbackCenter={fallback} location={location} onLocation={onLocation} />)
  return { services, onLocation, view, user: userEvent.setup() }
}

beforeEach(() => vi.unstubAllGlobals())

describe('LocationSection', () => {
  it('uses the GPS right away when it is accurate (<= 50 m) and centers the map there', async () => {
    stubGps({ latitude: -34.61, longitude: -58.39, accuracy: 15 })
    const { onLocation } = setup()
    await waitFor(() => expect(onLocation).toHaveBeenCalledWith({ lat: -34.61, lng: -58.39, source: 'gps', accuracy: 15 }))
    expect(lastMap().jumpTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-58.39, -34.61] }))
  })

  it('shows the location card with the accuracy once the GPS location is the report location', () => {
    stubGps({ latitude: -34.61, longitude: -58.39, accuracy: 15 })
    setup({ lat: -34.61, lng: -58.39, source: 'gps', accuracy: 15 })
    expect(screen.getByText('Usando tu ubicación')).toBeInTheDocument()
    expect(screen.getByText('±15 m')).toBeInTheDocument()
    expect(screen.getByText('GPS')).toBeInTheDocument()
  })

  it('asks to confirm when the GPS is worse than 50 m: centers the map but does not use it yet', async () => {
    stubGps({ latitude: -34.61, longitude: -58.39, accuracy: 180 })
    const { onLocation, user } = setup()
    expect(await screen.findByText('Ubicación poco precisa')).toBeInTheDocument()
    expect(screen.getByText(/±180 m/)).toBeInTheDocument()
    expect(lastMap().jumpTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-58.39, -34.61] }))
    // the map now shows the poor fix, so no earlier spot may stay as the report location
    expect(onLocation.mock.calls).toEqual([[null]])

    await user.click(screen.getByRole('button', { name: 'Usar esta ubicación' }))
    expect(onLocation).toHaveBeenCalledWith({ lat: -34.61, lng: -58.39, source: 'gps', accuracy: 180 })
    expect(screen.queryByText('Ubicación poco precisa')).not.toBeInTheDocument()
  })

  it('moving the pin on the map sets the location and drops the pending confirmation', async () => {
    stubGps({ latitude: -34.61, longitude: -58.39, accuracy: 180 })
    const { onLocation } = setup()
    await screen.findByText('Ubicación poco precisa')
    const map = lastMap()
    map.center = { lng: -58.4, lat: -34.62 }
    act(() => map.emit('moveend', { originalEvent: {} }))
    expect(onLocation).toHaveBeenCalledWith({ lat: -34.62, lng: -58.4, source: 'pin' })
    expect(screen.queryByText('Ubicación poco precisa')).not.toBeInTheDocument()
  })

  it('ignores map moves that were not made by the user (our own jumps)', async () => {
    stubGps({ latitude: -34.61, longitude: -58.39, accuracy: 15 })
    const { onLocation } = setup()
    await waitFor(() => expect(onLocation).toHaveBeenCalledTimes(1))
    act(() => lastMap().emit('moveend', undefined))
    expect(onLocation).toHaveBeenCalledTimes(1)
  })

  it('starts the map at the fallback center', () => {
    stubGps({ errorCode: 1 })
    setup()
    expect(lastMap().options.center).toEqual([fallback.lng, fallback.lat])
  })

  it.each([
    [1, /permiso de ubicación/],
    [2, /mejor señal/],
  ])('explains a GPS failure (code %i) and keeps the map and the address search usable', async (code, text) => {
    stubGps({ errorCode: code })
    const { onLocation } = setup()
    expect(await screen.findByText('No pudimos usar tu ubicación')).toBeInTheDocument()
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByLabelText('Buscar una dirección')).toBeEnabled()
    expect(onLocation).not.toHaveBeenCalled()
  })

  it('tells the user when the browser has no geolocation', async () => {
    vi.stubGlobal('navigator', {})
    setup()
    expect(await screen.findByText(/no permite obtener la ubicación/)).toBeInTheDocument()
  })

  it('picking an address moves the map there and sets the location', async () => {
    stubGps({ errorCode: 1 })
    const { services, onLocation, user } = setup()
    services.suggestions = [{ label: 'AV MITRE 1200, Avellaneda, Buenos Aires', lat: -34.66, lng: -58.36 }]
    await user.type(screen.getByLabelText('Buscar una dirección'), 'Av Mitre 1200')
    await user.click(await screen.findByRole('button', { name: 'AV MITRE 1200, Avellaneda, Buenos Aires' }, { timeout: 2000 }))
    expect(onLocation).toHaveBeenCalledWith({ lat: -34.66, lng: -58.36, source: 'address', label: 'AV MITRE 1200, Avellaneda, Buenos Aires' })
    expect(lastMap().jumpTo).toHaveBeenCalledWith(expect.objectContaining({ center: [-58.36, -34.66] }))
  })

  it('a poor fix after a good one drops the old location until it is confirmed', async () => {
    const reply = { latitude: -34.61, longitude: -58.39, accuracy: 15 }
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: reply }) } })
    const { onLocation, user } = setup()
    await waitFor(() => expect(onLocation).toHaveBeenCalledWith(expect.objectContaining({ source: 'gps' })))
    onLocation.mockClear()

    Object.assign(reply, { latitude: -34.7, longitude: -58.5, accuracy: 400 })
    await user.click(screen.getByRole('button', { name: 'Usar mi ubicación' }))
    await screen.findByText('Ubicación poco precisa')
    expect(onLocation.mock.calls).toEqual([[null]])
  })

  it('a late GPS answer does not override a location the user already chose', async () => {
    let answer: (p: unknown) => void = () => {}
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => (answer = ok) } })
    const { onLocation } = setup()
    act(() => {
      lastMap().center = { lng: -58.5, lat: -34.5 }
      lastMap().emit('moveend', { originalEvent: {} })
    })
    expect(onLocation).toHaveBeenCalledTimes(1)
    await act(async () => answer({ coords: { latitude: -34.61, longitude: -58.39, accuracy: 10 } }))
    expect(onLocation).toHaveBeenCalledTimes(1)
  })

  it('"Usar mi ubicación" asks the GPS again', async () => {
    const gps = stubGps({ errorCode: 2 })
    const { user } = setup()
    await screen.findByText('No pudimos usar tu ubicación')
    gps.mockClear()
    await user.click(screen.getByRole('button', { name: 'Usar mi ubicación' }))
    expect(gps).toHaveBeenCalledTimes(1)
  })

  it('shows the center pin over the map and a prompt while the GPS is still answering', () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: () => {} } })
    setup()
    expect(screen.getByTestId('location-pin')).toBeInTheDocument()
    expect(screen.getByText(/podés mover el mapa/)).toBeInTheDocument()
  })
})
