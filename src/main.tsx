import './lib/migrate-brand-storage'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { SiteMaintenanceGate } from './shared/site/SiteMaintenanceGate'
import { PreferencesProvider } from './lib/preferences'

const root = document.getElementById('root')
if (!root) throw new Error('Missing root element')
createRoot(root).render(
  <StrictMode><BrowserRouter><SiteMaintenanceGate><PreferencesProvider><App /></PreferencesProvider></SiteMaintenanceGate></BrowserRouter></StrictMode>,
)
