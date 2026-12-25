import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { SettingsWindow } from './features/settings/SettingsWindow'
import { followUpdates } from './store/updates'

if (navigator.userAgent.includes('Mac')) document.documentElement.dataset.frameless = ''

followUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>{location.hash.startsWith('#settings') ? <SettingsWindow /> : <App />}</StrictMode>
)
