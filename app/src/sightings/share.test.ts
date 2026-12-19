import { describe, expect, it, vi } from 'vitest'
import { directionsUrl, shareMessage, shareSighting, whatsappUrl } from './share'
import { makeSighting } from './testing'

const ORIGIN = 'https://alerta.example'

describe('shareMessage', () => {
  it('says the status, the species and the approximate address', () => {
    const sighting = makeSighting({ status: 'injured', species: 'dog', address: 'Av. Mitre 1200' })
    expect(shareMessage(sighting)).toBe('Herido · Perro\nCerca de Av. Mitre 1200')
  })

  it('leaves the address line out when there is none', () => {
    expect(shareMessage(makeSighting({ status: 'with_me', species: 'cat', address: null }))).toBe('Lo tiene alguien · Gato')
  })

  it('carries nothing else of the sighting: no coordinates, no author, no description', () => {
    const sighting = makeSighting({ author_id: 'secret-author-id', description: 'Perro marrón con collar rojo' })
    const message = shareMessage(sighting)
    expect(message).not.toContain('secret-author-id')
    expect(message).not.toContain('collar rojo')
    expect(message).not.toContain(String(sighting.lat))
    expect(message).not.toContain(String(sighting.lng))
  })
})

describe('whatsappUrl', () => {
  it('puts the encoded text in the wa.me link', () => {
    expect(whatsappUrl('Herido · Perro\nhttps://x.test/?a=1&b=2')).toBe(
      `https://wa.me/?text=${encodeURIComponent('Herido · Perro\nhttps://x.test/?a=1&b=2')}`,
    )
  })
})

describe('directionsUrl', () => {
  it('points Google Maps directions at the public (rounded) point', () => {
    expect(directionsUrl({ lat: -34.6035, lng: -58.3815 })).toBe('https://www.google.com/maps/dir/?api=1&destination=-34.6035,-58.3815')
  })
})

describe('shareSighting', () => {
  const sighting = makeSighting({ status: 'lost', species: 'cat', address: 'Calle Falsa 123' })
  const link = `${ORIGIN}/?avistamiento=${sighting.id}`

  it('uses the Web Share API when the browser has it, with the link of the sighting', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const open = vi.fn()
    await shareSighting(sighting, { origin: ORIGIN, share, open })
    expect(share).toHaveBeenCalledWith({ title: 'AlertaAnimal', text: 'Perdido · Gato\nCerca de Calle Falsa 123', url: link })
    expect(open).not.toHaveBeenCalled()
  })

  it('opens WhatsApp with the message and the link when the browser cannot share', async () => {
    const open = vi.fn()
    await shareSighting(sighting, { origin: ORIGIN, share: undefined, open })
    expect(open).toHaveBeenCalledWith(whatsappUrl(`Perdido · Gato\nCerca de Calle Falsa 123\n${link}`))
  })

  it('does nothing more when the user cancels the share sheet', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'))
    const open = vi.fn()
    await shareSighting(sighting, { origin: ORIGIN, share, open })
    expect(open).not.toHaveBeenCalled()
  })

  it('falls back to WhatsApp when sharing fails for another reason', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    const open = vi.fn()
    await shareSighting(sighting, { origin: ORIGIN, share, open })
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0]).toContain('https://wa.me/?text=')
  })
})
