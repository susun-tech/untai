// Untai's own drag and drop, on pointer events. A press that moves past a few pixels lifts a copy of
// the element, which follows the pointer; whatever has `data-drop` under the pointer is the target.
// Escape puts it back. Letting go glides the copy to where the element is by then.
const THRESHOLD = 5
// How close to an edge scrolls, and the most pixels it scrolls each frame.
const EDGE = 48
const SPEED = 14

export interface DragHandlers {
  onStart: () => void
  // The `data-drop` under the pointer, each time it changes.
  onOver: (target: string | null) => void
  // Where it was dropped, or null when it was put back.
  onEnd: (target: string | null) => void
  // The element once `onEnd` has moved it, or null when it is no longer shown.
  landing: () => HTMLElement | null
}

// How far to scroll for a pointer at `at`, in a box from `start` to `end`: faster nearer the edge.
export function edgeSpeed(at: number, start: number, end: number): number {
  const near = Math.min(EDGE, (end - start) / 4)
  if (near <= 0) return 0
  if (at < start + near) return -SPEED * Math.min(1, (start + near - at) / near)
  if (at > end - near) return SPEED * Math.min(1, (at - (end - near)) / near)
  return 0
}

const inView = (element: HTMLElement): boolean => {
  const box = element.getBoundingClientRect()
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  return ['[data-scroll-x]', '[data-scroll-y]'].every((scroller) => {
    const edge = element.closest(scroller)?.getBoundingClientRect()
    return !edge || (x > edge.left && x < edge.right && y > edge.top && y < edge.bottom)
  })
}

// Glides the copy onto the element, which stays hidden until it arrives, or fades it out when
// there is nowhere in view to go.
function land(lifted: HTMLElement, target: HTMLElement | null): void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let landing: Animation
  if (target && !still && inView(target)) {
    const { left, top } = target.getBoundingClientRect()
    target.style.opacity = '0'
    landing = lifted.animate(
      { transform: `translate(${left}px, ${top}px) rotate(0deg)` },
      { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }
    )
  } else {
    landing = lifted.animate(
      { opacity: 0 },
      { duration: 120, easing: 'ease-out', fill: 'forwards' }
    )
  }
  landing.onfinish = () => {
    if (target) target.style.opacity = ''
    lifted.remove()
  }
}

export function startDrag(
  press: { button: number; pointerId: number; clientX: number; clientY: number },
  element: HTMLElement,
  handlers: DragHandlers
): void {
  if (press.button !== 0) return
  const box = element.getBoundingClientRect()
  const grab = { x: press.clientX - box.left, y: press.clientY - box.top }
  let at = { x: press.clientX, y: press.clientY }
  let lifted: HTMLElement | null = null
  let over: string | null = null
  let frame = 0
  const listening = new AbortController()
  const { signal } = listening

  const lift = (): void => {
    lifted = element.cloneNode(true) as HTMLElement
    lifted.removeAttribute('id')
    lifted.setAttribute('aria-hidden', 'true')
    lifted.inert = true
    lifted.dataset.lifted = ''
    // It may be picked up again while hidden for a landing.
    lifted.style.opacity = ''
    Object.assign(lifted.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: '0',
      pointerEvents: 'none',
      zIndex: '100'
    })
    document.body.append(lifted)
    document.body.style.cursor = 'grabbing'
    handlers.onStart()
    frame = requestAnimationFrame(step)
  }

  const aim = (): void => {
    const under = document.elementFromPoint(at.x, at.y)
    const target = under?.closest<HTMLElement>('[data-drop]')?.dataset.drop ?? null
    if (target === over) return
    over = target
    handlers.onOver(target)
  }

  const step = (): void => {
    if (!lifted) return
    lifted.style.transform = `translate(${at.x - grab.x}px, ${at.y - grab.y}px) rotate(1.5deg)`
    const under = document.elementFromPoint(at.x, at.y)
    const column = under?.closest<HTMLElement>('[data-scroll-y]')
    if (column) {
      const { top, bottom } = column.getBoundingClientRect()
      column.scrollTop += edgeSpeed(at.y, top, bottom)
    }
    const board = under?.closest<HTMLElement>('[data-scroll-x]')
    if (board) {
      const { left, right } = board.getBoundingClientRect()
      board.scrollLeft += edgeSpeed(at.x, left, right)
    }
    aim()
    frame = requestAnimationFrame(step)
  }

  const finish = (dropped: boolean): void => {
    listening.abort()
    cancelAnimationFrame(frame)
    if (!lifted) return
    if (dropped) aim()
    const copy = lifted
    document.body.style.cursor = ''
    // Letting go over the element it started on is also a click, which would open the bead.
    const swallow = (event: MouseEvent): void => {
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
    handlers.onEnd(dropped ? over : null)
    // By the next frame the element is drawn where it now belongs.
    requestAnimationFrame(() => land(copy, handlers.landing()))
  }

  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerId !== press.pointerId) return
      at = { x: event.clientX, y: event.clientY }
      if (!lifted && Math.hypot(at.x - press.clientX, at.y - press.clientY) > THRESHOLD) lift()
    },
    { signal }
  )
  window.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId !== press.pointerId) return
      at = { x: event.clientX, y: event.clientY }
      finish(true)
    },
    { signal }
  )
  window.addEventListener('pointercancel', () => finish(false), { signal })
  window.addEventListener('blur', () => finish(false), { signal })
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !lifted) return
      event.preventDefault()
      event.stopPropagation()
      finish(false)
    },
    { signal, capture: true }
  )
}
