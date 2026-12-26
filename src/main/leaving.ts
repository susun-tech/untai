// Quitting, closing the main window, and Windows shutting down. None of them may lose what is typed and
// not saved without asking, nor take down a bd that is still writing, and the changes waiting behind
// it. So the app holds on: it asks, waits, and then goes by itself, or stays for the page to say so if
// a change fails.
import { app, dialog, type BrowserWindow, type MessageBoxOptions } from 'electron'
import { isSaving, saved } from './bd'
import { keepText, letTextGo, setUnsaved, unsavedTexts, wouldLoseText } from './unsaved'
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

function holdsOn(way: Way): boolean {
  if (!wouldLoseText() && !isSaving()) return false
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
  while (leaving === mine && worked && mine.ways.size > 0 && (wouldLoseText() || isSaving()))
    await (wouldLoseText() ? ask(mine) : wait())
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

let asking: Promise<void> | null = null

// Once, however many ways it is asked to go meanwhile.
const ask = (mine: Leaving): Promise<void> =>
  (asking ??= askToLoseText(mine).finally(() => {
    asking = null
  }))

async function askToLoseText({ ways }: Leaving): Promise<void> {
  const closing = ways.size === 1 && ways.has('close')
  const act = closing ? 'Close' : 'Quit'
  const texts = unsavedTexts()
  const more = texts.length - 3
  const named = more > 1 ? [...texts.slice(0, 3), `${more} more`] : texts
  const { response } = await messageBox({
    type: 'warning',
    message: `${act} without saving?`,
    detail: `You haven’t saved ${new Intl.ListFormat('en-GB').format(named)}. ${closing ? 'Closing the window' : 'Quitting'} loses what you typed.`,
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
