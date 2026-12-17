import { useEffect, useState } from 'react'

/**
 * How many pixels the on-screen keyboard covers at the bottom of the layout viewport. Phones overlay the
 * keyboard on fixed elements (it resizes only the visual viewport), so a bottom sheet lifts itself by this much
 * to keep its composer visible. 0 without the Visual Viewport API, and while pinch-zoomed (zoom shrinks it too).
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => setInset(viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)))
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  return inset
}
