// What is typed and saved nowhere yet, worded to follow "You haven’t saved": "a comment on app-1".
// The app asks before it loses any, and has to know of it beforehand: Windows, when it shuts down,
// wants an answer at once (windows.ts).
import type { LongText } from '@shared/types'
import { useEffect } from 'react'
import { create } from 'zustand'
import { fieldLabel } from '@renderer/lib/labels'
import { useWorkspace, type WorkspaceState } from './workspace'

interface UnsavedState {
  texts: string[]
  // Those of the fields that keep what is typed to themselves.
  typed: string[]
  // Comments and edits on their way to bd. Quitting waits for them, and stays if one fails.
  sending: string[]
}

export const useUnsaved = create<UnsavedState>()(() => ({ texts: [], typed: [], sending: [] }))

export const commentKey = (id: string): string => `${id} comment`
export const editKey = (id: string, field: LongText): string => `${id} ${field}`

function textsIn({ beads, drafts, edits }: WorkspaceState, sending: string[]): string[] {
  // Nobody can get back to what is on a bead deleted since.
  const counts = (key: string, id: string): boolean =>
    !sending.includes(key) && beads.some((bead) => bead.id === id)
  const comments = Object.entries(drafts)
    .filter(([id, text]) => text.trim() && counts(commentKey(id), id))
    .map(([id]) => `a comment on ${id}`)
  const changed = Object.entries(edits).flatMap(([key, edit]) => {
    const [id, field] = key.split(' ')
    if (!edit || edit.text === edit.from || edit.text.trimEnd() === edit.from) return []
    return counts(key, id) ? [`the ${fieldLabel(field as LongText).toLowerCase()} of ${id}`] : []
  })
  return [...comments, ...changed]
}

// Tells the app as it changes.
export function followUnsaved(): void {
  const look = (): void => {
    const { texts, typed, sending } = useUnsaved.getState()
    const now = [...textsIn(useWorkspace.getState(), sending), ...typed]
    if (now.join() === texts.join()) return
    useUnsaved.setState({ texts: now })
    void window.api.setUnsaved(now)
  }
  useWorkspace.subscribe(look)
  useUnsaved.subscribe(look)
  // The page may have been loaded again.
  void window.api.setUnsaved([])
}

// For a field that keeps its text to itself. Null when there is nothing to lose.
export function useTyped(what: string | null): void {
  useEffect(() => {
    if (!what) return
    useUnsaved.setState(({ typed }) => ({ typed: [...typed, what] }))
    return () =>
      useUnsaved.setState(({ typed }) => ({ typed: typed.filter((one) => one !== what) }))
  }, [what])
}

export const useSending = (key: string): boolean => useUnsaved((s) => s.sending.includes(key))

// `save` sends what is under `key` to bd, and clears it if that worked. It can't be typed in until
// then (useSending), or what is added would be cleared too.
export async function whileSending(key: string, save: () => Promise<void>): Promise<void> {
  const saved = save()
  // Not before it is with the main process, or it would be neither unsaved nor being saved.
  useUnsaved.setState(({ sending }) => ({ sending: [...sending, key] }))
  try {
    await saved
  } finally {
    useUnsaved.setState(({ sending }) => ({ sending: sending.filter((one) => one !== key) }))
  }
}
