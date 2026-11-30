import { useLayoutEffect, type RefObject } from 'react'

/** Distinguish actual pointer input from browser-sticky :focus-visible after
 * a programmatic focus restoration. Never blur, steal focus or rerender rows. */
export function usePointerFocus(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const doc = element.ownerDocument
    // Keep the native focus-visible fallback until an actual input arrives;
    // a route entered by keyboard must retain its initial focus indication.
    const pointer = () => { element.dataset.focusInput = 'pointer' }
    const keyboard = (event: KeyboardEvent) => {
      if (!['Alt', 'Control', 'Meta'].includes(event.key)) element.dataset.focusInput = 'keyboard'
    }
    doc.addEventListener('pointerdown', pointer, { capture: true, passive: true })
    doc.addEventListener('keydown', keyboard, true)
    return () => {
      doc.removeEventListener('pointerdown', pointer, true)
      doc.removeEventListener('keydown', keyboard, true)
      delete element.dataset.focusInput
    }
  }, [root])
}
