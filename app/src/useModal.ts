import { useEffect, type KeyboardEvent, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)'

/**
 * Behavior of a modal dialog, like the sign-in sheet's: the focus moves in when it opens (to `initialFocus`, or the
 * first control) and goes back to what opened it on close; Tab stays inside; Escape calls `onEscape`.
 * Returns the keydown handler for the dialog element.
 */
export function useModal(dialog: RefObject<HTMLElement | null>, onEscape: () => void, initialFocus?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const first = initialFocus?.current ?? dialog.current?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    return () => opener?.focus()
    // Refs never change: this runs on open and on close.
  }, [dialog, initialFocus])

  return (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onEscape()
    if (event.key !== 'Tab') return
    // Controls that Tab can reach (a tab that is not selected has tabindex -1).
    const items = [...(dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((item) => item.tabIndex >= 0)
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }
}
