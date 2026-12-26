// Not what is only for a screen reader, nor a field's text, whose place on the page can't be known.
const UNSEEN = '.sr-only, textarea'

// Goes between two blocks, so that no phrase is found across them.
const APART = '\0'

// Where `words` are in the text that shows in `root`, whatever their case, and across bold, links
// and line breaks. The ranges are static: the browser keeps live ones right at each change to the
// page, and thousands of them make typing anywhere slow.
export function findIn(root: Element, words: string): StaticRange[] {
  const parts = words.trim().split(/\s+/)
  if (!parts[0]) return []
  const phrase = new RegExp(parts.map((part) => RegExp.escape(part)).join('\\s+'), 'giu')

  // The block each element's text is in, or null for what isn't seen.
  const blocks = new Map<Element, Element | null>()
  const blockOf = (element: Element): Element | null => {
    if (!element.checkVisibility() || element.closest(UNSEEN)) return null
    let block = element
    while (block !== root && block.parentElement && getComputedStyle(block).display === 'inline')
      block = block.parentElement
    return block
  }

  const nodes: { node: Text; start: number }[] = []
  let text = ''
  let last: Element | null = null
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const parent = node.parentElement!
    if (!blocks.has(parent)) blocks.set(parent, blockOf(parent))
    const block = blocks.get(parent)!
    if (!block) continue
    if (block !== last) text += APART
    last = block
    nodes.push({ node, start: text.length })
    text += node.data
  }

  // The matches come in order, so each is looked for from the node of the one before.
  let at = 0
  const placeOf = (offset: number): [Text, number] => {
    while (nodes[at + 1] && nodes[at + 1].start <= offset) at++
    return [nodes[at].node, offset - nodes[at].start]
  }
  return [...text.matchAll(phrase)].map(({ index, 0: match }) => {
    const [startContainer, startOffset] = placeOf(index)
    const [endContainer, last] = placeOf(index + match.length - 1)
    return new StaticRange({ startContainer, startOffset, endContainer, endOffset: last + 1 })
  })
}

// Null when the text has changed since and is too short for them now.
function live(words: StaticRange): Range | null {
  const { startContainer, startOffset, endContainer, endOffset } = words
  if (startOffset > (startContainer as Text).length || endOffset > (endContainer as Text).length)
    return null
  const range = new Range()
  range.setStart(startContainer, startOffset)
  range.setEnd(endContainer, endOffset)
  return range
}

export function isShown(words: StaticRange, root: Element): boolean {
  const at = live(words)?.getBoundingClientRect()
  const room = root.getBoundingClientRect()
  return at !== undefined && at.bottom > room.top && at.top < room.bottom
}

// Scrolls whatever the words are in, up to `root`, until they show.
export function reveal(words: StaticRange, root: Element): void {
  const range = live(words)
  if (!range) return
  for (let box = words.startContainer.parentElement; box; box = box.parentElement) {
    // Not one that only cuts its text off, which nobody could scroll back.
    if (/auto|scroll/.test(getComputedStyle(box).overflow)) {
      const at = range.getBoundingClientRect()
      const room = box.getBoundingClientRect()
      if (at.left < room.left || at.right > room.right)
        box.scrollLeft += at.left - room.left - box.clientWidth / 3
      if (at.top < room.top || at.bottom > room.bottom)
        box.scrollTop += at.top - room.top - box.clientHeight / 3
    }
    if (box === root) return
  }
}
