import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { SettingsWindow } from './features/settings/SettingsWindow'
import { MAC } from './lib/platform'
import { followUnsaved } from './store/unsaved'
import { followUpdates } from './store/updates'

if (MAC) document.documentElement.dataset.frameless = ''

const inSettings = location.hash.startsWith('#settings')

followUpdates()
if (!inSettings) followUnsaved()

createRoot(document.getElementById('root')!).render(
  <StrictMode>{inSettings ? <SettingsWindow /> : <App />}</StrictMode>
)
