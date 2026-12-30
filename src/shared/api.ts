// What the page can ask of the main process, as `window.api`.
import type {
  BeadDetail,
  Change,
  Memory,
  NewBead,
  Project,
  ProjectData,
  Refused,
  Settings,
  SettingsSection,
  SyncResult,
  Theme,
  Unsent,
  UpdateState
} from './types'

export interface Api {
  projects: {
    list: () => Promise<Project[]>
    // Whether this is Windows with a Linux in WSL, which has projects of its own.
    hasWsl: () => Promise<boolean>
    // Asks for a folder, starting from the user's own in WSL if told to. Null when the user cancels,
    // or would rather stay in the open project, whose unsaved text goes with it.
    choose: (inWsl?: boolean) => Promise<Project | null>
    open: (path: string) => Promise<Project | null>
    // For leaving it without opening another: whether the user is fine with that.
    mayLeave: () => Promise<boolean>
    // Takes it off the list; the project itself isn't touched.
    forget: (path: string) => Promise<void>
    // The name bd writes as from this computer.
    me: (path: string) => Promise<string>
  }
  beads: {
    load: (project: string) => Promise<ProjectData>
    show: (project: string, id: string) => Promise<BeadDetail>
    create: (project: string, bead: NewBead) => Promise<string>
    // Saves them all together, so nothing else is saved in between.
    change: (project: string, changes: Change[]) => Promise<Refused[]>
    comment: (project: string, id: string, text: string) => Promise<void>
    memories: (project: string) => Promise<Memory[]>
    unsent: (project: string) => Promise<Unsent>
    // Pulls, then pushes. Beads that share a title stop it, unless told to go on.
    sync: (project: string, anyway: boolean) => Promise<SyncResult>
  }
  settings: {
    get: () => Promise<Settings>
    setTheme: (theme: Theme) => Promise<void>
    // Opens the Settings window, on a section or where it was.
    open: (section?: SettingsSection) => Promise<void>
    // Calls back in the Settings window when it is asked for a section while open.
    onSection: (listener: (section: SettingsSection) => void) => () => void
  }
  updates: {
    state: () => Promise<UpdateState>
    // Without `downloads`, that choice stays as it is. Turning it on also downloads a version on offer.
    allow: (automatic: boolean, downloads?: boolean) => Promise<void>
    setDownloads: (on: boolean) => Promise<void>
    setInstalls: (on: boolean) => Promise<void>
    // How it goes is in the state.
    check: () => Promise<void>
    download: () => Promise<void>
    // Quits, once every change is saved, and starts the new version.
    install: () => Promise<void>
    later: () => Promise<void>
    onChanged: (listener: (state: UpdateState) => void) => () => void
  }
  // What is typed in the main window and saved nowhere, whenever that changes, worded to follow "You
  // haven’t saved", and what is on its way to bd. The app asks before it loses any.
  setUnsaved: (texts: string[], sending: string[]) => Promise<void>
  // Asks whether a new bead that isn't created may go.
  mayDropBead: () => Promise<boolean>
  // Calls back when something else, like an agent in a terminal, writes to the open project.
  onChanged: (listener: (project: string) => void) => () => void
}

// Electron wraps an error thrown in a handler in its own message, so handlers return theirs.
export type IpcResult<T> = { ok: true; value: T } | { ok: false; message: string }
