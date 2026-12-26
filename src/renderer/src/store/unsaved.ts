// What is typed and saved nowhere yet, worded to follow "You haven’t saved": "a comment on app-1".
// The app asks before it loses any, and has to know of it beforehand: Windows, when it shuts down,
// wants an answer at once (windows.ts).
import type { TextField } from '@shared/types'
import { useEffect } from 'react'
import { create } from 'zustand'
import { fieldLabel } from '@renderer/lib/labels'
import { useWorkspace, type Edit, type WorkspaceState } from './workspace'

// `key` tells it from the others, and `what` is its wording.
interface Text {
  key: string
  what: string
}

interface Sent extends Text {
  // bd has it, and only the reading back is left.
  saved: boolean
}

interface UnsavedState {
  texts: string[]
  // Those of the fields that keep what is typed to themselves.
  typed: Text[]
  // On its way to bd. Quitting waits for it, and stays if it fails; so does leaving the project.
  sending: Sent[]
}

export const useUnsaved = create<UnsavedState>()(() => ({ texts: [], typed: [], sending: [] }))

export const commentKey = (id: string): string => `${id} comment`
export const editKey = (id: string, field: TextField): string => `${id} ${field}`

// A title is one line. Undefined when there is nothing in it to save.
export function titleIn(edit: Edit | null | undefined): string | undefined {
  const title = edit?.text.replace(/\s*\n\s*/g, ' ').trim()
  return title && title !== edit?.from ? title : undefined
}

export const wording = (field: TextField, id: string): string =>
  `the ${fieldLabel(field).toLowerCase()} of ${id}`
export const commentWording = (id: string): string => `a comment on ${id}`

const hasChanged = (field: TextField, edit: Edit): boolean =>
  field === 'title'
    ? titleIn(edit) !== undefined
    : edit.text !== edit.from && edit.text.trimEnd() !== edit.from

function textsIn({ beads, drafts, edits }: WorkspaceState, sending: Text[]): string[] {
  // Nobody can get back to what is on a bead deleted since.
  const counts = (key: string, id: string): boolean =>
    !sending.some((one) => one.key === key) && beads.some((bead) => bead.id === id)
  const comments = Object.entries(drafts)
    .filter(([id, text]) => text.trim() && counts(commentKey(id), id))
    .map(([id]) => commentWording(id))
  const changed = Object.entries(edits).flatMap(([key, edit]) => {
    const [id, field] = key.split(' ') as [string, TextField]
    return edit && hasChanged(field, edit) && counts(key, id) ? [wording(field, id)] : []
  })
  return [...comments, ...changed]
}

// Tells the app as it changes.
export function followUnsaved(): void {
  let told = ''
  const look = (): void => {
    const { typed, sending } = useUnsaved.getState()
    const texts = [
      ...textsIn(useWorkspace.getState(), sending),
      ...typed.filter(({ key }) => !sending.some((one) => one.key === key)).map(({ what }) => what)
    ]
    const onTheirWay = sending.filter(({ saved }) => !saved).map(({ what }) => what)
    const now = JSON.stringify([texts, onTheirWay])
    if (now === told) return
    told = now
    useUnsaved.setState({ texts })
    void window.api.setUnsaved(texts, onTheirWay)
  }
  useWorkspace.subscribe((now, before) => {
    // What was on its way when the project was left can't come back to it.
    if (now.project !== before.project) useUnsaved.setState({ sending: [] })
    look()
  })
  useUnsaved.subscribe(look)
  // The page may have been loaded again.
  void window.api.setUnsaved([], [])
}

// For a field that keeps its text to itself. Null when there is nothing to lose.
export function useTyped(key: string, what: string | null): void {
  useEffect(() => {
    if (!what) return
    const text = { key, what }
    useUnsaved.setState(({ typed }) => ({ typed: [...typed, text] }))
    return () =>
      useUnsaved.setState(({ typed }) => ({ typed: typed.filter((one) => one !== text) }))
  }, [key, what])
}

export const useSending = (key: string): boolean =>
  useUnsaved((s) => s.sending.some((one) => one.key === key))

// `save` sends what is under `key` to bd, and clears it if that worked. It can't be typed in until
// then (useSending), or what is added would be cleared too. `save` is given what to call once bd has it.
export async function whileSending(
  key: string,
  what: string,
  save: (saved: () => void) => Promise<void>
): Promise<void> {
  let text: Sent = { key, what, saved: false }
  const done = save(() => {
    const before = text
    text = { ...text, saved: true }
    useUnsaved.setState(({ sending }) => ({
      sending: sending.map((one) => (one === before ? text : one))
    }))
  })
  // Not before it is with the main process, or it would be neither unsaved nor being saved.
  useUnsaved.setState(({ sending }) => ({ sending: [...sending, text] }))
  try {
    await done
  } finally {
    useUnsaved.setState(({ sending }) => ({ sending: sending.filter((one) => one !== text) }))
  }
}
