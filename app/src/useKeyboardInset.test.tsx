import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKeyboardInset } from './useKeyboardInset'

function stubViewport(initial: { height: number; offsetTop?: number; scale?: number }, innerHeight = 800) {
  const listeners = new Map<string, () => void>()
  const viewport = {
    height: initial.height,
    offsetTop: initial.offsetTop ?? 0,
    scale: initial.scale ?? 1,
    addEventListener: vi.fn((name: string, cb: () => void) => listeners.set(name, cb)),
    removeEventListener: vi.fn((name: string) => listeners.delete(name)),
  }
  vi.stubGlobal('visualViewport', viewport)
  vi.stubGlobal('innerHeight', innerHeight)
  return { viewport, fire: (name: string) => act(() => listeners.get(name)?.()), listeners }
}

afterEach(() => vi.unstubAllGlobals())

describe('useKeyboardInset', () => {
  it('is 0 when the visual viewport fills the window', () => {
    stubViewport({ height: 800 })
    expect(renderHook(() => useKeyboardInset()).result.current).toBe(0)
  })

  it('is the space the keyboard takes at the bottom, and follows the viewport', () => {
    const { viewport, fire } = stubViewport({ height: 500 })
    const { result } = renderHook(() => useKeyboardInset())
    expect(result.current).toBe(300)
    viewport.height = 800
    fire('resize')
    expect(result.current).toBe(0)
  })

  it('subtracts the scroll of the visual viewport', () => {
    const { viewport, fire } = stubViewport({ height: 500, offsetTop: 100 })
    const { result } = renderHook(() => useKeyboardInset())
    expect(result.current).toBe(200)
    viewport.offsetTop = 300
    fire('scroll')
    expect(result.current).toBe(0)
  })

  it('ignores pinch-zoom, which also shrinks the visual viewport', () => {
    stubViewport({ height: 400, scale: 2 })
    expect(renderHook(() => useKeyboardInset()).result.current).toBe(0)
  })

  it('is 0 without the Visual Viewport API', () => {
    vi.stubGlobal('visualViewport', undefined)
    expect(renderHook(() => useKeyboardInset()).result.current).toBe(0)
  })

  it('stops listening when it unmounts', () => {
    const { viewport, listeners } = stubViewport({ height: 500 })
    renderHook(() => useKeyboardInset()).unmount()
    expect(viewport.removeEventListener).toHaveBeenCalledTimes(2)
    expect(listeners.size).toBe(0)
  })
})
