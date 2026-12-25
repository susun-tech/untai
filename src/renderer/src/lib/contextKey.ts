import type { KeyboardEvent } from 'react'

// Shift+F10 opens the menu of a right-click area. Chromium does that by itself, but not on a Mac.
export function openOnKey(event: KeyboardEvent<Element>, area: Element | null): void {
  if (event.key !== 'F10' || !event.shiftKey || event.defaultPrevented) return
  event.preventDefault()
  area?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
}
