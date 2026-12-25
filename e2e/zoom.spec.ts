import { expect, test } from '@playwright/test'
import { launch } from './app'

// A key pressed by a test reaches the page but not the menu, so this only shows that nothing stops
// it on the way there.
test('the zoom keys are left to the menu', async () => {
  const t = await launch()
  try {
    const pressed = await t.app.evaluate(async ({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents
      const seen: string[] = []
      contents.on('before-input-event', (event, { type, key }) => {
        if (type === 'keyDown') seen.push(`${key} ${event.defaultPrevented ? 'stopped' : 'free'}`)
      })
      const command = process.platform === 'darwin' ? 'cmd' : 'control'
      const press = (keyCode: string, ...more: 'shift'[]): void =>
        contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: [command, ...more] })
      press('-')
      press('=')
      press('=', 'shift')
      while (seen.length < 3) await new Promise((done) => setTimeout(done, 20))
      return seen
    })
    expect(pressed).toEqual(['- free', '= free', '+ free'])
    const zooms = await t.app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()!
        .items.flatMap((menu) => menu.submenu?.items ?? [])
        .filter(({ role }) => /^zoom(in|out)$/i.test(role ?? ''))
        .map(({ accelerator, visible }) => [accelerator, visible])
    )
    expect(zooms).toContainEqual(['CmdOrCtrl+=', false])
    expect(zooms.filter(([, visible]) => visible)).toHaveLength(2)
  } finally {
    await t.close()
  }
})
