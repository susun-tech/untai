// Keeps a test run out of the way of whoever is using the computer: the windows are open and drawn
// as ever, but can't be seen or clicked, and never take the focus from the app in front. Electron
// loads this before the app (`launch` in app.ts); the tests' own clicks and keys go straight to the
// page, so none of this stops them. CommonJS, since Electron's `-r` requires it.
const { app } = require('electron')

app.on('browser-window-created', (_event, window) => {
  window.setOpacity(0)
  window.setIgnoreMouseEvents(true)
  // Shown, since a window that isn't draws nothing, but without coming forward.
  window.show = () => window.showInactive()
  window.focus = () => window.showInactive()
})

// On macOS, no Dock icon either, and starting the app doesn't make it the one in front.
if (process.platform === 'darwin') app.setActivationPolicy('accessory')
