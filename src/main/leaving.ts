// Quitting, closing the main window, and Windows shutting down. None of them may lose what is typed and
// not saved without asking, nor take down a bd that is still writing, and the changes waiting behind
// it. So the app holds on: it asks, waits, and then goes by itself, or stays for the page to say so if
// a change fails.
//
// Leaving a project, or a new bead that isn't created, asks here as well.
import { setTimeout as pause } from 'node:timers/promises'
import { app, dialog, type BrowserWindow, type MessageBoxOptions } from 'electron'
import { isSaving, saved } from './bd'
import {
  keepText,
  letTextGo,
  setUnsaved,
  textsOnTheirWay,
  unsavedTexts,
  wouldLoseText
} from './unsaved'
import { awaitingSystem, cancelInstall } from './updates'
import { followMainWindow, getMainWindow, hasMainWindow, showMainWindow } from './windows'

const MAC = process.platform === 'darwin'

type Way = 'close' | 'quit' | 'shutdown'

interface Leaving {
  // All that was asked of it meanwhile. It goes one way in the end.
  ways: Set<Way>
  over: AbortController
}

let leaving: Leaving | null = null

export function startLeaving(): void {
  app.on('before-quit', (event) => {
    if (holdsOn('quit')) event.preventDefault()
  })
  followMainWindow(follow)
}

function follow(window: BrowserWindow): void {
  // Off macOS closing it ends the app.
  window.on('close', (event) => {
    if (holdsOn(MAC ? 'close' : 'quit')) event.preventDefault()
  })
  // What was typed has gone with the page.
  window.webContents.on('render-process-gone', () => setUnsaved([]))
  window.on('closed', () => {
    setUnsaved([])
    keepText()
  })
  // Windows shutting down, restarting or signing out sends no quit event, and would end the app at
  // once. Told to wait, it names the apps that hold it up, and goes on when they have gone.
  window.on('query-session-end', (event) => {
    if (holdsOn('shutdown')) event.preventDefault()
  })
  if (process.platform !== 'win32') return
  // WM_ENDSESSION, which says no if the user called it off.
  window.hookWindowMessage(0x16, (ends) => {
    if (ends.every((byte) => byte === 0)) leaving?.ways.delete('shutdown')
  })
}

// How long the page gets to say what became of a change that bd has answered.
const HEARING = 5000

// bd has finished, but until the page says so, a text that wasn't saved is counted nowhere.
async function hearFromPage(): Promise<void> {
  const until = Date.now() + HEARING
  while (textsOnTheirWay().length > 0 && !isSaving() && Date.now() < until) await pause(20)
  // A page that doesn't answer can't hold up the app for ever.
  if (!isSaving()) setUnsaved(unsavedTexts())
}

const mayLoseText = (): boolean => wouldLoseText() || isSaving() || textsOnTheirWay().length > 0

function holdsOn(way: Way): boolean {
  if (!mayLoseText()) return false
  if (!leaving) {
    void leave((leaving = { ways: new Set([way]), over: new AbortController() }))
    return true
  }
  const again = leaving.ways.has(way)
  leaving.ways.add(way)
  // Typed since it began to wait.
  if (wouldLoseText()) void ask(leaving)
  else if (again && way !== 'shutdown') void offer(leaving, way)
  return true
}

async function leave(mine: Leaving): Promise<void> {
  let worked = true
  const wait = async (): Promise<void> => {
    const all = await saved()
    worked &&= all
  }
  // From before the question, since a change can fail while it is up.
  const before = wait()
  // Windows gets its answer first.
  await new Promise(setImmediate)
  // Until a change fails, or it is all called off.
  while (leaving === mine && worked && mine.ways.size > 0 && mayLoseText())
    await (wouldLoseText() ? ask(mine) : isSaving() ? wait() : hearFromPage())
  if (leaving !== mine) return
  await before
  if (!worked && hasMainWindow()) return stay()
  leaving = null
  mine.over.abort()
  // Not a quit, nor a 0, which would start installing an update as Windows goes.
  if (mine.ways.has('shutdown')) app.exit(1)
  else if (mine.ways.has('quit')) {
    // Update now was pressed meanwhile, and quits by itself.
    if (!awaitingSystem()) app.quit()
  } else if (mine.ways.has('close')) getMainWindow()?.close()
}

function stay(): void {
  leaving?.over.abort()
  leaving = null
  keepText()
  cancelInstall()
}

function messageBox(options: MessageBoxOptions): Promise<{ response: number }> {
  if (hasMainWindow()) showMainWindow()
  const window = getMainWindow()
  return window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options)
}

// Three of them, and how many more.
function listed(texts: string[]): string {
  const more = texts.length - 3
  const named = more > 1 ? [...texts.slice(0, 3), `${more} more`] : texts
  return new Intl.ListFormat('en-GB').format(named)
}

let asking: Promise<void> | null = null

// Once, however many ways it is asked to go meanwhile.
const ask = (mine: Leaving): Promise<void> =>
  (asking ??= askToLoseText(mine).finally(() => {
    asking = null
  }))

async function askToLoseText(mine: Leaving): Promise<void> {
  const { ways } = mine
  if (question) {
    // The window may be hidden since.
    if (hasMainWindow()) showMainWindow()
    // Its answer may have let the text go, which the page takes a moment to say.
    await question
    await pause(100)
    if (leaving !== mine || !wouldLoseText()) return
  }
  const closing = ways.size === 1 && ways.has('close')
  const act = closing ? 'Close' : 'Quit'
  const { response } = await messageBox({
    type: 'warning',
    message: `${act} without saving?`,
    detail: `You haven’t saved ${listed(unsavedTexts())}. ${closing ? 'Closing the window' : 'Quitting'} loses what you typed.`,
    buttons: ['Go Back', `${act} Anyway`],
    defaultId: 0,
    cancelId: 0
  })
  if (response !== 1) return stay()
  letTextGo()
  // Also if it was only asked because of a shutdown, called off since.
  ways.add(closing ? 'close' : 'quit')
}

let offering = false

// Asked again, it offers a way out of a bd that never answers.
async function offer(mine: Leaving, way: 'close' | 'quit'): Promise<void> {
  if (offering || asking) return
  offering = true
  const closing = way === 'close'
  const { response } = await messageBox({
    type: 'warning',
    message: 'Untai is still saving your changes.',
    detail: closing
      ? 'The window closes by itself once they are saved. Close it now, and nothing will tell you if one fails.'
      : 'It quits by itself once they are saved. Quitting now can lose them.',
    buttons: ['Keep Waiting', closing ? 'Close Anyway' : 'Quit Anyway'],
    defaultId: 0,
    cancelId: 0,
    signal: mine.over.signal
  })
  offering = false
  if (response !== 1 || mine.over.signal.aborted) return
  // Something was typed meanwhile, or a comment on its way failed.
  if (wouldLoseText()) return ask(mine)
  if (!closing) return app.exit()
  mine.ways.delete('close')
  getMainWindow()?.destroy()
}

// One of the two questions below, while it is up.
let question: Promise<boolean> | null = null

function mayLose(options: MessageBoxOptions): Promise<boolean> {
  const answer = messageBox({ type: 'warning', defaultId: 0, cancelId: 0, ...options }).then(
    ({ response }) => response === 1
  )
  const over = (): void => {
    if (question === answer) question = null
  }
  question = answer
  answer.then(over, over)
  return answer
}

// How long what is on its way to bd is waited for before asking about it: a sync holds it up for as
// long as it takes.
const PATIENCE = 5000

let leavingProject: Promise<boolean> | null = null
let switches = 0

// Gets the project just chosen, or the list of them, `ready`, and returns it if the open one may be
// left, or null. What was typed in that goes with it. Of several chosen meanwhile only the last one
// opens.
export async function switchProject<T>(ready: () => Promise<T>): Promise<T | null> {
  const mine = ++switches
  let next: T
  try {
    next = await ready()
  } catch (error) {
    // The one chosen before it may still open.
    if (mine === switches) switches--
    throw error
  }
  if (mine !== switches) return null
  leavingProject ??= askToLeaveProject().finally(() => {
    leavingProject = null
  })
  return (await leavingProject) && mine === switches ? next : null
}

async function askToLeaveProject(): Promise<boolean> {
  const until = Date.now() + PATIENCE
  while (textsOnTheirWay().length > 0 && Date.now() < until) await pause(50)
  const unsaved = unsavedTexts()
  const sending = textsOnTheirWay()
  if (unsaved.length === 0 && sending.length === 0) return true
  const lost = `You haven’t saved ${listed(unsaved)}. Leaving loses what you typed.`
  const late = `Untai is still saving ${listed(sending)}. If that fails, what you typed is lost.`
  return mayLose({
    message: 'Leave this project without saving?',
    detail: [...(unsaved.length > 0 ? [lost] : []), ...(sending.length > 0 ? [late] : [])].join(
      ' '
    ),
    buttons: ['Go Back', 'Leave Anyway']
  })
}

let dropping = false

// Whether a new bead that was being written may go.
export async function mayDropBead(): Promise<boolean> {
  if (dropping) return false
  dropping = true
  try {
    return await mayLose({
      message: 'Discard this bead?',
      detail: 'It hasn’t been created. Discarding it loses what you typed.',
      buttons: ['Go Back', 'Discard']
    })
  } finally {
    dropping = false
  }
}
