import { describe, expect, it } from 'vitest'
import type { UpdateProgress } from '@shared/types'
import { createUpdates, type Updater, type UpdaterEvents, type Updates } from './updater'

// A stand-in for electron-updater: the test says what each check finds.
function fake(): {
  updater: Updater
  emit: <E extends keyof UpdaterEvents>(event: E, value: UpdaterEvents[E]) => void
  checks: () => number
  downloads: () => number
  finish: (error?: Error) => void
  failDownload: (error: Error) => void
} {
  const listeners = new Map<string, (value: never) => void>()
  let checks = 0
  let downloads = 0
  let failDownload: (error: Error) => void = () => undefined
  let settle: { resolve: () => void; reject: (error: Error) => void } | null = null
  return {
    updater: {
      checkForUpdates: () => {
        checks++
        return new Promise<void>((resolve, reject) => (settle = { resolve, reject }))
      },
      downloadUpdate: () => {
        downloads++
        return new Promise<void>((_resolve, reject) => (failDownload = reject))
      },
      on: (event, listener) => listeners.set(event, listener as (value: never) => void)
    },
    emit: (event, value) => listeners.get(event)?.(value as never),
    checks: () => checks,
    downloads: () => downloads,
    failDownload: (error) => failDownload(error),
    finish: (error) => (error ? settle?.reject(error) : settle?.resolve())
  }
}

// `mac` gives it a system updater to hand downloads to, as on macOS.
function start(
  autoDownload: () => boolean = () => false,
  { autoInstall = () => true, mac = false }: { autoInstall?: () => boolean; mac?: boolean } = {}
): ReturnType<typeof fake> & {
  updates: Updates
  changes: UpdateProgress[]
  handOvers: () => number
  quits: () => number
} {
  let handOvers = 0
  let quits = 0
  const f = fake()
  const changes: UpdateProgress[] = []
  const updates = createUpdates({
    updater: f.updater,
    autoDownload,
    autoInstall,
    handOver: mac ? () => handOvers++ : null,
    quit: () => quits++,
    onChange: (state) => changes.push(state)
  })
  return { ...f, updates, changes, handOvers: () => handOvers, quits: () => quits }
}

// Takes an update as far as downloaded.
function downloaded({ updates, emit }: ReturnType<typeof start>): void {
  void updates.check()
  emit('update-available', { version: '1.1.0' })
  updates.download()
  emit('update-downloaded', { version: '1.1.0' })
}

describe('the updater state', () => {
  it('starts idle', () => {
    const { updates } = start()
    expect(updates.state()).toMatchObject({ status: 'idle', version: null, checkedAt: null })
  })

  it('finds nothing newer', async () => {
    const { updates, emit, changes } = start()
    const done = updates.check()
    expect(updates.state().status).toBe('checking')
    emit('update-not-available', {})
    expect(await done).toMatchObject({
      status: 'idle',
      error: null,
      checkedAt: expect.any(Number)
    })
    expect(changes.map((s) => s.status)).toEqual(['checking', 'idle'])
  })

  it('offers a new version, and downloads it only when asked', async () => {
    const { updates, emit, downloads } = start()
    const done = updates.check()
    emit('update-available', { version: '1.1.0' })
    expect(await done).toMatchObject({ status: 'available', version: '1.1.0' })
    expect(downloads()).toBe(0)

    updates.download()
    expect(downloads()).toBe(1)
    expect(updates.state()).toMatchObject({
      status: 'downloading',
      version: '1.1.0',
      percent: 0,
      asked: true
    })
    emit('download-progress', { percent: 40.7 })
    expect(updates.state().percent).toBe(40)
    emit('update-downloaded', { version: '1.1.0' })
    expect(updates.state()).toMatchObject({ status: 'ready', version: '1.1.0', percent: 100 })
  })

  it('downloads a new version at once when that is on, without offering it first', async () => {
    const { updates, emit, downloads, changes } = start(() => true)
    const done = updates.check()
    emit('update-available', { version: '1.1.0' })
    // The check is over, though the download isn't.
    expect(await done).toMatchObject({
      status: 'downloading',
      version: '1.1.0',
      percent: 0,
      asked: false,
      checkedAt: expect.any(Number)
    })
    updates.download()
    expect(downloads()).toBe(1)
    emit('update-downloaded', { version: '1.1.0' })
    expect(changes.map((s) => s.status)).toEqual(['checking', 'downloading', 'ready'])
  })

  it('asks whether to download each time a version is found', () => {
    let on = false
    const { updates, emit, downloads } = start(() => on)
    void updates.check()
    on = true
    emit('update-available', { version: '1.1.0' })
    expect(updates.state().status).toBe('downloading')
    expect(downloads()).toBe(1)
  })

  it('tries a failed automatic download again at the next check', async () => {
    const { updates, emit, downloads, failDownload } = start(() => true)
    void updates.check()
    emit('update-available', { version: '1.1.0' })
    emit('error', new Error('offline'))
    failDownload(new Error('offline'))
    await Promise.resolve()
    expect(updates.state()).toMatchObject({ status: 'error', failed: 'download' })
    void updates.check()
    emit('update-available', { version: '1.1.0' })
    expect(updates.state()).toMatchObject({ status: 'downloading', error: null, version: '1.1.0' })
    expect(downloads()).toBe(2)
  })

  it('knows what the user asked for from what it did by itself', () => {
    const { updates, emit } = start(() => true)
    void updates.check()
    expect(updates.state().asked).toBe(false)
    // Asked for while one is under way, whether a check or a download.
    void updates.check(true)
    expect(updates.state().asked).toBe(true)
    emit('error', new Error('offline'))
    void updates.check()
    expect(updates.state().asked).toBe(false)
    emit('update-available', { version: '1.1.0' })
    expect(updates.state().asked).toBe(false)
    void updates.check(true)
    expect(updates.state()).toMatchObject({ status: 'downloading', asked: true })
  })

  it('downloads nothing unless a version is on offer', () => {
    const { updates, downloads } = start()
    updates.download()
    expect(downloads()).toBe(0)
    expect(updates.state().status).toBe('idle')
  })

  it('reports a download that fails', async () => {
    const { updates, emit, failDownload } = start()
    void updates.check()
    emit('update-available', { version: '1.1.0' })
    updates.download()
    failDownload(new Error('disk full'))
    await Promise.resolve()
    expect(updates.state()).toMatchObject({
      status: 'error',
      error: 'disk full',
      failed: 'download',
      version: null
    })
  })

  it('reports a failed check once, from the event or the rejection', async () => {
    const { updates, emit, finish, changes } = start()
    const done = updates.check()
    emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'))
    finish(new Error('net::ERR_INTERNET_DISCONNECTED'))
    expect(await done).toMatchObject({
      status: 'error',
      error: 'net::ERR_INTERNET_DISCONNECTED'
    })
    expect(changes.map((s) => s.status)).toEqual(['checking', 'error'])
  })

  it('reports a check that only rejects', async () => {
    const { updates, finish } = start()
    const done = updates.check()
    finish(new Error('no feed'))
    expect(await done).toMatchObject({
      status: 'error',
      error: 'no feed',
      failed: 'check',
      checkedAt: null
    })
  })

  it('goes back to idle when the library skips the check', async () => {
    const { updates, finish } = start()
    const done = updates.check()
    finish()
    expect(await done).toMatchObject({ status: 'idle', checkedAt: null })
  })

  it('checks again after an error', async () => {
    const { updates, emit, checks } = start()
    const failed = updates.check()
    emit('error', new Error('offline'))
    await failed
    const done = updates.check()
    expect(updates.state()).toMatchObject({ status: 'checking', error: null, failed: null })
    emit('update-not-available', {})
    expect((await done).status).toBe('idle')
    expect(checks()).toBe(2)
  })

  it('runs one check at a time', async () => {
    const { updates, emit, checks } = start()
    const first = updates.check()
    const second = updates.check()
    expect(checks()).toBe(1)
    emit('update-not-available', {})
    expect((await first).status).toBe('idle')
    expect((await second).status).toBe('idle')
  })

  it('does not check again once a version is on offer, downloading or ready', async () => {
    const { updates, emit, checks } = start()
    void updates.check()
    emit('update-available', { version: '1.1.0' })
    expect((await updates.check()).status).toBe('available')
    updates.download()
    expect((await updates.check()).status).toBe('downloading')
    emit('update-downloaded', { version: '1.1.0' })
    expect((await updates.check()).status).toBe('ready')
    expect(checks()).toBe(1)
  })

  it('gives up a downloaded update the system refuses, and tries again at the next check', () => {
    const { updates, emit, checks } = start()
    void updates.check()
    emit('update-available', { version: '1.1.0' })
    updates.download()
    emit('update-downloaded', { version: '1.1.0' })
    // macOS's own updater says so, and then the library's download fails with the same.
    emit('error', new Error('read-only volume'))
    emit('error', new Error('read-only volume'))
    expect(updates.state()).toMatchObject({
      status: 'error',
      error: 'read-only volume',
      failed: 'install'
    })
    void updates.check()
    expect(checks()).toBe(2)
  })

  it('ignores progress when nothing is downloading', () => {
    const { updates, emit, changes } = start()
    emit('download-progress', { percent: 50 })
    expect(updates.state().percent).toBe(0)
    expect(changes).toEqual([])
  })

  it('hides an offer or a ready update until asked again', () => {
    const { updates, emit } = start()
    // Later means nothing before there is an update.
    updates.dismiss()
    expect(updates.state().dismissed).toBe(false)
    void updates.check()
    emit('update-available', { version: '1.1.0' })
    updates.dismiss()
    expect(updates.state()).toMatchObject({ status: 'available', dismissed: true })
    updates.reveal()
    expect(updates.state().dismissed).toBe(false)

    // Downloading an offer put off shows it again, and so does its being ready.
    updates.dismiss()
    updates.download()
    expect(updates.state().dismissed).toBe(false)
    emit('update-downloaded', { version: '1.1.0' })
    updates.dismiss()
    expect(updates.state()).toMatchObject({ status: 'ready', dismissed: true })
  })
})

describe('installing an update', () => {
  it('says whether it installs at quit, as the choice is now', () => {
    let auto = true
    const t = start(undefined, { autoInstall: () => auto })
    downloaded(t)
    expect(t.updates.state()).toMatchObject({ status: 'ready', installsOnQuit: true })
    auto = false
    expect(t.updates.state().installsOnQuit).toBe(false)
  })

  it('quits at once for Update now off macOS, and only once an update is ready', () => {
    const t = start(undefined, { autoInstall: () => false })
    t.updates.install()
    expect(t.quits()).toBe(0)
    downloaded(t)
    t.updates.install()
    t.updates.install()
    expect(t.quits()).toBe(1)
    expect(t.updates.state()).toMatchObject({ status: 'preparing', asked: true })
  })

  it('gives a download to macOS at once when it installs at quit, and waits for it', () => {
    const t = start(undefined, { mac: true })
    downloaded(t)
    expect(t.handOvers()).toBe(1)
    t.updates.install()
    expect(t.updates.state().status).toBe('preparing')
    expect(t.quits()).toBe(0)
    t.updates.taken()
    expect(t.quits()).toBe(1)
    expect(t.handOvers()).toBe(1)
  })

  it('keeps a download from macOS until Update now when it doesn’t, then quits', () => {
    const t = start(undefined, { mac: true, autoInstall: () => false })
    downloaded(t)
    t.updates.choicesChanged()
    expect(t.handOvers()).toBe(0)
    expect(t.updates.state().installsOnQuit).toBe(false)

    t.updates.install()
    void t.updates.check()
    expect(t.checks()).toBe(1)
    expect(t.handOvers()).toBe(1)
    expect(t.quits()).toBe(0)
    t.updates.taken()
    expect(t.quits()).toBe(1)

    // The quit was stopped: the update is still ready, and macOS now has it.
    t.updates.stay()
    expect(t.updates.state()).toMatchObject({ status: 'ready', installsOnQuit: true })
    t.updates.install()
    expect(t.quits()).toBe(2)
    expect(t.handOvers()).toBe(1)
  })

  it('quits nothing once Update now is stopped while macOS takes the update in', () => {
    const t = start(undefined, { mac: true })
    downloaded(t)
    t.updates.install()
    t.updates.stay()
    t.updates.taken()
    expect(t.quits()).toBe(0)
    expect(t.updates.state().status).toBe('ready')
  })

  it('gives macOS a ready update once the choice is turned on, and can’t take it back', () => {
    let auto = false
    const t = start(undefined, { mac: true, autoInstall: () => auto })
    downloaded(t)
    auto = true
    t.updates.choicesChanged()
    t.updates.choicesChanged()
    expect(t.handOvers()).toBe(1)
    auto = false
    expect(t.updates.state().installsOnQuit).toBe(true)
    t.updates.taken()
    expect(t.updates.state().installsOnQuit).toBe(true)
    expect(t.quits()).toBe(0)
  })

  it('stays open when macOS refuses the update after Update now', () => {
    const t = start(undefined, { mac: true, autoInstall: () => false })
    downloaded(t)
    t.updates.install()
    t.emit('error', new Error('read-only volume'))
    expect(t.updates.state()).toMatchObject({
      status: 'error',
      failed: 'install',
      error: 'read-only volume',
      asked: true,
      installsOnQuit: false
    })
    // An answer that comes late quits nothing, and the next download is given afresh.
    t.updates.taken()
    expect(t.quits()).toBe(0)
    downloaded(t)
    t.updates.install()
    expect(t.handOvers()).toBe(2)
  })
})
