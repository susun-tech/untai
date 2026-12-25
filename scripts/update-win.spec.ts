import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { INSTALLED, ROOT, startBuilt, stopBuilt } from './built'

// An installed copy really updates itself, from a folder here in GitHub's place, to a newer build:
// electron-builder --win -c.extraMetadata.version=99.0.0 -c.directories.output=dist/newer
const NEWER = join(ROOT, 'dist/newer')

let server: Server | undefined
let dir: string | undefined

test.afterEach(async () => {
  await stopBuilt(dir)
  server?.close()
})

const powershell = (command: string): string =>
  execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim()

test('an installed copy updates itself and opens again', async () => {
  test.skip(process.platform !== 'win32')
  server = createServer(({ url }, response) => {
    const file = join(NEWER, basename(new URL(url!, 'http://here').pathname))
    if (existsSync(file)) createReadStream(file).pipe(response)
    else response.writeHead(404).end()
  })
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  writeFileSync(
    join(INSTALLED, 'resources/app-update.yml'),
    `provider: generic\nurl: http://127.0.0.1:${port}\nupdaterCacheDirName: untai-updater\n`
  )

  dir = mkdtempSync(join(tmpdir(), 'untai-update-'))
  const { main, pageAt, release } = await startBuilt(dir)
  const page = await pageAt('')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = await pageAt('#settings')
  await settings.getByRole('tab', { name: 'Updates' }).click()
  await settings.getByRole('button', { name: 'Check now' }).click()
  await expect(settings.getByRole('status')).toHaveText('99.0.0 is available.')
  await main.evaluate(
    `BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#settings')).close()`
  )
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await page.getByRole('button', { name: 'Update ready' }).click({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Update now' }).click()
  await release()

  const program = join(INSTALLED, 'Untai.exe')
  const version = (): string =>
    powershell(`if (Test-Path '${program}') { (Get-Item '${program}').VersionInfo.ProductVersion }`)
  const running = (): string =>
    powershell(`@(Get-Process Untai -ErrorAction SilentlyContinue | Where MainWindowTitle).Count`)
  await expect.poll(version, { timeout: 60_000 }).toMatch(/^99\.0\.0/)
  await expect.poll(running, { timeout: 60_000 }).toBe('1')
})
