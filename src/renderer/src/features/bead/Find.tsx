import { ChevronDownIcon, ChevronUpIcon, XIcon } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { IconButton, INPUT } from '@renderer/components/ui'
import { findIn, isShown, reveal } from '@renderer/lib/find'
import { MAC, withCommand } from '@renderer/lib/platform'
import { cn } from '@renderer/lib/utils'

const inTextarea = ({ target }: MutationRecord): boolean =>
  (target instanceof Element ? target : target.parentElement)?.closest('textarea') != null

// Finds words in what the open bead shows. The marks are the browser's own highlights (`found` in
// main.css), so the text stays as React drew it.
export function Find({
  body,
  field,
  expanded,
  onClose
}: {
  // What to look in.
  body: RefObject<HTMLElement | null>
  field: RefObject<HTMLInputElement | null>
  // The bead has the whole window.
  expanded: boolean
  onClose: () => void
}): React.JSX.Element {
  const [words, setWords] = useState('')
  const [found, setFound] = useState<StaticRange[]>([])
  const [at, setAt] = useState(0)
  // Fewer are left when the text changes.
  const current = Math.min(at, found.length - 1)

  const go = useCallback(
    (to: StaticRange[], place: number): void => {
      setAt(place)
      if (to[place]) reveal(to[place], body.current!)
    },
    [body]
  )
  const step = useCallback(
    (by: 1 | -1): void => {
      if (found.length > 0) go(found, (current + by + found.length) % found.length)
    },
    [current, found, go]
  )
  const look = (next: string): void => {
    const all = findIn(body.current!, next)
    setWords(next)
    setFound(all)
    go(all, 0)
  }

  // The text moves when it gets wider or narrower. What was found stays in sight then, unless it was
  // scrolled away from.
  const inSight = useRef<StaticRange>(undefined)
  useEffect(() => {
    const box = body.current!
    const note = (): void => {
      const one = found[current]
      inSight.current = one && isShown(one, box) ? one : undefined
    }
    note()
    box.addEventListener('scroll', note, { passive: true })
    return () => box.removeEventListener('scroll', note)
  }, [body, current, found])
  useLayoutEffect(() => {
    if (inSight.current) reveal(inSight.current, body.current!)
  }, [body, expanded])

  // The long texts and the comments come a moment after the rest, and change while they are read.
  const none = found.length === 0
  useEffect(() => {
    const observer = new MutationObserver((changes) => {
      if (changes.every(inTextarea)) return
      const all = findIn(body.current!, words)
      setFound(all)
      if (none) go(all, 0)
    })
    observer.observe(body.current!, { subtree: true, childList: true, characterData: true })
    return () => observer.disconnect()
  }, [body, go, none, words])

  useEffect(() => {
    const all = new Highlight()
    for (const range of found) all.add(range)
    const one = new Highlight(...found.slice(current, current + 1))
    one.priority = 1
    CSS.highlights.set('found', all)
    CSS.highlights.set('found-current', one)
    return () => {
      CSS.highlights.delete('found')
      CSS.highlights.delete('found-current')
    }
  }, [found, current])

  // On the document, so it comes before the window's Escape, which closes the bead.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) return
      if (event.key === 'Escape') {
        // A menu or a picker over the bead closes first.
        if (event.target instanceof Element && event.target.closest(':popover-open')) return
        onClose()
      } else if (event.key.toLowerCase() === 'g' && withCommand(event))
        step(event.shiftKey ? -1 : 1)
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, step])

  return (
    <form
      role="search"
      onSubmit={(event) => event.preventDefault()}
      className="flex items-center gap-0.5"
    >
      <div className="relative mr-1 min-w-0 flex-1">
        <input
          ref={field}
          autoFocus
          type="text"
          aria-label="Find in this bead"
          placeholder="Find in this bead…"
          value={words}
          onChange={(event) => look(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
          }}
          className={cn(INPUT, 'h-7 pr-20')}
        />
        <span
          role="status"
          className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[12px] text-muted tabular-nums"
        >
          {words.trim() && (none ? 'Not found' : `${current + 1} of ${found.length}`)}
        </span>
      </div>
      <IconButton
        label="Previous"
        hint={MAC ? '⇧↩' : 'Shift+Enter'}
        disabled={none}
        onClick={() => step(-1)}
      >
        <ChevronUpIcon />
      </IconButton>
      <IconButton label="Next" hint={MAC ? '↩' : 'Enter'} disabled={none} onClick={() => step(1)}>
        <ChevronDownIcon />
      </IconButton>
      <IconButton label="Stop finding" hint="Esc" onClick={onClose}>
        <XIcon />
      </IconButton>
    </form>
  )
}
