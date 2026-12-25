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
  // Update now: quits to install the update that is ready, once it can.
  install(): void
  // The quit for Update now was stopped: the update is ready, as before.
  stay(): void
  // Installing at quit may have been turned on.
  choicesChanged(): void
  // macOS has taken in the update it was given (`handOver`).
  taken(): void
  // The user chose Later.
  dismiss(): void
  // Shows the badge again: the user asked about updates.
  reveal(): void
}

export function createUpdates(options: {
  updater: Updater
  // Whether a version found is downloaded at once, rather than offered. Asked each time.
  autoDownload: () => boolean
  // Whether a downloaded update installs when the app quits. Asked each time.
  autoInstall: () => boolean
  // macOS only, null elsewhere: gives the downloaded update to the system's own updater, which
  // installs it when the app ends and can't be asked not to. So it is given only once it may
  // install. Answered by `taken`, or an 'error' event.
  handOver: (() => void) | null
  // Quits the app to install the update.
  quit: () => void
  onChange: (state: UpdateProgress) => void
}): Updates {
  const { updater, autoDownload, autoInstall, handOver, quit, onChange } = options
  let state: Omit<UpdateProgress, 'installsOnQuit'> = {
    status: 'idle',
    version: null,
    percent: 0,
    error: null,
    dismissed: false,
    failed: null,
    asked: false,
    checkedAt: null
  }
  // How far macOS is with the downloaded update.
  let system: 'without' | 'taking' | 'has' = 'without'
  // Those waiting for the check under way.
  let waiting: ((state: UpdateProgress) => void)[] = []

  const current = (): UpdateProgress => ({
    ...state,
    installsOnQuit: system !== 'without' || autoInstall()
  })
  const set = (changes: Partial<typeof state>): void => {
    state = { ...state, ...changes }
    onChange(current())
  }
  const giveToSystem = (): void => {
    if (!handOver || system !== 'without') return
    system = 'taking'
    handOver()
  }
  const whatFailed = (): UpdateProgress['failed'] => {
    switch (state.status) {
      case 'downloading':
        return 'download'
      // Nothing is checked for then, so it is the update itself: macOS takes it in only after
      // 'update-downloaded', and may refuse it.
      case 'ready':
      case 'preparing':
        return 'install'
      // One failure can arrive as several events.
      case 'error':
        return state.failed
      default:
        return 'check'
    }
  }
  const fail = (error: Error): void => {
    system = 'without'
    set({ status: 'error', version: null, error: error.message, failed: whatFailed() })
  }
  // The check is over, however it went.
  const settle = (): void => {
    const resolvers = waiting
    waiting = []
    for (const resolve of resolvers) resolve(current())
  }

  const startDownload = (changes: Partial<typeof state>): void => {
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
    if (autoInstall()) giveToSystem()
  })
  updater.on('error', (error) => {
    fail(error)
    settle()
  })

  return {
    state: current,
    check(asked = false) {
      if (asked && !state.asked) set({ asked })
      // A version already found is still on offer: it isn't looked for again until the next launch.
      if (
        state.status === 'available' ||
        state.status === 'downloading' ||
        state.status === 'ready' ||
        state.status === 'preparing'
      ) {
        return Promise.resolve(current())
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
    install() {
      if (state.status !== 'ready') return
      set({ status: 'preparing', dismissed: false, asked: true })
      // The windows stay until macOS has the update, so that one it refuses leaves the app open.
      if (!handOver || system === 'has') quit()
      else giveToSystem()
    },
    stay() {
      if (state.status === 'preparing') set({ status: 'ready' })
    },
    choicesChanged() {
      if (state.status === 'ready' && autoInstall()) giveToSystem()
    },
    taken() {
      if (system !== 'taking') return
      system = 'has'
      if (state.status === 'preparing') quit()
    },
    dismiss() {
      if (state.status === 'available' || state.status === 'ready') set({ dismissed: true })
    },
    reveal() {
      if (state.dismissed) set({ dismissed: false })
    }
  }
}
