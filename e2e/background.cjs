// Keeps a test run out of the way of whoever is using the computer: the windows are open and drawn
// as ever, but can't be seen or clicked, and never take the focus from the app in front. Electron
// loads this before the app (`launch` in app.ts); the tests' own clicks and keys go straight to the
// page, so none of this stops them. CommonJS, since Electron's `-r` requires it.
const { app, dialog, screen } = require('electron')

app.on('browser-window-created', (_event, window) => {
  window.setOpacity(0)
  window.setIgnoreMouseEvents(true)
  // It still hears the real pointer cross it: a move as it comes, and a leave as it goes, either of
  // which ends a hover a test is in the middle of. A test never sends a leave, so those are dropped.
  window.webContents.on('before-mouse-event', (event, mouse) => {
    if (mouse.type === 'mouseLeave') event.preventDefault()
  })
  // A move looks like a test's own, so the window is put where the pointer hardly ever goes. macOS
  // would move it back if this were done before it shows.
  window.on('show', () => tuckAway(window))
  // Shown, since a window that isn't draws nothing, but without coming forward.
  window.show = () => window.showInactive()
  window.focus = () => window.showInactive()
})

// A question a test didn't answer would be on the screen, and hold the app open. It goes back.
dialog.showMessageBox = async (...args) => {
  const { message, cancelId = 0 } = args.at(-1)
  console.error(`Untai asked: ${message}`)
  return { response: cancelId, checkboxChecked: false }
}

// Past the bottom right corner of the displays; macOS keeps some 40 pixels of it on screen.
function tuckAway(window) {
  const displays = screen.getAllDisplays().map((display) => display.bounds)
  window.setPosition(
    Math.max(...displays.map((bounds) => bounds.x + bounds.width)),
    Math.max(...displays.map((bounds) => bounds.y + bounds.height))
  )
}

// On macOS, no Dock icon either, and starting the app doesn't make it the one in front.
if (process.platform === 'darwin') app.setActivationPolicy('accessory')
