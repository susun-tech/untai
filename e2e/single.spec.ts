import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { BACKGROUND, launch } from './app'

test('a second copy brings the first forward in its place', async () => {
  test.skip(process.platform === 'darwin', 'macOS sees to that itself.')
  const t = await launch()
  try {
    const [program, dir] = await t.app.evaluate(({ app, BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].minimize()
      return [process.execPath, app.getPath('userData')]
    })
    const minimized = (): Promise<boolean[]> =>
      t.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => window.isMinimized())
      )
    await expect.poll(minimized).toEqual([true])
    const args = ['-r', BACKGROUND, resolve(__dirname, '..'), `--user-data-dir=${dir}`]
    const second = spawn(program, args, { stdio: 'ignore' })
    expect(await new Promise((done) => second.on('exit', done))).toBe(0)
    await expect.poll(minimized).toEqual([false])
  } finally {
    await t.close()
  }
})
