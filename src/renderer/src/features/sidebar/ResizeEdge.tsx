import { useRef } from 'react'
import { SIDEBAR, useSidebar } from '@renderer/store/sidebar'

// What the rest of the window keeps, which is also its min-width in Workspace.
const REST = 620
const KEY_STEP = 16

// The line between the sidebar and the rest. ui-sdk's Resizable sizes panels as a share of the
// window, which would stretch the sidebar with it.
export function ResizeEdge(): React.JSX.Element {
  const width = useSidebar((s) => s.width)
  const setWidth = useSidebar((s) => s.setWidth)
  const drag = useRef<{ x: number; width: number } | null>(null)

  // The width on screen, which a small window can hold below the one that was set.
  const shown = (edge: HTMLElement): number =>
    edge.parentElement?.getBoundingClientRect().width ?? width
  const resize = (to: number): void => {
    const max = Math.min(SIDEBAR.max, window.innerWidth - REST)
    setWidth(Math.round(Math.max(SIDEBAR.min, Math.min(max, to))))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the sidebar"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR.min}
      aria-valuemax={SIDEBAR.max}
      aria-valuetext={`${width} pixels wide`}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, width: shown(event.currentTarget) }
      }}
      onPointerMove={(event) => {
        if (drag.current) resize(drag.current.width + event.clientX - drag.current.x)
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onDoubleClick={() => resize(SIDEBAR.width)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        resize(shown(event.currentTarget) + (event.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP))
      }}
      className="absolute inset-y-0 -right-1 z-10 w-[7px] cursor-col-resize outline-none app-no-drag after:absolute after:inset-y-0 after:left-[2px] after:w-[2px] hover:after:bg-accent/60 focus-visible:after:bg-accent active:after:bg-accent"
    />
  )
}
