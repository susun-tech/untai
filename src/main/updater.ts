// The updater's state, apart from Electron so it can be tested: what the update library reports
// (`Updater`, the part of electron-updater's that is used) becomes an `UpdateProgress`, and each change
// is passed on. updates.ts gives it the real library, the settings and the windows.
import type { UpdateProgress } from '@shared/types'

// electron-updater's events, by name, with what each listener is given.
export interface UpdaterEvents {
  'update-available': { version: string }
  'update-not-available': unknown
  'download-progress': { percent: number }
  'update-downloaded': { version: string }
  error: Error
}

export interface Updater {
  // Resolves once the check is done; a failure also arrives as an 'error' event.
  checkForUpdates(): Promise<unknown>
  // Downloads the version the last check found; a failure also arrives as an 'error' event.
  downloadUpdate(): Promise<unknown>
  on<E extends keyof UpdaterEvents>(event: E, listener: (value: UpdaterEvents[E]) => void): unknown
}

export interface Updates {
  state(): UpdateProgress
  // Checks, unless a check or download is under way or an update is on offer or ready. Resolves
  // with the state once the check has finished: up to date, a version found, or failed. `asked` when
  // the user asked for it.
  check(asked?: boolean): Promise<UpdateProgress>
  // Downloads the version on offer, if there is one, at the user's word.
  download(): void
  // The user chose Later.
  dismiss(): void
  // Shows the badge again: the user asked about updates.
  reveal(): void
}

export function createUpdates(options: {
  updater: Updater
  // Whether a version found is downloaded at once, rather than offered. Asked each time.
  autoDownload: () => boolean
  onChange: (state: UpdateProgress) => void
}): Updates {
  const { updater, autoDownload, onChange } = options
  let state: UpdateProgress = {
    status: 'idle',
    version: null,
    percent: 0,
    error: null,
    dismissed: false,
    failed: null,
    asked: false,
    checkedAt: null
  }
  // Those waiting for the check under way.
  let waiting: ((state: UpdateProgress) => void)[] = []

  const set = (changes: Partial<UpdateProgress>): void => {
    state = { ...state, ...changes }
    onChange(state)
  }
  const whatFailed = (): UpdateProgress['failed'] => {
    switch (state.status) {
      case 'downloading':
        return 'download'
      // Nothing is checked for then, so it is the update itself: macOS takes it in only after
      // 'update-downloaded', and may refuse it.
      case 'ready':
        return 'install'
      // One failure can arrive as several events.
      case 'error':
        return state.failed
      default:
        return 'check'
    }
  }
  const fail = (error: Error): void =>
    set({ status: 'error', version: null, error: error.message, failed: whatFailed() })
  // The check is over, however it went.
  const settle = (): void => {
    const resolvers = waiting
    waiting = []
    for (const resolve of resolvers) resolve(state)
  }

  const startDownload = (changes: Partial<UpdateProgress>): void => {
    set({ ...changes, status: 'downloading', percent: 0, dismissed: false })
    updater.downloadUpdate().catch((error: Error) => {
      // Usually the 'error' event has said so already.
      if (state.status === 'downloading') fail(error)
    })
  }

  updater.on('update-available', ({ version }) => {
    const found = { version, error: null, checkedAt: Date.now() }
    // Never 'available' on the way to a download, or the windows would flash the offer.
    if (autoDownload()) startDownload(found)
    else set({ ...found, status: 'available', percent: 0 })
    settle()
  })
  updater.on('update-not-available', () => {
    set({ status: 'idle', version: null, error: null, checkedAt: Date.now() })
    settle()
  })
  updater.on('download-progress', ({ percent }) => {
    if (state.status === 'downloading') set({ percent: Math.floor(percent) })
  })
  updater.on('update-downloaded', ({ version }) => {
    set({ status: 'ready', version, percent: 100, dismissed: false })
  })
  updater.on('error', (error) => {
    fail(error)
    settle()
  })

  return {
    state: () => state,
    check(asked = false) {
      if (asked && !state.asked) set({ asked })
      // A version already found is still on offer: it isn't looked for again until the next launch.
      if (
        state.status === 'available' ||
        state.status === 'downloading' ||
        state.status === 'ready'
      ) {
        return Promise.resolve(state)
      }
      const done = new Promise<UpdateProgress>((resolve) => waiting.push(resolve))
      if (state.status === 'checking') return done
      set({ status: 'checking', error: null, failed: null, asked })
      updater.checkForUpdates().then(
        () => {
          // The library said nothing either way (it skips the check in an unpackaged app).
          if (state.status === 'checking') set({ status: 'idle' })
          settle()
        },
        (error: Error) => {
          // Usually the 'error' event has said so already.
          if (state.status === 'checking') fail(error)
          settle()
        }
      )
      return done
    },
    download() {
      if (state.status === 'available') startDownload({ asked: true })
    },
    dismiss() {
      if (state.status === 'available' || state.status === 'ready') set({ dismissed: true })
    },
    reveal() {
      if (state.dismissed) set({ dismissed: false })
    }
  }
}
