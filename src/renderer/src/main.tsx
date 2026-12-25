import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { SettingsWindow } from './features/settings/SettingsWindow'
import { MAC } from './lib/platform'
import { followUpdates } from './store/updates'

if (MAC) document.documentElement.dataset.frameless = ''

followUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>{location.hash.startsWith('#settings') ? <SettingsWindow /> : <App />}</StrictMode>
)
