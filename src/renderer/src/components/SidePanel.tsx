import { useRef, type ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'
import { PANELS, usePanels, type PanelId } from '@renderer/store/panels'

const KEY_STEP = 16

// A panel at the left or right of the window, whose inner edge drags to resize it. ui-sdk's
// Resizable sizes panels as a share of the window, which would stretch them with it.
export function SidePanel({
  id,
  as: Panel,
  side,
  label,
  resizeLabel,
  fills = false,
  className,
  children
}: {
  id: PanelId
  as: 'nav' | 'aside'
  side: 'left' | 'right'
  label: string
  resizeLabel: string
  // It covers what is beside it, and has no edge to drag.
  fills?: boolean
  className?: string
  children: ReactNode
}): React.JSX.Element {
  const { min, max, rest, width: initial } = PANELS[id]
  const width = usePanels((s) => s.widths[id])
  const setWidth = usePanels((s) => s.setWidth)
  const drag = useRef<{ x: number; width: number } | null>(null)
  const outwards = side === 'left' ? 1 : -1

  // The width on screen, which a small window can hold below the one that was set.
  const shown = (edge: HTMLElement): number =>
    edge.parentElement?.getBoundingClientRect().width ?? width
  const resize = (edge: HTMLElement, to: number): void => {
    const room = (edge.parentElement?.parentElement?.clientWidth ?? Infinity) - rest
    setWidth(id, Math.round(Math.max(min, Math.min(max, room, to))))
  }

  return (
    <Panel
      aria-label={label}
      style={fills ? undefined : { width, minWidth: min }}
      className={cn(
        'flex flex-col',
        fills
          ? 'absolute inset-0 z-20'
          : ['relative border-line', side === 'left' ? 'border-r' : 'border-l'],
        className
      )}
    >
      {children}
      {!fills && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeLabel}
          aria-valuenow={width}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuetext={`${width} pixels wide`}
          tabIndex={0}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = { x: event.clientX, width: shown(event.currentTarget) }
          }}
          onPointerMove={(event) => {
            const from = drag.current
            if (from) resize(event.currentTarget, from.width + (event.clientX - from.x) * outwards)
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onDoubleClick={(event) => resize(event.currentTarget, initial)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            const by = (event.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP) * outwards
            resize(event.currentTarget, shown(event.currentTarget) + by)
          }}
          className={cn(
            'absolute inset-y-0 z-10 w-[7px] cursor-col-resize outline-none app-no-drag after:absolute after:inset-y-0 after:w-[2px] hover:after:bg-accent/60 focus-visible:after:bg-accent active:after:bg-accent',
            side === 'left' ? '-right-1 after:left-[2px]' : '-left-1 after:left-[3px]'
          )}
        />
      )}
    </Panel>
  )
}
